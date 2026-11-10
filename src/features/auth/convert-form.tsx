"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { getBrowserSupabase } from "@/data/supabase/browser";
import { Button, Field, Notice } from "@/ui/primitives";
import { authErrorKey } from "./errors";

/**
 * Demo → conta permanente sem perder os dados: liga um e-mail à sessão anônima atual.
 * Depois de confirmar o e-mail, a pessoa cria a senha na tela de conta.
 * E-mail que já tem conta: o Supabase recusa; os dados da demo não são transferidos (aviso).
 */
export function ConvertForm() {
  const t = useTranslations("auth");
  const tErr = useTranslations("auth.errors");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError(tErr("email_invalid"));
    setBusy(true);
    setError(null);
    const { error: authError } = await getBrowserSupabase().auth.updateUser({ email }, { emailRedirectTo: `${window.location.origin}/auth/confirm` });
    setBusy(false);
    if (authError) {
      const key = authErrorKey(authError);
      return setError(key === "email_exists" ? t("convertExists") : tErr(key));
    }
    setSentTo(email);
  }

  if (sentTo) {
    return (
      <Notice tone="ok" title={t("checkEmailTitle")}>
        {t("convertSent", { email: sentTo })}
      </Notice>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <p className="text-muted">{t("convertBody")}</p>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field label={t("email")} name="email" type="email" autoComplete="email" required />
      <Button type="submit" disabled={busy}>
        {t("convertSubmit")}
      </Button>
    </form>
  );
}
