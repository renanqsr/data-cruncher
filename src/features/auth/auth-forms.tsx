"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { rpc } from "@/data/rpc";
import { getBrowserSupabase } from "@/data/supabase/browser";
import { TERMS_VERSION } from "@/lib/legal";
import { Button, Field, Notice, TextLink } from "@/ui/primitives";
import { authErrorKey, type AuthErrorKey } from "./errors";
import { Turnstile, useCaptcha } from "./turnstile";

/** Só aceita destinos internos (evita redirecionamento aberto). */
export function safeNext(next: string | null | undefined, fallback = "/app") {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}

function confirmUrl() {
  return `${window.location.origin}/auth/confirm`;
}

function useAuthError() {
  const t = useTranslations("auth.errors");
  const [key, setKey] = useState<AuthErrorKey | null>(null);
  return { message: key ? t(key) : null, setFrom: (e: unknown) => setKey(authErrorKey(e)), set: setKey, clear: () => setKey(null) };
}

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

export function SignInForm({ next }: { next?: string }) {
  const t = useTranslations("auth");
  const router = useRouter();
  const error = useAuthError();
  const captcha = useCaptcha();
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    if (!isEmail(email)) return error.set("email_invalid");
    if (!password) return error.set("password_required");
    setBusy(true);
    error.clear();
    const captchaToken = await captcha.waitForToken();
    if (!captchaToken) {
      setBusy(false);
      return error.set("captcha_required");
    }
    const { error: authError } = await getBrowserSupabase().auth.signInWithPassword({ email, password, options: { captchaToken } });
    setBusy(false);
    captcha.consume();
    if (authError) return error.setFrom(authError);
    router.replace(safeNext(next));
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {error.message ? <Notice tone="danger">{error.message}</Notice> : null}
      <Field label={t("email")} name="email" type="email" autoComplete="email" required />
      <Field label={t("password")} name="password" type="password" autoComplete="current-password" required />
      <Turnstile action="login" onToken={captcha.onToken} />
      <Button type="submit" disabled={busy}>
        {t("signInSubmit")}
      </Button>
      <TextLink href="/forgot-password" className="self-start text-[15px]">
        {t("forgotLink")}
      </TextLink>
    </form>
  );
}

export function SignUpForm() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const error = useAuthError();
  const captcha = useCaptcha();
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    if (!isEmail(email)) return error.set("email_invalid");
    if (password.length < 10 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) return error.set("weak_password");
    setBusy(true);
    error.clear();
    const captchaToken = await captcha.waitForToken();
    if (!captchaToken) {
      setBusy(false);
      return error.set("captcha_required");
    }
    const { error: authError } = await getBrowserSupabase().auth.signUp({
      email,
      password,
      options: { captchaToken, emailRedirectTo: confirmUrl(), data: { locale } },
    });
    setBusy(false);
    captcha.consume();
    if (authError) return error.setFrom(authError);
    // Com confirmação ligada, e-mail já cadastrado devolve sucesso falso (sem identidades):
    // mostramos a mesma mensagem genérica para não revelar quem tem conta.
    setSentTo(email);
  }

  if (sentTo) return <CheckEmail email={sentTo} kind="signup" />;

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {error.message ? <Notice tone="danger">{error.message}</Notice> : null}
      <Field label={t("email")} name="email" type="email" autoComplete="email" required />
      <Field label={t("password")} name="password" type="password" autoComplete="new-password" hint={t("passwordHint")} required />
      <Turnstile action="signup" onToken={captcha.onToken} />
      <Button type="submit" disabled={busy}>
        {t("signUpSubmit")}
      </Button>
      <p className="text-sm text-muted">
        {t.rich("terms", {
          terms: (chunks) => <TextLink href="/terms">{chunks}</TextLink>,
          privacy: (chunks) => <TextLink href="/privacy">{chunks}</TextLink>,
        })}
      </p>
    </form>
  );
}

/** Tela "confira seu e-mail", com reenvio (espera de 60 s) e confirmação por código. */
export function CheckEmail({ email, kind }: { email: string; kind: "signup" | "recovery" }) {
  const t = useTranslations("auth");
  const router = useRouter();
  const error = useAuthError();
  const [wait, setWait] = useState(60);
  const [resent, setResent] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function resend() {
    error.clear();
    const supabase = getBrowserSupabase();
    const { error: authError } =
      kind === "signup"
        ? await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: confirmUrl() } })
        : await supabase.auth.resetPasswordForEmail(email, { redirectTo: confirmUrl() });
    if (authError) return error.setFrom(authError);
    setResent(true);
    setWait(60);
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = String(new FormData(event.currentTarget).get("code") ?? "").replace(/\D/g, "");
    setBusy(true);
    error.clear();
    const { error: authError } = await getBrowserSupabase().auth.verifyOtp({ email, token, type: kind === "signup" ? "email" : "recovery" });
    setBusy(false);
    if (authError) return error.setFrom(authError);
    router.replace(kind === "signup" ? "/app" : "/reset-password");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-5">
      <Notice tone="ok" title={t("checkEmailTitle")}>
        {kind === "signup" ? t("checkEmailBody", { email }) : t("forgotSent", { email })}
      </Notice>
      {error.message ? <Notice tone="danger">{error.message}</Notice> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={resend} disabled={wait > 0}>
          {wait > 0 ? t("resendIn", { seconds: wait }) : t("resend")}
        </Button>
        {resent ? <span className="text-sm text-muted">{t("resent")}</span> : null}
      </div>
      <form onSubmit={verifyCode} className="flex flex-col gap-3 border-t border-rule pt-5">
        <p className="font-semibold">{t("haveCode")}</p>
        <Field label={t("code")} name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
        <Button type="submit" variant="secondary" disabled={busy} className="self-start">
          {t("confirmCode")}
        </Button>
      </form>
    </div>
  );
}

export function ForgotPasswordForm() {
  const t = useTranslations("auth");
  const error = useAuthError();
  const captcha = useCaptcha();
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    if (!isEmail(email)) return error.set("email_invalid");
    setBusy(true);
    error.clear();
    const captchaToken = await captcha.waitForToken();
    if (!captchaToken) {
      setBusy(false);
      return error.set("captcha_required");
    }
    const { error: authError } = await getBrowserSupabase().auth.resetPasswordForEmail(email, {
      redirectTo: confirmUrl(),
      captchaToken,
    });
    setBusy(false);
    captcha.consume();
    if (authError) return error.setFrom(authError);
    setSentTo(email);
  }

  if (sentTo) return <CheckEmail email={sentTo} kind="recovery" />;

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <p className="text-muted">{t("forgotBody")}</p>
      {error.message ? <Notice tone="danger">{error.message}</Notice> : null}
      <Field label={t("email")} name="email" type="email" autoComplete="email" required />
      <Turnstile action="recovery" onToken={captcha.onToken} />
      <Button type="submit" disabled={busy}>
        {t("forgotSubmit")}
      </Button>
    </form>
  );
}

export function ResetPasswordForm() {
  const t = useTranslations("auth");
  const router = useRouter();
  const error = useAuthError();
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    if (password.length < 10 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) return error.set("weak_password");
    setBusy(true);
    error.clear();
    const { error: authError } = await getBrowserSupabase().auth.updateUser({ password });
    setBusy(false);
    if (authError) return error.setFrom(authError);
    router.replace("/app?senha=alterada");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {error.message ? <Notice tone="danger">{error.message}</Notice> : null}
      <Field label={t("newPassword")} name="password" type="password" autoComplete="new-password" hint={t("passwordHint")} required />
      <Button type="submit" disabled={busy}>
        {t("resetSubmit")}
      </Button>
    </form>
  );
}

export function OAuthButtons({ next }: { next?: string }) {
  const t = useTranslations("auth");
  const error = useAuthError();

  async function go(provider: "google" | "github") {
    error.clear();
    // Iniciado no cliente: um redirecionamento de Server Action seria bloqueado por form-action 'self'.
    const { error: authError } = await getBrowserSupabase().auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext(next))}` },
    });
    if (authError) error.setFrom(authError);
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-center text-sm text-muted">{t("orContinue")}</p>
      {error.message ? <Notice tone="danger">{error.message}</Notice> : null}
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={() => go("google")}>
          {t("google")}
        </Button>
        <Button variant="secondary" onClick={() => go("github")}>
          {t("github")}
        </Button>
      </div>
    </div>
  );
}

export function DemoButton() {
  const t = useTranslations("auth");
  const router = useRouter();
  const error = useAuthError();
  const captcha = useCaptcha();
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    error.clear();
    const captchaToken = await captcha.waitForToken();
    if (!captchaToken) {
      setBusy(false);
      return error.set("captcha_required");
    }
    const { error: authError } = await getBrowserSupabase().auth.signInAnonymously({ options: { captchaToken } });
    setBusy(false);
    captcha.consume();
    if (authError) return error.setFrom(authError);
    // A demo também aceita os termos (aviso ao lado do botão); falha aqui não bloqueia a entrada.
    await rpc("accept_terms", { p_version: TERMS_VERSION }).catch((e: unknown) => console.error("accept_terms", e));
    router.replace("/app?demo=1");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      {error.message ? <Notice tone="danger">{error.message}</Notice> : null}
      <Turnstile action="demo" onToken={captcha.onToken} />
      <Button variant="secondary" onClick={start} disabled={busy}>
        {t("tryDemo")}
      </Button>
      <p className="text-sm text-muted">
        {t("demoHint")} {t.rich("demoTerms", { terms: (chunks) => <TextLink href="/terms">{chunks}</TextLink> })}
      </p>
    </div>
  );
}
