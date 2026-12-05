import test from "node:test";
import assert from "node:assert/strict";
import { NinProviderError } from "../nin_client.js";
import { verifyNin } from "../nin_service.js";

const env = { TWOAM_API_KEY: "k", TWOAM_REQUEST_REASON: "kycCheck", NIN_HASH_SECRET: "test-secret-0123456789" };
const NIN = "11111111111";
const PROFILE = { fullName: "Chinedu Ike Okafor", dateOfBirth: new Date("1990-05-14T00:00:00Z"), phone: "08031234567" };
const REC = { firstName: "Chinedu", lastName: "Okafor", middleName: "Ike", dateOfBirth: "1990-05-14", phones: ["+2348031234567"], requestId: "REQ-1" };

function makeDeps(over = {}) {
  const calls = { lookups: 0, attempts: [], verified: [] };
  const deps = {
    getProfile: async () => ({ ...PROFILE }),
    countAttempts: async () => 0,
    countAllAttempts: async () => 0,
    recordAttempt: async (r) => { calls.attempts.push(r); },
    findOwnerByHash: async () => null,
    markVerified: async (id, at, hash) => { calls.verified.push([id, at]); calls.hash = hash; },
    acquireLock: async () => { calls.locks = (calls.locks || 0) + 1; return true; },
    releaseLock: async () => { calls.released = (calls.released || 0) + 1; },
    lookup: async () => { calls.lookups++; return REC; },
    ...over,
  };
  return { deps, calls };
}
const run = (args, over) => {
  const { deps, calls } = makeDeps(over);
  return verifyNin({ accountId: "acc1", nin: NIN, consent: true, deps, env, ...args }).then((r) => ({ r, calls }));
};

test("a matching NIN marks the profile verified and records only the outcome", async () => {
  const { r, calls } = await run({});
  assert.equal(r.ok, true);
  assert.equal(calls.verified.length, 1);
  assert.equal(calls.attempts.length, 1);
  assert.equal(calls.attempts[0].outcome, "verified");
  assert.equal(calls.attempts[0].requestId, "REQ-1");
  const everything = JSON.stringify({ r, calls });
  assert.ok(!everything.includes(NIN), "the NIN must not appear in anything saved or returned");
});

test("a mismatch is refused, counted, and not marked verified", async () => {
  const { r, calls } = await run({}, { lookup: async () => ({ ...REC, dateOfBirth: "1991-01-01" }) });
  assert.equal(r.ok, false);
  assert.equal(r.code, "mismatch");
  assert.equal(r.status, 422);
  assert.equal(calls.verified.length, 0);
  assert.equal(calls.attempts[0].outcome, "mismatch");
  assert.ok(!/1991|chinedu|okafor/i.test(r.message), "the message must not echo NIN record data");
});

test("an unknown NIN is counted as an attempt", async () => {
  const { r, calls } = await run({}, { lookup: async () => { throw new NinProviderError("not_found", 404); } });
  assert.equal(r.code, "not_found");
  assert.equal(calls.attempts[0].outcome, "not_found");
});

test("a provider failure gives a neutral message and does not use up an attempt", async () => {
  for (const code of ["provider_down", "provider_auth", "provider_balance", "rate_limited", "bad_response"]) {
    const { r, calls } = await run({}, { lookup: async () => { throw new NinProviderError(code, 500); } });
    assert.equal(r.status, 502, code);
    assert.equal(r.code, "provider_error");
    assert.equal(calls.attempts[0].outcome, "provider_error");
    assert.ok(!/balance|key|auth/i.test(r.message), "the message must not reveal provider details");
  }
});

test("nothing is looked up when the feature is off, consent is missing, or the NIN is malformed", async () => {
  let r = await run({ env: {} });
  assert.equal(r.r.status, 503);
  assert.equal(r.calls.lookups, 0);
  r = await run({ consent: false });
  assert.equal(r.r.code, "consent_required");
  assert.equal(r.calls.lookups, 0);
  r = await run({ nin: "123" });
  assert.equal(r.r.code, "invalid_nin");
  assert.equal(r.calls.lookups, 0);
});

test("an already verified profile is not looked up again", async () => {
  const { r, calls } = await run({}, { getProfile: async () => ({ ...PROFILE, identityVerifiedAt: new Date("2026-01-01") }) });
  assert.equal(r.ok, true);
  assert.equal(r.already, true);
  assert.equal(calls.lookups, 0);
});

test("an incomplete profile is refused before any paid lookup", async () => {
  const { r, calls } = await run({}, { getProfile: async () => ({ fullName: "Chinedu" }) });
  assert.equal(r.code, "profile_incomplete");
  assert.equal(calls.lookups, 0);
});

test("three counted attempts in a day stop further lookups", async () => {
  const { r, calls } = await run({}, { countAttempts: async () => 3 });
  assert.equal(r.status, 429);
  assert.equal(calls.lookups, 0);
});

test("the daily cap across all accounts stops lookups", async () => {
  const { r, calls } = await run({ env: { ...env, TWOAM_DAILY_LIMIT: "5" } }, { countAllAttempts: async () => 5 });
  assert.equal(r.status, 503);
  assert.equal(calls.lookups, 0);
});

test("a missing profile is a 404", async () => {
  const { r } = await run({}, { getProfile: async () => null });
  assert.equal(r.status, 404);
});

test("a second check while one is running is refused and makes no lookup", async () => {
  const { r, calls } = await run({}, { acquireLock: async () => false });
  assert.equal(r.status, 429);
  assert.equal(r.code, "in_progress");
  assert.equal(calls.lookups, 0);
});

test("the lock is released after a success and after a provider error", async () => {
  const ok = await run({});
  assert.equal(ok.calls.released, 1);
  const bad = await run({}, { lookup: async () => { throw new NinProviderError("provider_down"); } });
  assert.equal(bad.r.status, 502);
  assert.equal(bad.calls.released, 1);
});

test("a NIN already linked to another account is refused before any paid lookup", async () => {
  const { r, calls } = await run({}, { findOwnerByHash: async () => "someone-else" });
  assert.equal(r.status, 409);
  assert.equal(r.code, "nin_in_use");
  assert.equal(calls.lookups, 0);
  assert.equal(calls.verified.length, 0);
  assert.equal(calls.released, 1);
});

test("the same account may check its own NIN again", async () => {
  const { r } = await run({}, { findOwnerByHash: async () => "acc1" });
  assert.equal(r.ok, true);
});

test("losing a race to save the same NIN is refused, not an error", async () => {
  const dup = Object.assign(new Error("E11000"), { code: 11000 });
  const { r, calls } = await run({}, { markVerified: async () => { throw dup; } });
  assert.equal(r.status, 409);
  assert.equal(calls.attempts.length, 0);
});

test("the saved fingerprint is a keyed hash, never the NIN", async () => {
  const { calls } = await run({});
  assert.match(calls.hash, /^[0-9a-f]{64}$/);
  assert.ok(!calls.hash.includes(NIN));
});

test("without NIN_HASH_SECRET the check is off", async () => {
  const { deps } = makeDeps();
  const r = await verifyNin({ accountId: "acc1", nin: NIN, consent: true, deps, env: { TWOAM_API_KEY: "k", TWOAM_REQUEST_REASON: "medical" } });
  assert.equal(r.status, 503);
});

test("the account phone must be on the NIN record, so knowing the name and birth date is not enough", async () => {
  const { r, calls } = await run({}, { lookup: async () => ({ ...REC, phones: ["08099999999"] }) });
  assert.equal(r.status, 422);
  assert.equal(r.code, "phone_mismatch");
  assert.equal(calls.verified.length, 0);
  assert.equal(calls.attempts[0].outcome, "mismatch");
  assert.ok(!JSON.stringify({ r, calls }).includes("8099999999"), "no phone from the record is stored or returned");
});

test("a record with no phone fails the phone check", async () => {
  const { r } = await run({}, { lookup: async () => ({ ...REC, phones: [] }) });
  assert.equal(r.code, "phone_mismatch");
});

test("an account with no phone is told to add one before any paid lookup", async () => {
  const { r, calls } = await run({}, { getProfile: async () => ({ ...PROFILE, phone: "" }) });
  assert.equal(r.code, "profile_incomplete");
  assert.equal(calls.lookups, 0);
});

test("the phone check can be switched off with NIN_REQUIRE_PHONE_MATCH=false", async () => {
  const { r } = await run({ env: { ...env, NIN_REQUIRE_PHONE_MATCH: "false" } }, { lookup: async () => ({ ...REC, phones: [] }) });
  assert.equal(r.ok, true);
});

test("not enabled by the provider gives a clear message, is not an outage and uses no attempt", async () => {
  const { r, calls } = await run({}, { lookup: async () => { throw new NinProviderError("not_enabled", 424); } });
  assert.equal(r.status, 503);
  assert.equal(r.code, "not_enabled");
  assert.match(r.message, /not available yet/i);
  assert.equal(calls.attempts[0].outcome, "provider_error");
  assert.ok(!/NIMC|2AM|industry|key/i.test(r.message), "no provider details for the patient");
});

test("the other setup refusals from 2AM get the same clear message", async () => {
  for (const code of ["client_not_approved", "client_suspended", "scope_not_permitted"]) {
    const { r } = await run({}, { lookup: async () => { throw new NinProviderError(code, 403); } });
    assert.equal(r.status, 503, code);
    assert.equal(r.code, "not_enabled", code);
  }
});
