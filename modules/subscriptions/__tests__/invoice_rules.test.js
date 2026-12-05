import test from "node:test";
import assert from "node:assert/strict";
import { PLANS } from "../subscription_rules.js";
import { computeAmounts, priceWithVatKobo, invoiceNumber, invoiceNumberIn, buildInvoiceHtml, vatRateBps, SUPPLIER } from "../invoice_rules.js";

test("VAT is 7.5% on top of the listed price", () => {
  assert.equal(priceWithVatKobo(PLANS.laboratory, 1), 3_225_000);
  assert.equal(priceWithVatKobo(PLANS.laboratory, 12), 32_250_000);
  assert.equal(priceWithVatKobo(PLANS.standard, 1), 5_375_000);
  assert.equal(priceWithVatKobo(PLANS.standard, 12), 53_750_000);
  assert.equal(priceWithVatKobo(PLANS.laboratory, 0), null);
  const a = computeAmounts(3_000_000);
  assert.deepEqual([a.subtotalKobo, a.vatKobo, a.totalKobo], [3_000_000, 225_000, 3_225_000]);
});

test("VAT rate can be overridden or switched off", () => {
  assert.equal(vatRateBps({}), 750);
  assert.equal(vatRateBps({ INVOICE_VAT_RATE_BPS: "0" }), 0);
  assert.equal(vatRateBps({ INVOICE_VAT_RATE_BPS: "abc" }), 750);
  assert.equal(computeAmounts(3_000_000, 0).totalKobo, 3_000_000);
});

test("invoice numbers are sequential and found in references", () => {
  assert.equal(invoiceNumber(2026, 7), "WR-INV-2026-0007");
  assert.equal(invoiceNumberIn("paid for wr-inv-2026-0007 thanks"), "WR-INV-2026-0007");
  assert.equal(invoiceNumberIn("TRF123"), null);
});

test("invoice shows supplier tin, bank details, VAT and the receipt footer", () => {
  const html = buildInvoiceHtml({ number: "WR-INV-2026-0001", kind: "first", plan: "Laboratory", issuedAt: new Date(), dueAt: new Date(), coversFrom: new Date(), coversTo: new Date(), subtotalKobo: 3_000_000, vatRateBps: 750, vatKobo: 225_000, totalKobo: 3_225_000, billTo: { name: "Lab <One>", email: "a@b.c" } });
  for (const t of ["2521521007370", "1031330940", "UBA", "Wellinovate Ltd", "7.5", "32,250", "inquiry@wellinovate.com", "09062002094", "Lab &lt;One&gt;"]) assert.ok(html.includes(t), t);
  assert.equal(SUPPLIER.tin, "2521521007370");
});

test("invoice carries the logo as an inline image and the brand colour", async () => {
  const { BRAND } = await import("../invoice_rules.js");
  const html = buildInvoiceHtml({ number: "WR-INV-2026-0001", kind: "renewal", plan: "Laboratory", issuedAt: new Date(), dueAt: new Date(), coversFrom: new Date(), coversTo: new Date(), subtotalKobo: 3_000_000, vatRateBps: 750, vatKobo: 225_000, totalKobo: 3_225_000, billTo: { name: "Lab", email: "a@b.c" } });
  assert.ok(html.includes('src="cid:wellirecord-logo"'));
  assert.ok(html.includes("INVOICE") && html.includes(BRAND.navy));
  assert.ok(!html.includes("data:image"));
});

test("footer email is a white mailto link so it stays readable on the navy band", () => {
  const html = buildInvoiceHtml({ number: "WR-INV-2026-0001", kind: "first", plan: "Laboratory", issuedAt: new Date(), dueAt: new Date(), coversFrom: new Date(), coversTo: new Date(), subtotalKobo: 3_000_000, vatRateBps: 750, vatKobo: 225_000, totalKobo: 3_225_000, billTo: { name: "Lab", email: "a@b.c" } });
  assert.ok(html.includes('href="mailto:inquiry@wellinovate.com" style="color:#fff'));
});
