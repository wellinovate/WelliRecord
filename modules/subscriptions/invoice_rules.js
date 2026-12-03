// Invoice rules. No database in this file.
//
// Subscription prices are quoted before VAT. An invoice adds VAT on top, and that VAT-inclusive total
// is what a provider pays. Change the supplier details here only.
import { priceForMonths } from "./subscription_rules.js";

/** Standard VAT rate in basis points (750 = 7.5%). INVOICE_VAT_RATE_BPS overrides it; 0 switches VAT off. */
export const vatRateBps = (env = process.env) => {
  const raw = env.INVOICE_VAT_RATE_BPS;
  if (raw === undefined || raw === "") return 750;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 5000 ? n : 750;
};

export const SUPPLIER = {
  name: "Wellinovate Limited",
  tin: "2521521007370",
  address: process.env.INVOICE_SUPPLIER_ADDRESS || "",
  bank: { name: "UBA", accountName: "Wellinovate Ltd", accountNumber: "1031330940" },
  receiptEmail: "inquiry@wellinovate.com",
  receiptWhatsapp: "09062002094",
};

/** Subtotal, VAT and total in kobo. VAT is rounded to the nearest kobo. */
export const computeAmounts = (subtotalKobo, rateBps = vatRateBps()) => {
  const subtotal = Math.round(Number(subtotalKobo));
  if (!Number.isFinite(subtotal) || subtotal < 0) return null;
  const vat = Math.round((subtotal * rateBps) / 10000);
  return { subtotalKobo: subtotal, vatRateBps: rateBps, vatKobo: vat, totalKobo: subtotal + vat };
};

/** What a provider pays for `months` months on a plan, VAT included. Null for an invalid month count. */
export const priceWithVatKobo = (plan, months, rateBps = vatRateBps()) => {
  const subtotal = priceForMonths(plan, months);
  return subtotal === null || subtotal === undefined ? null : computeAmounts(subtotal, rateBps).totalKobo;
};

export const invoiceNumber = (year, seq) => `WR-INV-${year}-${String(seq).padStart(4, "0")}`;

/** Finds an invoice number inside a payment reference, so a transfer that quotes it can be matched. */
export const invoiceNumberIn = (text) => {
  const m = String(text || "").toUpperCase().match(/WR-INV-\d{4}-\d{4,}/);
  return m ? m[0] : null;
};

export const naira = (kobo) => `₦${(Number(kobo) / 100).toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const date = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" }) : "");

/** The invoice as an HTML email body. `yearly` is the optional 12-month alternative: { subtotalKobo, vatKobo, totalKobo }. */
export const buildInvoiceHtml = (inv, supplier = SUPPLIER) => {
  const rate = (inv.vatRateBps / 100).toString();
  const row = (label, value, bold) =>
    `<tr><td style="padding:6px 0;${bold ? "font-weight:bold;" : ""}">${label}</td><td style="padding:6px 0;text-align:right;${bold ? "font-weight:bold;" : ""}">${value}</td></tr>`;
  return `<div style="font-family:Arial,sans-serif;max-width:640px;color:#111">
<h2 style="margin:0 0 4px">Invoice ${esc(inv.number)}</h2>
<p style="margin:0 0 16px;color:#555">${inv.kind === "renewal" ? "Subscription renewal" : "Subscription payment"}</p>
<table style="width:100%;border-collapse:collapse;margin-bottom:16px"><tr>
<td style="vertical-align:top"><b>${esc(supplier.name)}</b><br/>TIN: ${esc(supplier.tin)}${supplier.address ? `<br/>${esc(supplier.address)}` : ""}</td>
<td style="vertical-align:top;text-align:right">Issued: ${esc(date(inv.issuedAt))}<br/>Due by: ${esc(date(inv.dueAt))}</td>
</tr></table>
<p style="margin:0 0 4px"><b>Bill to</b></p>
<p style="margin:0 0 16px">${esc(inv.billTo?.name || "")}${inv.billTo?.email ? `<br/>${esc(inv.billTo.email)}` : ""}${inv.billTo?.address ? `<br/>${esc(inv.billTo.address)}` : ""}</p>
<table style="width:100%;border-collapse:collapse;border-top:1px solid #ddd;border-bottom:1px solid #ddd">
${row(`WelliRecord ${esc(inv.plan)} subscription, ${esc(date(inv.coversFrom))} to ${esc(date(inv.coversTo))}`, esc(naira(inv.subtotalKobo)))}
${row(`VAT (${esc(rate)}%)`, esc(naira(inv.vatKobo)))}
${row("Total due", esc(naira(inv.totalKobo)), true)}
</table>
${inv.yearly ? `<p style="color:#555">To pay for 12 months instead: ${esc(naira(inv.yearly.subtotalKobo))} + VAT ${esc(naira(inv.yearly.vatKobo))} = <b>${esc(naira(inv.yearly.totalKobo))}</b>.</p>` : ""}
<p style="margin:16px 0 4px"><b>Payment details</b></p>
<p style="margin:0 0 16px">Bank: ${esc(supplier.bank.name)}<br/>Account name: ${esc(supplier.bank.accountName)}<br/>Account number: ${esc(supplier.bank.accountNumber)}<br/>Use <b>${esc(inv.number)}</b> as the transfer reference.</p>
<p style="margin:16px 0 0;color:#555;border-top:1px solid #ddd;padding-top:12px">After you pay, send the receipt of payment to ${esc(supplier.receiptEmail)} or by WhatsApp to ${esc(supplier.receiptWhatsapp)}.</p>
</div>`;
};
