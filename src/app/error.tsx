"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { Button, ButtonLink } from "@/ui/primitives";

/** Erro inesperado numa página: explica, registra e oferece tentar de novo (nunca tela em branco). */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("errorPages");
  useEffect(() => {
    console.error("page error", error);
  }, [error]);
  const digest = (error as { digest?: string } | null)?.digest;
  return (
    <main id="conteudo" tabIndex={-1} className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-20 outline-none md:px-6">
      <h1 className="font-display text-4xl font-semibold tracking-tight">{t("errorTitle")}</h1>
      <p className="max-w-[60ch] text-lg text-muted">{t("errorBody")}</p>
      {digest ? <p className="font-mono text-xs text-muted">{t("errorCode", { code: digest })}</p> : null}
      <div className="flex flex-wrap gap-3 pt-2">
        <Button onClick={() => retry()}>{t("retry")}</Button>
        <ButtonLink href="/" variant="secondary">
          {t("goHome")}
        </ButtonLink>
      </div>
    </main>
  );
}
