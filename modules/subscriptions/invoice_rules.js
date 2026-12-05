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

export const BRAND = { navy: "#222E58", soft: "#EEF1F8", grey: "#5B6475", logoCid: "wellirecord-logo" };

/**
 * The invoice as an HTML email body. `yearly` is the optional 12-month alternative: { subtotalKobo, vatKobo, totalKobo }.
 * The logo is an inline attachment (cid:), because Gmail does not show images embedded as data: addresses.
 */
export const buildInvoiceHtml = (inv, supplier = SUPPLIER, logoSrc = `cid:${BRAND.logoCid}`) => {
  const rate = (inv.vatRateBps / 100).toString();
  const row = (label, value, bold) =>
    `<tr><td style="padding:10px 12px;border-bottom:1px solid #E3E7F0;${bold ? "font-weight:bold;" : ""}">${label}</td><td style="padding:10px 12px;border-bottom:1px solid #E3E7F0;text-align:right;white-space:nowrap;${bold ? "font-weight:bold;" : ""}">${value}</td></tr>`;
  return `<div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;color:#111;border:1px solid #E3E7F0">
<table role="presentation" style="width:100%;border-collapse:collapse;background:#fff"><tr>
<td style="padding:20px 24px;vertical-align:middle"><img src="${esc(logoSrc)}" alt="WelliRecord" width="56" style="display:block;width:56px;height:auto;border:0"/></td>
<td style="padding:20px 24px;vertical-align:middle;text-align:right"><div style="font-size:24px;font-weight:bold;letter-spacing:2px;color:${BRAND.navy}">INVOICE</div><div style="font-size:13px;color:${BRAND.grey};margin-top:2px">${esc(inv.number)}</div></td>
</tr></table>
<div style="height:4px;background:${BRAND.navy}"></div>
<div style="padding:24px">
<p style="margin:0 0 16px;color:${BRAND.grey}">${inv.kind === "renewal" ? "Subscription renewal" : "Subscription payment"}</p>
<table role="presentation" style="width:100%;border-collapse:collapse;margin-bottom:20px"><tr>
<td style="vertical-align:top;font-size:14px"><b style="color:${BRAND.navy}">${esc(supplier.name)}</b><br/>TIN: ${esc(supplier.tin)}${supplier.address ? `<br/>${esc(supplier.address)}` : ""}</td>
<td style="vertical-align:top;text-align:right;font-size:14px">Issued: ${esc(date(inv.issuedAt))}<br/>Due by: ${esc(date(inv.dueAt))}</td>
</tr></table>
<p style="margin:0 0 4px;color:${BRAND.navy}"><b>Bill to</b></p>
<p style="margin:0 0 20px;font-size:14px">${esc(inv.billTo?.name || "")}${inv.billTo?.email ? `<br/>${esc(inv.billTo.email)}` : ""}${inv.billTo?.address ? `<br/>${esc(inv.billTo.address)}` : ""}</p>
<table style="width:100%;border-collapse:collapse;font-size:14px">
<tr><td style="padding:10px 12px;background:${BRAND.navy};color:#fff;font-weight:bold">Description</td><td style="padding:10px 12px;background:${BRAND.navy};color:#fff;font-weight:bold;text-align:right">Amount</td></tr>
${row(`WelliRecord ${esc(inv.plan)} subscription, ${esc(date(inv.coversFrom))} to ${esc(date(inv.coversTo))}`, esc(naira(inv.subtotalKobo)))}
${row(`VAT (${esc(rate)}%)`, esc(naira(inv.vatKobo)))}
<tr><td style="padding:12px;background:${BRAND.soft};font-weight:bold;color:${BRAND.navy}">Total due</td><td style="padding:12px;background:${BRAND.soft};font-weight:bold;color:${BRAND.navy};text-align:right;white-space:nowrap">${esc(naira(inv.totalKobo))}</td></tr>
</table>
${inv.yearly ? `<p style="color:${BRAND.grey};font-size:14px">To pay for 12 months instead: ${esc(naira(inv.yearly.subtotalKobo))} + VAT ${esc(naira(inv.yearly.vatKobo))} = <b>${esc(naira(inv.yearly.totalKobo))}</b>.</p>` : ""}
<div style="margin:24px 0 0;padding:14px 16px;background:${BRAND.soft};border-left:4px solid ${BRAND.navy};font-size:14px">
<b style="color:${BRAND.navy}">Payment details</b><br/>Bank: ${esc(supplier.bank.name)}<br/>Account name: ${esc(supplier.bank.accountName)}<br/>Account number: ${esc(supplier.bank.accountNumber)}<br/>Use <b>${esc(inv.number)}</b> as the transfer reference.</div>
</div>
<div style="background:${BRAND.navy};color:#fff;padding:16px 24px;font-size:13px;line-height:1.5">
After you pay, send the receipt of payment to <a href="mailto:${esc(supplier.receiptEmail)}" style="color:#fff;text-decoration:underline">${esc(supplier.receiptEmail)}</a> or by WhatsApp to ${esc(supplier.receiptWhatsapp)}.<br/>
<span style="color:#C9D1E8">${esc(supplier.name)} · TIN ${esc(supplier.tin)} · WelliRecord</span>
</div>
</div>`;
};
