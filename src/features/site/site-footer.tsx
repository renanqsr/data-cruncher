import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { LanguageSwitch } from "./language-switch";

export async function SiteFooter() {
  const t = await getTranslations("site");
  const locale = await getLocale();
  return (
    <footer className="border-t border-rule">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-5 text-sm text-muted md:px-6">
        <span>{t("credit")}</span>
        <nav aria-label={t("footerNav")} className="flex flex-wrap items-center gap-5">
          <Link href="/terms" className="underline-offset-4 hover:underline">
            {t("terms")}
          </Link>
          <Link href="/privacy" className="underline-offset-4 hover:underline">
            {t("privacy")}
          </Link>
          <LanguageSwitch current={locale} />
        </nav>
      </div>
    </footer>
  );
}
