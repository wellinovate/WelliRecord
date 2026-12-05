import mongoose from "mongoose";
const { Schema } = mongoose;

// One row for each Paystack checkout a provider started. The reconciler verifies the ones that were never
// settled, so a provider who pays and closes the browser is still credited without a webhook.
const checkoutSchema = new Schema(
  {
    reference: { type: String, required: true, unique: true, index: true },
    organizationId: { type: Schema.Types.ObjectId, required: true, index: true },
    months: { type: Number, required: true },
    amountKobo: { type: Number, required: true },
    settledAt: { type: Date },
    closedAt: { type: Date }, // given up on: never paid, or paid wrongly and logged for a person to look at
    closedReason: { type: String, default: "" },
    checks: { type: Number, default: 0 },
    lastCheckedAt: { type: Date },
  },
  { timestamps: true, collection: "subscription_checkouts" },
);

export const SubscriptionCheckout = mongoose.models.SubscriptionCheckout || mongoose.model("SubscriptionCheckout", checkoutSchema);
