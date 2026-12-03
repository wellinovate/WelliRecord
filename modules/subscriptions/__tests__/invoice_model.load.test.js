import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

// Both invoice models must register together. A name clash crashes the server at start-up.
test("the subscription invoice model and the billing invoice model load together", async () => {
  await import("../invoice_model.js");
  await import("../../billing/invoice_model.js");
  assert.ok(mongoose.models.SubscriptionInvoice);
  assert.ok(mongoose.models.Invoice);
  assert.notEqual(mongoose.models.SubscriptionInvoice, mongoose.models.Invoice);
});
