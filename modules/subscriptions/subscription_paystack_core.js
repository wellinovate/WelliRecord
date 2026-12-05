import crypto from "node:crypto";

// Rules for subscription payments through Paystack. No network, no database.

const REF_PREFIX = "ws-";

// ws-<organisation account id>-<8 hex>. A new one for each attempt.
export const buildReference = (organizationId) => `${REF_PREFIX}${organizationId}-${crypto.randomBytes(4).toString("hex")}`;

export const parseReference = (reference) => {
  const m = /^ws-([0-9a-f]{24})-[0-9a-f]{8}$/i.exec(String(reference || ""));
  return m ? m[1] : null;
};

// Paystack signs the raw body with HMAC-SHA512 using the secret key.
export const validSignature = (rawBody, signature, secret) => {
  if (!secret || !signature || !rawBody) return false;
  const want = crypto.createHmac("sha512", secret).update(rawBody).digest("hex");
  const got = String(signature).toLowerCase();
  if (got.length !== want.length) return false;
  return crypto.timingSafeEqual(Buffer.from(want), Buffer.from(got));
};

// What a verified Paystack transaction must show before a period is extended.
// Returns { ok, reason }. The amount must be at least the plan price for the months being bought.
export const checkVerifiedTransaction = (tx, { reference, expectedKobo }) => {
  if (!tx || tx.status !== "success") return { ok: false, reason: "not_successful" };
  if (tx.reference !== reference) return { ok: false, reason: "reference_mismatch" };
  if (String(tx.currency || "NGN").toUpperCase() !== "NGN") return { ok: false, reason: "wrong_currency" };
  if (!Number.isFinite(Number(tx.amount)) || Number(tx.amount) < expectedKobo) return { ok: false, reason: "underpaid" };
  return { ok: true };
};

// Only monthly and yearly checkouts exist.
export const ALLOWED_MONTHS = [1, 12];
export const monthsForInterval = (interval) => (String(interval || "").toLowerCase() === "yearly" ? 12 : 1);

// The months the checkout was created for. Our server set them in the Paystack metadata, so the payer cannot change them.
export const monthsFromTransaction = (tx, fallback = 1) => {
  let meta = tx?.metadata;
  if (typeof meta === "string") { try { meta = JSON.parse(meta); } catch { meta = null; } }
  const m = Number(meta?.months);
  return ALLOWED_MONTHS.includes(m) ? m : fallback;
};

// Reconciler: a checkout is first looked at after 3 minutes, and given up on after 2 days.
export const RECONCILE_AFTER_MS = 3 * 60 * 1000;
export const GIVE_UP_AFTER_MS = 48 * 60 * 60 * 1000;
const PROBLEMS = ["underpaid", "wrong_currency", "reference_mismatch"];

// What to do with an unsettled checkout after asking Paystack. "review" is a real payment that did not match
// what we expected: it is logged and closed so a person looks at it, never credited by guesswork.
export const checkoutAction = ({ ageMs, result }) => {
  if (result?.ok) return "settled";
  if (PROBLEMS.includes(result?.reason)) return "review";
  return ageMs >= GIVE_UP_AFTER_MS ? "close" : "wait";
};
