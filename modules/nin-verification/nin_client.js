// 2AM Connect NIN lookup: POST {base}/v1/verify/raw-nin with a Bearer key.
// The response carries the whole NIMC record (photo, address, next of kin and more). Only the four fields
// needed to compare identity are kept, everything else is dropped here and never leaves this function.

export class NinProviderError extends Error {
  constructor(code, status) {
    super(code);
    this.name = "NinProviderError";
    this.code = code; // not_configured | not_enabled | provider_auth | provider_balance | not_found | rate_limited | provider_down | bad_response
    this.status = status || 0;
  }
}

export function ninConfig(env = process.env) {
  const key = (env.TWOAM_API_KEY || "").trim();
  // The reason must be one of the keys from GET /v1/verify/request-reasons and must describe our real purpose.
  const reason = (env.TWOAM_REQUEST_REASON || "").trim();
  const baseUrl = (env.TWOAM_API_URL || "https://nin-api.2am.ng").trim().replace(/\/+$/, "");
  // Secret for the one-way fingerprint that stops one NIN verifying two accounts. Without it the feature stays off.
  const hashSecret = (env.NIN_HASH_SECRET || "").trim();
  return { key, reason, baseUrl, hashSecret, enabled: Boolean(key && reason && hashSecret.length >= 16) };
}

export async function lookupNin({ nin, idempotencyKey, env = process.env, fetchImpl = fetch, timeoutMs = 15000 }) {
  const cfg = ninConfig(env);
  if (!cfg.key || !cfg.reason) throw new NinProviderError("not_configured");

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await fetchImpl(`${cfg.baseUrl}/v1/verify/raw-nin`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.key}`,
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: JSON.stringify({ nin, requestReason: cfg.reason }),
      signal: ctrl.signal,
    });
  } catch {
    throw new NinProviderError("provider_down");
  } finally {
    clearTimeout(timer);
  }

  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (!res.ok || body?.status === false) {
    // 2AM's error envelope: { status:false, code, message, errorCode }. errorCode is the reliable signal.
    const ec = typeof body?.errorCode === "string" ? body.errorCode : "";
    console.warn(`[nin] 2AM answered ${res.status}${ec ? ` ${ec}` : ""}`); // codes only, never the NIN or the record
    const byCode = {
      missing_api_key: "provider_auth",
      invalid_api_key: "provider_auth",
      client_suspended: "client_suspended",
      client_not_approved: "client_not_approved",
      scope_not_permitted: "scope_not_permitted",
      insufficient_balance: "provider_balance",
      validation_failed: "bad_request",
      verification_in_progress: "busy",
      idempotency_key_conflict: "busy",
      upstream_rejected: "not_found",
      upstream_unavailable: "provider_down",
    };
    // NIMC has not enabled this client's industry or reason. 2AM sends it as upstream_unavailable with this wording in the message.
    if (/industry|not available for your/i.test(String(body?.message || "")) && (ec === "upstream_unavailable" || res.status === 424)) throw new NinProviderError("not_enabled", res.status);
    if (byCode[ec]) throw new NinProviderError(byCode[ec], res.status);
    if (res.status === 401 || res.status === 403) throw new NinProviderError("provider_auth", res.status);
    if (res.status === 402) throw new NinProviderError("provider_balance", res.status);
    if (res.status === 404) throw new NinProviderError("not_found", res.status);
    if (res.status === 429) throw new NinProviderError("rate_limited", res.status);
    if (res.status >= 500) throw new NinProviderError("provider_down", res.status);
    throw new NinProviderError("bad_response", res.status);
  }

  if (!body || typeof body !== "object") throw new NinProviderError("bad_response", res.status);
  // 2AM wraps the result twice: body.data is the transaction and body.data.data is the NIMC record.
  const tx = body.data && typeof body.data === "object" ? body.data : body;
  const b = tx.data && typeof tx.data === "object" ? tx.data : tx;
  const str = (v) => (typeof v === "string" ? v : "");
  const record = {
    firstName: str(b.firstName),
    lastName: str(b.lastName),
    middleName: str(b.middleName),
    dateOfBirth: str(b.dateOfBirth),
    // Phone numbers on the NIN record are used once, in memory, to confirm the person holds that number. Never stored or logged.
    phones: [str(b.phone), str(b.phone2)].filter(Boolean),
    requestId: (str(b.requestId) || str(tx.requestId)).slice(0, 64),
  };
  if (!record.firstName || !record.lastName || !record.dateOfBirth) {
    console.warn(`[nin] 2AM record is missing a field; keys received: ${Object.keys(b).join(",")}`); // names only
    throw new NinProviderError("bad_response", res.status);
  }
  return record;
}
