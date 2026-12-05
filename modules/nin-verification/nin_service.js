import { randomUUID } from "node:crypto";
import { COUNTED_OUTCOMES, MAX_COUNTED_ATTEMPTS, cleanNin, hashNin, matchIdentity, phoneCheckRequired, phoneKey, phoneMatches, profileComplete } from "./nin_core.js";
import { NinProviderError, ninConfig } from "./nin_client.js";

const DAY_MS = 24 * 3600_000;
const LOCK_MS = 60_000;
const IN_USE = { ok: false, status: 409, code: "nin_in_use", message: "That NIN is already linked to another WelliRecord account. If this is your NIN, contact support." };

const fail = (status, code, message) => ({ ok: false, status, code, message });

/**
 * Checks a patient's NIN against 2AM and, when the name and date of birth match their profile, marks the profile
 * identity verified. `deps` holds the database and network calls so the rules can be tested without either.
 * The NIN is never returned, stored or logged.
 */
export async function verifyNin({ accountId, nin, consent, deps, env = process.env, now = () => new Date() }) {
  if (!ninConfig(env).enabled) return fail(503, "not_available", "The identity check is not available right now.");
  if (consent !== true) return fail(400, "consent_required", "Please agree to the identity check to continue.");
  const clean = cleanNin(nin);
  if (!clean) return fail(400, "invalid_nin", "Enter your 11-digit NIN.");

  const profile = await deps.getProfile(accountId);
  if (!profile) return fail(404, "no_profile", "Profile not found.");
  if (profile.identityVerifiedAt) return { ok: true, status: 200, already: true, verifiedAt: profile.identityVerifiedAt };
  if (!profileComplete(profile)) {
    return fail(422, "profile_incomplete", "Add your full name and date of birth to your profile first, then try again.");
  }

  const needPhone = phoneCheckRequired(env);
  if (needPhone && !phoneKey(profile.phone)) {
    return fail(422, "profile_incomplete", "Add your phone number to your profile first, then try again.");
  }

  // One lookup at a time per account: the attempt count below is read before the paid call and written after it.
  const locked = await deps.acquireLock(accountId, new Date(now().getTime() + LOCK_MS));
  if (!locked) return fail(429, "in_progress", "A check is already running. Wait a moment and try again.");
  try {
    return await runCheck();
  } finally {
    await deps.releaseLock(accountId).catch(() => {});
  }

  async function runCheck() {
  const since = new Date(now().getTime() - DAY_MS);
  const used = await deps.countAttempts(accountId, since, COUNTED_OUTCOMES);
  if (used >= MAX_COUNTED_ATTEMPTS) {
    return fail(429, "too_many_attempts", "You have reached the limit for today. Try again tomorrow or contact support.");
  }
  const dailyCap = Number(env.TWOAM_DAILY_LIMIT || 200);
  if ((await deps.countAllAttempts(since)) >= dailyCap) {
    return fail(503, "not_available", "The identity check is not available right now.");
  }

  // One NIN, one account. Checked before the paid lookup, and again by a unique index when it is saved.
  const ninHash = hashNin(clean, ninConfig(env).hashSecret);
  const owner = await deps.findOwnerByHash(ninHash);
  if (owner && String(owner) !== String(accountId)) return IN_USE;

  const consentAt = now();
  let record;
  try {
    record = await deps.lookup({ nin: clean, idempotencyKey: `wr-nin-${randomUUID()}` });
  } catch (e) {
    const code = e instanceof NinProviderError ? e.code : "provider_down";
    if (code === "not_found") {
      await deps.recordAttempt({ accountId, outcome: "not_found", consentAt });
      return fail(422, "not_found", "We could not find that NIN. Check the number and try again.");
    }
    if (["not_enabled", "client_not_approved", "client_suspended", "scope_not_permitted"].includes(code)) {
      // A setup matter on our side with 2AM and NIMC, not a failure by the person. It is not counted against their attempts.
      console.warn(`[nin] identity check not enabled by the provider: ${code}`);
      await deps.recordAttempt({ accountId, outcome: "provider_error", consentAt });
      return fail(503, "not_enabled", "Identity linking is not available yet. We are finishing the setup, and your WelliRecord account works as normal. Please try again later.");
    }
    console.warn(`[nin] provider error: ${code}`); // code only, never the NIN or the response
    await deps.recordAttempt({ accountId, outcome: "provider_error", consentAt });
    return fail(502, "provider_error", "The identity check is unavailable right now. Try again later.");
  }

  const m = matchIdentity(profile, record);
  if (!m.ok) {
    await deps.recordAttempt({ accountId, outcome: "mismatch", requestId: record.requestId, consentAt });
    return fail(
      422,
      "mismatch",
      "The name or date of birth on that NIN does not match your WelliRecord profile. Check your profile details and try again.",
    );
  }

  // Proof of possession: the account's phone must be on the NIN record. Someone who only knows another person's
  // NIN, name and date of birth does not hold that person's phone number.
  if (needPhone && !phoneMatches(profile.phone, record.phones)) {
    await deps.recordAttempt({ accountId, outcome: "mismatch", requestId: record.requestId, consentAt });
    return fail(
      422,
      "phone_mismatch",
      "The phone number on that NIN record does not match the phone number on your WelliRecord account. If the number on your NIN is old, contact support.",
    );
  }

  const verifiedAt = now();
  try {
    await deps.markVerified(accountId, verifiedAt, ninHash);
  } catch (e) {
    if (e?.code === 11000) return IN_USE; // another account saved the same NIN first
    throw e;
  }
  await deps.recordAttempt({ accountId, outcome: "verified", requestId: record.requestId, consentAt });
  return { ok: true, status: 200, already: false, verifiedAt };
  }
}
