import { getTranslations } from "next-intl/server";

/** Primeiro item da página: leva o foco do teclado direto ao conteúdo, pulando o cabeçalho. */
export async function SkipLink() {
  const t = await getTranslations("site");
  return (
    <a href="#conteudo" className="sr-only z-50 rounded-sm bg-ink px-4 py-2 text-bg focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
      {t("skipToContent")}
    </a>
  );
}
