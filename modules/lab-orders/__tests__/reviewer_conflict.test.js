import test from "node:test";
import assert from "node:assert/strict";
import { reviewerConflict, isSelfApproval } from "../lab_order_rules.js";

const order = { enteredBy: "u1", verifiedByUserId: "u1" };

test("the person who entered or verified cannot approve when others can", () => {
  assert.equal(reviewerConflict(order, "u1"), true);
  assert.equal(reviewerConflict(order, "u1", { approverCount: 2 }), true);
});

test("a lab with one approver may approve its own work", () => {
  assert.equal(reviewerConflict(order, "u1", { approverCount: 1 }), false);
});

test("a different reviewer is never in conflict", () => {
  assert.equal(reviewerConflict(order, "u2"), false);
});

test("isSelfApproval flags the same person only", () => {
  assert.equal(isSelfApproval(order, "u1"), true);
  assert.equal(isSelfApproval(order, "u2"), false);
});
