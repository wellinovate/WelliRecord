import mongoose from "mongoose";
const { Schema } = mongoose;

const invoiceSchema = new Schema(
  {
    number: { type: String, required: true, unique: true },
    // One invoice per organisation, kind and period start, so a retried job never issues a second one.
    dedupeKey: { type: String, required: true, unique: true },
    organizationId: { type: Schema.Types.ObjectId, required: true, index: true },
    kind: { type: String, enum: ["first", "renewal"], required: true },
    planKey: { type: String, default: "" },
    plan: { type: String, default: "" },
    months: { type: Number, default: 1 },
    coversFrom: { type: Date },
    coversTo: { type: Date },
    subtotalKobo: { type: Number, required: true },
    vatRateBps: { type: Number, required: true },
    vatKobo: { type: Number, required: true },
    totalKobo: { type: Number, required: true },
    yearly: {
      type: new Schema({ subtotalKobo: Number, vatKobo: Number, totalKobo: Number }, { _id: false }),
      default: null,
    },
    billTo: {
      type: new Schema({ name: String, email: String, address: String }, { _id: false }),
      default: () => ({}),
    },
    issuedAt: { type: Date, default: Date.now },
    dueAt: { type: Date },
    status: { type: String, enum: ["issued", "paid", "void"], default: "issued", index: true },
    emailedAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },
    paymentReference: { type: String, default: "" },
  },
  { timestamps: true, collection: "subscription_invoices" },
);

const counterSchema = new Schema({ _id: String, seq: { type: Number, default: 0 } });

// Named SubscriptionInvoice: the billing module already registers a model called "Invoice".
export const Invoice = mongoose.models.SubscriptionInvoice || mongoose.model("SubscriptionInvoice", invoiceSchema);
export const InvoiceCounter = mongoose.models.SubscriptionInvoiceCounter || mongoose.model("SubscriptionInvoiceCounter", counterSchema, "subscription_invoice_counters");
