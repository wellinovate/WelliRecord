import test from "node:test";
import assert from "node:assert/strict";
import { buildPaymentUpdate } from "../payment_update.js";

const now = new Date("2026-12-05T10:00:00Z");
const sub = (periodEnd, extra = {}) => ({ _id: "s1", planKey: "laboratory", amountKobo: 3_000_000, periodEnd: new Date(periodEnd), status: "active", payments: [], ...extra });

test("update only matches a subscription that still has the period end we read and not this reference", () => {
  const s = sub("2026-12-20T00:00:00Z");
  const b = buildPaymentUpdate(s, { reference: "ws-1", months: 1, amountKobo: 3_225_000, source: "paystack", now });
  assert.deepEqual(b.filter, { _id: "s1", periodEnd: s.periodEnd, "payments.reference": { $ne: "ws-1" } });
  assert.equal(b.update.$push.payments.reference, "ws-1");
  assert.equal(b.update.$push.payments.amountKobo, 3_225_000);
  assert.equal(b.update.$set.status, "active");
  assert.equal(b.update.$set.periodEnd.getTime(), b.end.getTime());
  assert.ok(b.end > s.periodEnd);
});

test("a suspended provider is marked resumed; an active one is not", () => {
  const suspended = buildPaymentUpdate(sub("2026-10-01T00:00:00Z", { status: "suspended" }), { reference: "ws-2", months: 1, now });
  assert.equal(suspended.wasState, "suspended");
  assert.equal(suspended.update.$set.resumedAt, now);
  const active = buildPaymentUpdate(sub("2026-12-20T00:00:00Z"), { reference: "ws-3", months: 1, now });
  assert.equal(active.update.$set.resumedAt, undefined);
});

test("without an amount, the VAT-inclusive price for the months is recorded", () => {
  const b = buildPaymentUpdate(sub("2026-12-20T00:00:00Z"), { reference: "ws-4", months: 1, now });
  assert.equal(b.update.$push.payments.amountKobo, 3_225_000);
});
