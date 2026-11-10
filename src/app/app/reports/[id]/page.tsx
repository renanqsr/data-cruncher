import { getTranslations } from "next-intl/server";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { parseSnapshot } from "@/core/report/snapshot";
import { getServerSupabase } from "@/data/supabase/server";
import { ReportActions } from "@/features/reports/report-actions";
import { ReportView } from "@/features/reports/report-view";
import { Notice, TextLink } from "@/ui/primitives";

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await getTranslations();
  const supabase = await getServerSupabase();
  const [{ data: report, error }, claims] = await Promise.all([
    supabase.from("reports").select("id, title, snapshot, share_enabled, share_token, source_version_ids, investigation_id").eq("id", id).maybeSingle(),
    supabase.auth.getClaims(),
  ]);
  if (error) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 md:px-6">
        <Notice tone="danger">{t("errors.load_failed")}</Notice>
      </main>
    );
  }
  if (!report) notFound();
  const snapshot = parseSnapshot(report.snapshot);
  if (!snapshot) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 md:px-6">
        <Notice tone="danger">{t("report.unsupported")}</Notice>
      </main>
    );
  }
  // Origem apagada é calculada na hora de exibir (o snapshot não muda).
  const { data: versions } = await supabase.from("dataset_versions").select("id, status").in("id", report.source_version_ids);
  const present = new Set((versions ?? []).filter((v) => v.status !== "deleted").map((v) => v.id));
  const deletedSources = report.source_version_ids.filter((v) => !present.has(v));
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const isDemo = Boolean((claims.data?.claims as { is_anonymous?: boolean } | undefined)?.is_anonymous);

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-8 px-4 py-10 md:px-6">
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-[15px] text-muted">
        <TextLink href="/app/reports">← {t("reports.title")}</TextLink>
        {report.investigation_id ? <TextLink href={`/app/questions/${report.investigation_id}`}>{t("reports.backToQuestion")}</TextLink> : null}
      </div>
      <ReportActions
        reportId={report.id}
        title={report.title}
        snapshot={snapshot}
        deletedSources={deletedSources}
        shareUrl={report.share_enabled && report.share_token ? `${origin}/r/${report.share_token}` : null}
        isDemo={isDemo}
      />
      <ReportView snapshot={snapshot} title={report.title} deletedSources={deletedSources} />
    </main>
  );
}
