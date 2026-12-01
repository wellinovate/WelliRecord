import test from "node:test";
import assert from "node:assert/strict";
import { duplicateKeyResponse } from "../duplicate_key.js";

test("phone clash returns 409 PHONE_TAKEN without the value", () => {
  const r = duplicateKeyResponse({ code: 11000, keyPattern: { phone: 1 }, keyValue: { phone: "08011112222" } });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, "PHONE_TAKEN");
  assert.ok(!JSON.stringify(r.body).includes("0801111"));
});
test("email clash returns EMAIL_TAKEN", () => {
  assert.equal(duplicateKeyResponse({ code: 11000, keyPattern: { email: 1 } }).body.code, "EMAIL_TAKEN");
});
test("other field returns generic DUPLICATE", () => {
  assert.equal(duplicateKeyResponse({ code: 11000, keyPattern: { wrId: 1 } }).body.code, "DUPLICATE");
});
test("non-duplicate error returns null", () => {
  assert.equal(duplicateKeyResponse({ code: 500 }), null);
  assert.equal(duplicateKeyResponse(null), null);
});
