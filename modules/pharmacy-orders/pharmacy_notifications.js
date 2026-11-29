import { UserProfile } from "../users/user_profile_model.js";
import { OrganizationProfile } from "../organizations/organizations_model.js";
import { createNotification } from "../notifications/notification_services.js";
import { DeliveryLog } from "../notifications/delivery_log_model.js";
import { sendSms } from "../../shared/utils/termii.js";

const CONTEXT = "medication_dispensed";

// A failed log write must never hide the result of the send.
const log = async (entry) => {
  try {
    await DeliveryLog.create({ channel: "sms", context: CONTEXT, ...entry });
  } catch (err) {
    console.error("Medication SMS log failed:", err.message);
  }
};

// Called after a dispense has succeeded. Never throws, so a notification problem
// cannot turn a good dispense into an error. The SMS carries no drug or pharmacy name.
export const notifyMedicationDispensed = async ({ patientId, organizationId, medicationName }) => {
  const out = { inApp: "skipped", sms: "skipped" };
  try {
    const [patient, org] = await Promise.all([
      UserProfile.findById(patientId).select("phone accountId").lean(),
      OrganizationProfile.findOne({ accountId: organizationId }).select("organizationName").lean(),
    ]);
    if (!patient) return out;

    if (patient.accountId) {
      try {
        await createNotification({
          recipientAccountId: patient.accountId,
          type: "medication_dispensed",
          title: "Medication dispensed",
          body: `${org?.organizationName || "A pharmacy"} dispensed ${medicationName}. It is now in your WelliRecord.`,
          link: "/vault",
        });
        out.inApp = "sent";
      } catch (err) {
        console.error("Dispense in-app notification failed:", err.message);
        out.inApp = "failed";
      }
    }

    if (!patient.phone) return out;
    try {
      await sendSms({
        phoneNumber: patient.phone,
        message: "WelliRecord: a pharmacy has added a medication to your record. Open the app to view it.",
      });
      await log({ status: "sent", recipient: patient.phone });
      out.sms = "sent";
    } catch (err) {
      await log({ status: "failed", recipient: patient.phone, errorMessage: err?.message || "Unknown error" });
      out.sms = "failed";
    }
  } catch (err) {
    console.error("notifyMedicationDispensed failed:", err.message);
  }
  return out;
};
