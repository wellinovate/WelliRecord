import mongoose from "mongoose";
import express from "express";
import { protect, requireAdmin } from "../auth/auth_middleware.js";
import { UserProfile } from "../users/user_profile_model.js";
import { NinAttempt } from "./nin_attempt_model.js";
import { Account } from "../accounts/account_model.js";

/**
 * Removes the NIN link and the verified status from one account, so the real owner can verify. Used when support
 * has confirmed who the owner is. Leaves a "released" row in NinAttempt with the admin's id, and never touches the NIN.
 */
export async function releaseNinLink({ accountId, email, adminId, deps }) {
  // Support knows the patient's email, not the account id.
  if (!accountId && email) {
    const found = await deps.findAccountIdByEmail(String(email).trim().toLowerCase());
    if (!found) return { ok: false, status: 404, message: "No account has that email." };
    accountId = String(found);
  }
  if (!mongoose.Types.ObjectId.isValid(accountId)) return { ok: false, status: 400, message: "Unknown account." };
  const found = await deps.release(accountId);
  if (!found) return { ok: false, status: 404, message: "Profile not found." };
  await deps.audit({ accountId, adminId });
  console.warn(`[nin] link released by admin ${adminId} for account ${accountId}`);
  return { ok: true, status: 200, hadLink: found.hadLink };
}

const deps = {
  findAccountIdByEmail: async (email) => (await Account.findOne({ email }).select("_id").lean())?._id,
  release: async (accountId) => {
    const before = await UserProfile.findOne({ accountId }).select("+ninHash identityVerifiedAt").lean();
    if (!before) return null;
    await UserProfile.updateOne({ accountId }, { $unset: { ninHash: "", identityVerifiedAt: "", identityVerifiedBy: "", identityVerifiedMethod: "" } });
    return { hadLink: Boolean(before.ninHash || before.identityVerifiedAt) };
  },
  audit: ({ accountId, adminId }) => NinAttempt.create({ accountId, outcome: "released", requestId: `admin:${adminId}`, consentAt: new Date() }),
};

const router = express.Router();
router.post("/identity/nin/release", protect, requireAdmin, async (req, res) => {
  try {
    const r = await releaseNinLink({ accountId: req.body?.accountId, email: req.body?.email, adminId: req.user?.sub, deps });
    if (!r.ok) return res.status(r.status).json({ success: false, message: r.message });
    return res.json({ success: true, data: { released: true, hadLink: r.hadLink } });
  } catch (e) {
    console.error("releaseNinLink:", e?.message);
    return res.status(500).json({ success: false, message: "Could not release the link." });
  }
});

export default router;
