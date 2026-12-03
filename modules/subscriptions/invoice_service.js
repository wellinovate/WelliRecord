import { Invoice, InvoiceCounter } from "./invoice_model.js";
import { Subscription } from "./subscription_model.js";
import { Account } from "../accounts/account_model.js";
import { OrganizationProfile } from "../organizations/organizations_model.js";
import { PLANS, nextPeriodEnd, graceEndsAt, subscriptionState, priceForMonths } from "./subscription_rules.js";
import { computeAmounts, invoiceNumber, invoiceNumberIn, buildInvoiceHtml, SUPPLIER } from "./invoice_rules.js";

// The email sender is loaded when needed so this file does not require the mail key at load time.
const sendSubscriptionInvoiceEmail = async (args) => (await import("../../shared/utils/resend.js")).sendSubscriptionInvoiceEmail(args);

const nextNumber = async (now) => {
  const year = now.getUTCFullYear();
  const c = await InvoiceCounter.findOneAndUpdate({ _id: `invoice-${year}` }, { $inc: { seq: 1 } }, { upsert: true, new: true });
  return invoiceNumber(year, c.seq);
};

const billTo = async (organizationId) => {
  const [profile, acct] = await Promise.all([
    OrganizationProfile.findOne({ accountId: organizationId }).select("organizationName officeAddress").lean(),
    Account.findById(organizationId).select("email").lean(),
  ]);
  return { name: profile?.organizationName || "", email: acct?.email || "", address: profile?.officeAddress || "" };
};

export const sendInvoice = async (invoice) => {
  const to = invoice.billTo?.email;
  if (!to) return false;
  try {
    await sendSubscriptionInvoiceEmail({
      email: to,
      subject: `WelliRecord invoice ${invoice.number}: ${invoice.kind === "renewal" ? "subscription renewal" : "subscription payment"}`,
      html: buildInvoiceHtml(invoice.toObject ? invoice.toObject() : invoice, SUPPLIER),
    });
    await Invoice.updateOne({ _id: invoice._id }, { $set: { emailedAt: new Date() } });
    return true;
  } catch (e) {
    console.error("Invoice email failed (retried at the next sweep):", e?.message);
    return false;
  }
};

/**
 * Issues one invoice for the provider's next period and emails it. Idempotent: the same organisation,
 * kind and period start returns the existing invoice and does not send again. Never throws.
 * kind "first": the first period, issued at approval. kind "renewal": issued when a paid period ends.
 */
export const issueInvoice = async ({ organizationId, kind, now = new Date() }) => {
  try {
    const sub = await Subscription.findOne({ organizationId });
    const plan = sub && PLANS[sub.planKey];
    if (!sub || !plan || sub.exempt) return null;

    const lastPaid = (sub.payments || []).slice(-1)[0];
    const months = Number(lastPaid?.months) >= 1 ? Number(lastPaid.months) : plan.months || 1;
    const subtotal = priceForMonths(plan, months);
    const amounts = computeAmounts(subtotal);
    if (!amounts) return null;

    const state = subscriptionState(sub, now);
    const coversFrom = state === "active" || state === "grace" ? new Date(sub.periodEnd) : now;
    const coversTo = nextPeriodEnd(sub, months, now);
    const yearlySubtotal = priceForMonths(plan, 12);
    const dedupeKey = `${organizationId}|${kind}|${new Date(sub.periodEnd).toISOString()}`;

    const existing = await Invoice.findOne({ dedupeKey });
    if (existing) return existing;

    const invoice = await Invoice.create({
      number: await nextNumber(now),
      dedupeKey,
      organizationId,
      kind,
      planKey: plan.key,
      plan: plan.name,
      months,
      coversFrom,
      coversTo,
      ...amounts,
      yearly: yearlySubtotal && months !== 12 ? (({ subtotalKobo, vatKobo, totalKobo }) => ({ subtotalKobo, vatKobo, totalKobo }))(computeAmounts(yearlySubtotal)) : null,
      billTo: await billTo(organizationId),
      issuedAt: now,
      dueAt: graceEndsAt(sub),
    });
    await sendInvoice(invoice);
    return invoice;
  } catch (e) {
    if (e?.code === 11000) return Invoice.findOne({ organizationId, kind }).sort({ createdAt: -1 });
    console.error("Issuing the subscription invoice failed:", e?.message);
    return null;
  }
};

/**
 * Marks an invoice paid when a payment is recorded. A reference that quotes an invoice number matches that
 * invoice; otherwise the oldest open invoice for the organisation is closed. Never throws.
 */
export const markInvoicePaid = async ({ organizationId, reference, now = new Date() }) => {
  try {
    const quoted = invoiceNumberIn(reference);
    const filter = quoted ? { organizationId, number: quoted, status: "issued" } : { organizationId, status: "issued" };
    return await Invoice.findOneAndUpdate(filter, { $set: { status: "paid", paidAt: now, paymentReference: String(reference || "") } }, { sort: { createdAt: 1 }, new: true });
  } catch (e) {
    console.error("Marking the invoice paid failed:", e?.message);
    return null;
  }
};

/** Re-sends invoices whose first email failed. Called by the daily sweep. */
export const retryUnsentInvoices = async () => {
  const pending = await Invoice.find({ status: "issued", emailedAt: null }).limit(50);
  let sent = 0;
  for (const inv of pending) if (await sendInvoice(inv)) sent++;
  return sent;
};

export const openInvoicesByOrganization = async (organizationIds) => {
  const rows = await Invoice.find({ organizationId: { $in: organizationIds }, status: "issued" }).sort({ createdAt: -1 }).lean();
  const map = new Map();
  for (const r of rows) if (!map.has(String(r.organizationId))) map.set(String(r.organizationId), r);
  return map;
};
