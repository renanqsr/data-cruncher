import { getFormatter, getMessages, getTranslations } from "next-intl/server";
import Link from "next/link";
import { TERMS_VERSION } from "@/lib/legal";
import { SiteFooter } from "./site-footer";

export async function LegalPage({ kind }: { kind: "terms" | "privacy" }) {
  const t = await getTranslations("legal");
  const tc = await getTranslations("common");
  const format = await getFormatter();
  const messages = (await getMessages()) as { legal: Record<"terms" | "privacy", Record<string, { title: string; body: string }>> };
  const sections = Object.keys(messages.legal[kind]);
  const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-rule">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 md:px-6">
          <Link href="/" className="font-display text-[22px] font-bold no-underline">
            {tc("appName")}
          </Link>
          <Link href="/" className="text-[15px] underline-offset-4 hover:underline">
            {t("back")}
          </Link>
        </div>
      </header>
      <main id="conteudo" tabIndex={-1} className="outline-none mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-12 md:px-6">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-4xl font-semibold tracking-tight md:text-5xl">{kind === "terms" ? t("termsTitle") : t("privacyTitle")}</h1>
          <p className="font-mono text-xs text-muted">{t("updated", { date: format.dateTime(new Date(`${TERMS_VERSION}T12:00:00Z`), { dateStyle: "long" }) })}</p>
        </div>
        <ol className="flex flex-col gap-8">
          {sections.map((key, i) => (
            <li key={key} className="flex flex-col gap-3">
              <h2 className="font-display text-2xl font-semibold">
                <span className="mr-2 font-mono text-sm text-muted">{String(i + 1).padStart(2, "0")}</span>
                {t(`${kind}.${key}.title` as "terms.s1.title")}
              </h2>
              {t(`${kind}.${key}.body` as "terms.s1.body")
                .split("\n\n")
                .map((p, j) => (
                  <p key={j} className="max-w-[68ch] leading-relaxed">
                    {p}
                  </p>
                ))}
            </li>
          ))}
          <li className="flex flex-col gap-3">
            <h2 className="font-display text-2xl font-semibold">{t("contactTitle")}</h2>
            <p className="max-w-[68ch] leading-relaxed">{t("contactBody", { email: contact || t("contactPending") })}</p>
          </li>
        </ol>
      </main>
      <SiteFooter />
    </div>
  );
}
