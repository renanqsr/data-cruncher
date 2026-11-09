import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { LanguageSwitch } from "@/features/site/language-switch";
import { NavLinks } from "./nav-links";
import { ThemeToggle } from "./theme-toggle";

export async function AppHeader({ demoExpiresAt }: { demoExpiresAt?: string | null }) {
  const t = await getTranslations();
  const format = await getFormatter();
  const locale = await getLocale();
  return (
    <header className="border-b border-rule">
      {demoExpiresAt ? (
        <div className="bg-warn-soft text-[15px]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 md:px-6">
            <span>{t("app.demoBanner", { date: format.dateTime(new Date(demoExpiresAt), { day: "2-digit", month: "2-digit" }) })}</span>
            <Link href="/signup?converter=1" className="font-semibold underline underline-offset-4">
              {t("app.demoKeep")}
            </Link>
          </div>
        </div>
      ) : null}
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 md:px-6">
        <div className="flex flex-wrap items-baseline gap-x-8 gap-y-1">
          <Link href="/app" className="font-display text-[22px] font-bold no-underline">
            {t("common.appName")}
          </Link>
          <NavLinks
            label={t("app.mainNav")}
            items={[
              { href: "/app", label: t("app.navQuestions") },
              { href: "/app/data", label: t("app.navData") },
              { href: "/app/reports", label: t("app.navReports") },
            ]}
          />
        </div>
        <div className="flex items-center gap-1 text-[15px]">
          <LanguageSwitch current={locale} />
          <ThemeToggle />
          <Link href="/app/account" className="px-2 py-2 underline-offset-4 hover:underline">
            {t("app.navAccount")}
          </Link>
          <form method="post" action="/auth/signout">
            <button type="submit" className="px-2 py-2 underline-offset-4 hover:underline">
              {t("auth.signOut")}
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
