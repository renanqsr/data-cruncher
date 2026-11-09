import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { getServerSupabase } from "@/data/supabase/server";
import { formatBytes } from "@/features/data/format";
import { SamplesButton } from "@/features/data/samples-button";
import { UploadFlow } from "@/features/upload/upload-flow";
import { Headline, Kicker, Notice } from "@/ui/primitives";

type Usage = { used_bytes: number; quota_bytes: number; csv_bytes: number; xlsx_bytes: number };

export default async function DataPage() {
  const t = await getTranslations();
  const format = await getFormatter();
  const locale = await getLocale();
  const supabase = await getServerSupabase();
  const [list, usageRes] = await Promise.all([
    supabase
      .from("datasets")
      .select("id, name, source, updated_at, dataset_versions(id, version_number, status, row_count, column_count, ready_at)")
      .is("deleted_at", null)
      .order("updated_at", { ascending: false }),
    supabase.rpc("get_usage"),
  ]);
  const usage = usageRes.data as Usage | null;
  const datasets = list.data ?? [];

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-10 md:px-6">
      <div className="flex flex-col gap-3">
        <Headline>{t("data.title")}</Headline>
        <p className="max-w-[62ch] text-muted">{t("data.intro")}</p>
        {usage ? (
          <Kicker>{t("data.usage", { used: formatBytes(usage.used_bytes, locale), quota: formatBytes(usage.quota_bytes, locale) })}</Kicker>
        ) : null}
      </div>

      {list.error || usageRes.error ? <Notice tone="danger">{t("errors.load_failed")}</Notice> : null}

      <section aria-labelledby="files-title" className="flex flex-col gap-4">
        <h2 id="files-title" className="sr-only">
          {t("data.files")}
        </h2>
        {datasets.length === 0 ? (
          <div className="flex flex-col items-start gap-4 border-t-[3px] border-double border-rule pt-6">
            <p className="text-muted">{t("data.empty")}</p>
            <SamplesButton variant="secondary" />
          </div>
        ) : (
          <ul className="border-t-[3px] border-double border-rule">
            {datasets.map((d) => {
              const versions = [...(d.dataset_versions ?? [])].sort((a, b) => b.version_number - a.version_number);
              const ready = versions.find((v) => v.status === "ready");
              const latest = versions[0];
              return (
                <li key={d.id} className="border-b border-rule py-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                    <Link href={`/app/data/${d.id}`} className="font-display text-xl font-semibold underline-offset-4 hover:underline">
                      {d.name}
                    </Link>
                    <span className="font-mono text-xs text-muted">
                      {ready ? t("data.version", { n: ready.version_number }) : null}
                      {d.source === "sample" ? ` · ${t("data.sample")}` : null}
                    </span>
                  </div>
                  <p className="text-[15px] text-muted">
                    {ready?.row_count != null && ready.column_count != null
                      ? `${t("data.rows", { count: ready.row_count })} · ${t("data.columns", { count: ready.column_count })} · `
                      : null}
                    {t("data.updated", { date: format.dateTime(new Date(d.updated_at), { dateStyle: "medium" }) })}
                    {latest && latest.status !== "ready" ? ` · ${t(`data.status_${latest.status}` as "data.status_failed")}` : null}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="upload-title" className="flex flex-col gap-4">
        <h2 id="upload-title" className="font-display text-2xl font-semibold">
          {t("app.uploadFile")}
        </h2>
        <UploadFlow limits={usage ? { csv: usage.csv_bytes, xlsx: usage.xlsx_bytes } : undefined} />
      </section>
    </main>
  );
}
