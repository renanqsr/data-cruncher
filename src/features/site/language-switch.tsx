"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { LOCALE_COOKIE } from "@/i18n/config";

/** Troca o idioma gravando o cookie e recarregando os textos do servidor. */
export function LanguageSwitch({ current }: { current: string }) {
  const t = useTranslations("site");
  const router = useRouter();
  const target = current === "en" ? "pt-BR" : "en";

  function change() {
    document.cookie = `${LOCALE_COOKIE}=${target}; path=/; max-age=31536000; samesite=lax`;
    // ?lang= na URL tem prioridade sobre o cookie: sai da URL para a escolha valer.
    const url = new URL(window.location.href);
    if (url.searchParams.has("lang")) {
      url.searchParams.delete("lang");
      router.replace(url.pathname + url.search);
    }
    router.refresh();
  }

  return (
    <button type="button" onClick={change} lang={target} className="underline-offset-4 hover:underline">
      {t("switchLanguage")}
    </button>
  );
}
