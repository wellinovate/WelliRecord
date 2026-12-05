import test from "node:test";
import assert from "node:assert/strict";
import { profileErrorResponse } from "../profile_errors.js";

test("a locked phone or gender is a 409 with a code and a clear message, not a 500", () => {
  const p = profileErrorResponse(new Error("Phone cannot be changed once set"));
  assert.equal(p.status, 409);
  assert.equal(p.code, "PHONE_LOCKED");
  assert.match(p.message, /support@wellirecord\.com/);
  assert.equal(profileErrorResponse(new Error("Gender cannot be changed once set")).code, "GENDER_LOCKED");
});

test("input mistakes are 400s with their own message and code", () => {
  for (const m of ["Phone is required", "Invalid gender", "Invalid dateOfBirth", "Full name must be at least 2 characters"]) {
    const r = profileErrorResponse(new Error(m));
    assert.equal(r.status, 400, m);
    assert.equal(r.message, m);
    assert.ok(r.code);
  }
});

test("anything else stays a 500 and reveals nothing", () => {
  const r = profileErrorResponse(new Error("E11000 duplicate key secret detail"));
  assert.equal(r.status, 500);
  assert.equal(r.message, "Failed to update profile");
});
