import test from "node:test";
import assert from "node:assert/strict";
import { PLANS } from "../subscription_rules.js";
import { priceWithVatKobo } from "../invoice_rules.js";
import { monthsForInterval, monthsFromTransaction, checkVerifiedTransaction } from "../subscription_paystack_core.js";

test("yearly is the only way to ask for 12 months", () => {
  assert.equal(monthsForInterval("yearly"), 12);
  assert.equal(monthsForInterval("YEARLY"), 12);
  for (const v of ["monthly", "", undefined, null, "weekly", 12]) assert.equal(monthsForInterval(v), 1);
});

test("months come back from the transaction metadata, objects or strings", () => {
  assert.equal(monthsFromTransaction({ metadata: { months: 12 } }), 12);
  assert.equal(monthsFromTransaction({ metadata: JSON.stringify({ months: 12 }) }), 12);
  assert.equal(monthsFromTransaction({ metadata: { months: 1 } }, 12), 1);
});

test("unexpected months fall back to the plan default", () => {
  for (const tx of [{}, { metadata: null }, { metadata: { months: 6 } }, { metadata: { months: "abc" } }, { metadata: "not json" }]) {
    assert.equal(monthsFromTransaction(tx, 1), 1);
  }
});

test("a yearly lab checkout must be paid at the yearly price", () => {
  const ref = "ws-aaaaaaaaaaaaaaaaaaaaaaaa-00000000";
  const expected = priceWithVatKobo(PLANS.laboratory, 12);
  assert.equal(expected, 32_250_000);
  assert.equal(checkVerifiedTransaction({ status: "success", reference: ref, currency: "NGN", amount: 32_250_000 }, { reference: ref, expectedKobo: expected }).ok, true);
  const short = checkVerifiedTransaction({ status: "success", reference: ref, currency: "NGN", amount: 3_000_000 }, { reference: ref, expectedKobo: expected });
  assert.equal(short.ok, false);
  assert.equal(short.reason, "underpaid");
});
