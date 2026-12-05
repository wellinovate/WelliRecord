// Builds the database update for one received payment. No database in this file.
//
// The update only applies if the subscription still has the period end that was read and does not
// yet list the reference. Two payers of the same reference (the webhook and the return page, or the
// reconciler) can therefore never both write it: the second finds nothing to match and re-reads.
import { nextPeriodEnd, subscriptionState, PLANS } from "./subscription_rules.js";
import { priceWithVatKobo } from "./invoice_rules.js";

export const buildPaymentUpdate = (sub, { reference, months, amountKobo, source = "manual", recordedBy = "", now = new Date() }) => {
  const plan = PLANS[sub.planKey];
  const m = months == null ? plan?.months ?? 12 : months;
  const wasState = subscriptionState(sub, now);
  const end = nextPeriodEnd(sub, m, now);
  const amount = Number.isFinite(Number(amountKobo))
    ? Number(amountKobo)
    : (priceWithVatKobo(plan, m) ?? Math.round((sub.amountKobo * m) / (plan?.months || m)));
  return {
    wasState,
    end,
    filter: { _id: sub._id, periodEnd: sub.periodEnd, "payments.reference": { $ne: reference } },
    update: {
      $push: { payments: { reference, amountKobo: amount, months: m, source, recordedBy, paidAt: now, periodEndAfter: end } },
      $set: { periodEnd: end, status: "active", trial: false, ...(wasState === "suspended" ? { resumedAt: now } : {}) },
    },
  };
};
