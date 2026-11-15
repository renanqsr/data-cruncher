import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { parseSnapshot } from "@/core/report/snapshot";
import { getServerSupabase } from "@/data/supabase/server";
import { ReportView } from "@/features/reports/report-view";
import { LanguageSwitch } from "@/features/site/language-switch";
import { SiteFooter } from "@/features/site/site-footer";

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

type Shared = { title: string; publishedAt: string; snapshot: unknown; deletedSources: Array<{ versionId: string }> };

/** Relatório público: só leitura, sem login, revogável pelo autor a qualquer momento. */
export default async function SharedReportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f]{64}$/.test(token)) notFound();
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("get_shared_report", { p_token: token });
  if (error) throw new Error(`get_shared_report: ${error.message}`);
  const shared = data as Shared | null;
  const snapshot = shared ? parseSnapshot(shared.snapshot) : null;
  if (!shared || !snapshot) notFound();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-rule">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3 md:px-6">
          <Link href="/" className="font-display text-[22px] font-bold no-underline">
            {t("common.appName")}
          </Link>
          <LanguageSwitch current={locale} />
        </div>
      </header>
      <main id="conteudo" tabIndex={-1} className="outline-none mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-4 py-10 md:px-6">
        <p className="border-l-2 border-evidence pl-4 text-[15px] text-muted">{t("report.publicNote")}</p>
        <ReportView snapshot={snapshot} title={shared.title} deletedSources={shared.deletedSources.map((d) => d.versionId)} />
      </main>
      <SiteFooter />
    </div>
  );
}
