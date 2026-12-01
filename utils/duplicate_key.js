const LABELS = { phone: "phone number", email: "email address" };

// Maps a Mongo duplicate-key error (code 11000) to a 409 body.
// Never includes the clashing value.
export function duplicateKeyResponse(err) {
  if (!err || err.code !== 11000) return null;
  const field = Object.keys(err.keyPattern || err.keyValue || {})[0];
  const label = LABELS[field];
  return {
    status: 409,
    body: {
      success: false,
      message: label
        ? `That ${label} is already in use.`
        : "That record already exists.",
      code: field && LABELS[field] ? `${field.toUpperCase()}_TAKEN` : "DUPLICATE",
    },
  };
}
