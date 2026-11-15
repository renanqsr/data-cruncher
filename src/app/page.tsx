import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { getServerSupabase } from "@/data/supabase/server";
import { DemoButton } from "@/features/auth/auth-forms";
import { ThemeToggle } from "@/features/shell/theme-toggle";
import { LanguageSwitch } from "@/features/site/language-switch";
import { SiteFooter } from "@/features/site/site-footer";
import { ButtonLink, Notice } from "@/ui/primitives";

export default async function Home({ searchParams }: { searchParams: Promise<{ conta?: string }> }) {
  const { conta } = await searchParams;
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await getServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const points = ["provenance", "formats", "browser"] as const;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-rule">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 md:px-6">
          <Link href="/" className="font-display text-[22px] font-bold no-underline">
            {t("common.appName")}
          </Link>
          <div className="flex items-center gap-1 text-[15px]">
            <LanguageSwitch current={locale} />
            <ThemeToggle />
            <Link href={signedIn ? "/app" : "/login"} className="px-2 py-2 font-semibold underline-offset-4 hover:underline">
              {signedIn ? t("home.openApp") : t("home.signIn")}
            </Link>
          </div>
        </div>
      </header>

      <main id="conteudo" tabIndex={-1} className="outline-none mx-auto flex w-full max-w-6xl flex-1 flex-col gap-16 px-4 py-12 md:px-6 md:py-20">
        {conta === "apagada" ? <Notice tone="ok">{t("home.accountDeleted")}</Notice> : null}
        <section className="grid gap-10 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-end">
          <div className="flex flex-col gap-6">
            <p className="font-mono text-xs text-muted">{t("home.kicker")}</p>
            <h1 className="font-display text-5xl font-semibold leading-[1.04] tracking-tight md:text-6xl">{t("home.title")}</h1>
            <p className="max-w-[52ch] text-xl text-muted">{t("home.subtitle")}</p>
          </div>
          <div className="flex flex-col gap-4 border-l-2 border-accent pl-6">
            {signedIn ? (
              <ButtonLink href="/app" className="self-start">
                {t("home.openApp")}
              </ButtonLink>
            ) : (
              <>
                <DemoButton />
                <p className="text-[15px]">
                  {t("home.or")}{" "}
                  <Link href="/signup" className="font-semibold underline underline-offset-4">
                    {t("home.createAccount")}
                  </Link>
                </p>
              </>
            )}
          </div>
        </section>

        <section aria-labelledby="how-title" className="flex flex-col gap-8">
          <h2 id="how-title" className="font-display text-3xl font-semibold">
            {t("home.howTitle")}
          </h2>
          <ol className="grid gap-8 border-t-[3px] border-double border-rule pt-8 md:grid-cols-3">
            {points.map((p, i) => (
              <li key={p} className="flex flex-col gap-2">
                <span className="font-mono text-xs text-muted">{String(i + 1).padStart(2, "0")}</span>
                <h3 className="font-display text-xl font-semibold">{t(`home.${p}Title`)}</h3>
                <p className="text-muted">{t(`home.${p}Body`)}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="example-title" className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-3">
            <h2 id="example-title" className="font-display text-3xl font-semibold">
              {t("home.exampleTitle")}
            </h2>
            <p className="text-muted">{t("home.exampleBody")}</p>
          </div>
          <figure className="flex flex-col gap-3 border-t-[3px] border-double border-rule pt-4">
            <p className="font-display text-xl">“{t("home.exampleQuestion")}”</p>
            <ul className="flex flex-wrap gap-1.5 text-[15px]">
              {(["exampleChip1", "exampleChip2", "exampleChip3"] as const).map((k) => (
                <li key={k} className="rounded-sm border border-evidence px-2.5 py-1">
                  {t(`home.${k}`)}
                </li>
              ))}
            </ul>
            <figcaption className="border-l-2 border-evidence pl-4 text-sm text-muted">{t("home.exampleCaption")}</figcaption>
          </figure>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
