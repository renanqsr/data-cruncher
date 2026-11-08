/** Traduz erros do Supabase Auth em chaves de mensagem (messages/*.json → auth.errors.*). */
export type AuthErrorKey =
  | "invalid_credentials"
  | "email_not_confirmed"
  | "weak_password"
  | "same_password"
  | "rate_limited"
  | "captcha_failed"
  | "captcha_required"
  | "email_invalid"
  | "password_required"
  | "identity_exists"
  | "email_exists"
  | "session_expired"
  | "network"
  | "unknown";

const BY_CODE: Record<string, AuthErrorKey> = {
  invalid_credentials: "invalid_credentials",
  invalid_grant: "invalid_credentials",
  email_not_confirmed: "email_not_confirmed",
  weak_password: "weak_password",
  same_password: "same_password",
  over_request_rate_limit: "rate_limited",
  over_email_send_rate_limit: "rate_limited",
  over_sms_send_rate_limit: "rate_limited",
  captcha_failed: "captcha_failed",
  identity_already_exists: "identity_exists",
  email_exists: "email_exists",
  user_already_exists: "email_exists",
  session_expired: "session_expired",
  session_not_found: "session_expired",
  refresh_token_not_found: "session_expired",
  bad_jwt: "session_expired",
  email_address_invalid: "email_invalid",
  validation_failed: "email_invalid",
  otp_expired: "invalid_credentials",
};

export function authErrorKey(error: unknown): AuthErrorKey {
  if (!error || typeof error !== "object") return "unknown";
  const e = error as { code?: unknown; status?: unknown; name?: unknown; message?: unknown };
  if (typeof e.code === "string" && BY_CODE[e.code]) return BY_CODE[e.code]!;
  if (e.name === "AuthRetryableFetchError" || e.status === 0) return "network";
  if (e.status === 429) return "rate_limited";
  if (typeof e.message === "string" && /captcha/i.test(e.message)) return "captcha_failed";
  return "unknown";
}
