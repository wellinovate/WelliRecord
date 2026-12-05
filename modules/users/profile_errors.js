// Turns a profile-update error message into an HTTP answer. No database in this file.
// Messages that describe something the person did wrong are 400s with a code, never a generic 500.
const KNOWN = {
  "Invalid user id": "INVALID_USER_ID",
  "Profile not found": "PROFILE_NOT_FOUND",
  "Invalid dateOfBirth": "INVALID_DATE_OF_BIRTH",
  "No valid fields provided for update": "NO_VALID_FIELDS",
  "Each emergency contact must have a name": "EMERGENCY_CONTACT_INVALID",
  "Each emergency contact must have a phone number": "EMERGENCY_CONTACT_INVALID",
  "Full name must be at least 2 characters": "FULL_NAME_TOO_SHORT",
  "Emergency contacts must be an array": "EMERGENCY_CONTACT_INVALID",
  "Phone is required": "PHONE_REQUIRED",
  "Invalid gender": "INVALID_GENDER",
};

const LOCKED = {
  "Phone cannot be changed once set": {
    code: "PHONE_LOCKED",
    message: "Your phone number cannot be changed here once it is set. To change it, contact support@wellirecord.com.",
  },
  "Gender cannot be changed once set": {
    code: "GENDER_LOCKED",
    message: "Gender cannot be changed once it is set. To change it, contact support@wellirecord.com.",
  },
};

export const profileErrorResponse = (error) => {
  const msg = error?.message;
  if (LOCKED[msg]) return { status: 409, code: LOCKED[msg].code, message: LOCKED[msg].message };
  if (KNOWN[msg]) return { status: 400, code: KNOWN[msg], message: msg };
  return { status: 500, code: "PROFILE_UPDATE_FAILED", message: "Failed to update profile" };
};
