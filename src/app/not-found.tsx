import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { SiteFooter } from "@/features/site/site-footer";
import { ButtonLink } from "@/ui/primitives";

export default async function NotFound() {
  const t = await getTranslations();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-rule">
        <div className="mx-auto flex max-w-6xl px-4 py-3 md:px-6">
          <Link href="/" className="font-display text-[22px] font-bold no-underline">
            {t("common.appName")}
          </Link>
        </div>
      </header>
      <main id="conteudo" tabIndex={-1} className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-20 outline-none md:px-6">
        <p className="font-mono text-xs text-muted">404</p>
        <h1 className="font-display text-4xl font-semibold tracking-tight md:text-5xl">{t("errorPages.notFoundTitle")}</h1>
        <p className="max-w-[60ch] text-lg text-muted">{t("errorPages.notFoundBody")}</p>
        <div className="flex flex-wrap gap-3 pt-2">
          <ButtonLink href="/app">{t("errorPages.goApp")}</ButtonLink>
          <ButtonLink href="/" variant="secondary">
            {t("errorPages.goHome")}
          </ButtonLink>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
