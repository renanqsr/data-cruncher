"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { rpc } from "@/data/rpc";
import { getBrowserSupabase } from "@/data/supabase/browser";
import { authErrorKey } from "@/features/auth/errors";
import { Turnstile, useCaptcha } from "@/features/auth/turnstile";
import { LOCALE_COOKIE } from "@/i18n/config";
import { Button, Field, Notice } from "@/ui/primitives";

const strong = (p: string) => p.length >= 10 && /[a-zA-Z]/.test(p) && /\d/.test(p);

export function LocaleForm({ current }: { current: "pt-BR" | "en" }) {
  const t = useTranslations("account");
  const router = useRouter();
  const [value, setValue] = useState(current);
  const [state, setState] = useState<"idle" | "busy" | "saved" | "error">("idle");

  async function save(next: "pt-BR" | "en") {
    setValue(next);
    setState("busy");
    try {
      // Vale para a tela (cookie) e para os e-mails (perfil + metadados do usuário).
      await rpc("update_profile", { p_locale: next });
      document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
      setState("saved");
      router.refresh();
    } catch (error) {
      console.error("update_profile", error);
      setState("error");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="flex max-w-xs flex-col gap-1.5">
        <span className="font-semibold">{t("language")}</span>
        <select className="min-h-11 rounded-sm border border-rule bg-surface px-3" value={value} disabled={state === "busy"} onChange={(e) => void save(e.target.value as "pt-BR" | "en")}>
          <option value="pt-BR">{t("langPt")}</option>
          <option value="en">{t("langEn")}</option>
        </select>
      </label>
      <p className="text-sm text-muted">{t("languageHint")}</p>
      {state === "saved" ? <Notice tone="ok">{t("saved")}</Notice> : null}
      {state === "error" ? <Notice tone="danger">{t("saveFailed")}</Notice> : null}
    </div>
  );
}

/**
 * Troca de senha pedindo a atual: confirma reautenticando (com captcha) antes de gravar a nova.
 * Contas só com Google/GitHub não têm senha: o formulário não aparece para elas.
 */
export function PasswordForm({ email }: { email: string }) {
  const t = useTranslations("account");
  const tAuth = useTranslations("auth");
  const tAuthErr = useTranslations("auth.errors");
  const captcha = useCaptcha();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const current = String(data.get("current") ?? "");
    const next = String(data.get("next") ?? "");
    if (!current) return setMessage({ tone: "danger", text: tAuthErr("password_required") });
    if (!strong(next)) return setMessage({ tone: "danger", text: tAuthErr("weak_password") });
    setBusy(true);
    setMessage(null);
    const captchaToken = await captcha.waitForToken();
    if (!captchaToken) {
      setBusy(false);
      return setMessage({ tone: "danger", text: tAuthErr("captcha_required") });
    }
    const supabase = getBrowserSupabase();
    const check = await supabase.auth.signInWithPassword({ email, password: current, options: { captchaToken } });
    captcha.consume();
    if (check.error) {
      setBusy(false);
      const key = authErrorKey(check.error);
      return setMessage({ tone: "danger", text: key === "invalid_credentials" ? t("wrongCurrent") : tAuthErr(key) });
    }
    const { error } = await supabase.auth.updateUser({ password: next, current_password: current });
    setBusy(false);
    if (error) return setMessage({ tone: "danger", text: tAuthErr(authErrorKey(error)) });
    form.reset();
    setMessage({ tone: "ok", text: t("passwordChanged") });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-md flex-col gap-4">
      <Field label={tAuth("currentPassword")} name="current" type="password" autoComplete="current-password" required />
      <Field label={tAuth("newPassword")} name="next" type="password" autoComplete="new-password" hint={tAuth("passwordHint")} required />
      <Turnstile action="password" onToken={captcha.onToken} />
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <Button type="submit" variant="secondary" disabled={busy} className="self-start">
        {t("changePassword")}
      </Button>
    </form>
  );
}

/** Primeira senha (conta vinda da demo ou do Google/GitHub): não há senha atual a conferir. */
export function SetPasswordForm() {
  const t = useTranslations("account");
  const tAuth = useTranslations("auth");
  const tAuthErr = useTranslations("auth.errors");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = String(new FormData(event.currentTarget).get("next") ?? "");
    if (!strong(next)) return setMessage({ tone: "danger", text: tAuthErr("weak_password") });
    setBusy(true);
    const { error } = await getBrowserSupabase().auth.updateUser({ password: next });
    setBusy(false);
    if (error) return setMessage({ tone: "danger", text: tAuthErr(authErrorKey(error)) });
    setMessage({ tone: "ok", text: t("passwordCreated") });
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-md flex-col gap-4">
      <p className="text-[15px] text-muted">{t("setPasswordBody")}</p>
      <Field label={tAuth("newPassword")} name="next" type="password" autoComplete="new-password" hint={tAuth("passwordHint")} required />
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <Button type="submit" variant="secondary" disabled={busy} className="self-start">
        {t("setPassword")}
      </Button>
    </form>
  );
}

export function DeleteAccount({ isDemo }: { isDemo: boolean }) {
  const t = useTranslations("account");
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const word = t("deleteWord");

  async function run() {
    setBusy(true);
    setError(false);
    try {
      const res = await fetch("/api/account/delete", { method: "POST" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      window.location.assign("/?conta=apagada");
    } catch (e) {
      console.error("delete account", e);
      setError(true);
      setBusy(false);
    }
  }

  if (!asking) {
    return (
      <div className="flex flex-col gap-2">
        <p className="max-w-[62ch] text-[15px] text-muted">{isDemo ? t("deleteDemoBody") : t("deleteBody")}</p>
        <Button variant="quiet" className="self-start text-danger" onClick={() => setAsking(true)}>
          {t("delete")}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex max-w-xl flex-col gap-3 border-l-2 border-danger bg-danger-soft px-4 py-3">
      <p className="text-[15px]">{t("deleteConfirm", { word })}</p>
      <input aria-label={t("deleteType", { word })} value={typed} onChange={(e) => setTyped(e.target.value)} className="min-h-11 max-w-xs rounded-sm border border-danger bg-surface px-3" />
      <div className="flex flex-wrap gap-3">
        <Button variant="danger" disabled={busy || typed.trim().toLowerCase() !== word.toLowerCase()} onClick={() => void run()}>
          {t("deleteForever")}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => setAsking(false)}>
          {t("cancel")}
        </Button>
      </div>
      {error ? <Notice tone="danger">{t("deleteFailed")}</Notice> : null}
    </div>
  );
}
