import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { DatasetSchema } from "@/core/spec/dataset-schema";
import { getServerSupabase } from "@/data/supabase/server";
import { DeleteDatasetButton, DeleteVersionButton, DownloadOriginal, TermsEditor } from "@/features/data/dataset-actions";
import { formatBytes } from "@/features/data/format";
import { UploadFlow } from "@/features/upload/upload-flow";
import { ButtonLink, Headline, Kicker, Notice, TextLink } from "@/ui/primitives";

type Quality = { issues: Array<{ code: string; column?: string; count?: number; examples?: string[] }> };

export default async function DatasetPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ versao?: string }> }) {
  const { id } = await params;
  const { versao } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await getTranslations();
  const format = await getFormatter();
  const locale = await getLocale();
  const supabase = await getServerSupabase();

  const [datasetRes, termsRes, usageRes] = await Promise.all([
    supabase
      .from("datasets")
      .select(
        "id, name, source, created_at, dataset_versions(id, version_number, status, original_filename, original_format, original_size, original_path, row_count, column_count, created_at, ready_at, failure_reason)",
      )
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle(),
    supabase.from("dataset_terms").select("id, term, kind, target").eq("dataset_id", id).order("term"),
    supabase.rpc("get_usage"),
  ]);
  if (datasetRes.error) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10 md:px-6">
        <Notice tone="danger">{t("errors.load_failed")}</Notice>
      </main>
    );
  }
  const dataset = datasetRes.data;
  if (!dataset) notFound();

  const versions = [...dataset.dataset_versions].sort((a, b) => b.version_number - a.version_number);
  const wanted = versao ? versions.find((v) => v.version_number === Number(versao)) : undefined;
  const current = wanted ?? versions.find((v) => v.status === "ready") ?? versions[0];

  const detail =
    current?.status === "ready"
      ? await supabase.from("dataset_versions").select("schema, quality").eq("id", current.id).single()
      : null;
  const schema = detail?.data?.schema as DatasetSchema | undefined;
  const quality = detail?.data?.quality as Quality | undefined;
  const usage = usageRes.data as { csv_bytes: number; xlsx_bytes: number } | null;
  const lastReady = versions.find((v) => v.status === "ready");
  const th = "py-2 pr-4 font-semibold";

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-10 md:px-6">
      <div className="flex flex-col gap-3">
        <TextLink href="/app/data" className="text-[15px] text-muted">
          ← {t("data.title")}
        </TextLink>
        <Headline>{dataset.name}</Headline>
        {current ? (
          <Kicker>
            {t("data.version", { n: current.version_number })} · {current.original_filename} · {formatBytes(current.original_size, locale)}
            {dataset.source === "sample" ? ` · ${t("data.sample")}` : ""}
          </Kicker>
        ) : null}
        <div className="flex flex-wrap items-center gap-6 pt-2">
          {lastReady ? <ButtonLink href={`/app?dataset=${dataset.id}`}>{t("data.ask")}</ButtonLink> : null}
          {current?.status === "ready" && current.original_path ? (
            <DownloadOriginal path={current.original_path} filename={current.original_filename} />
          ) : null}
        </div>
      </div>

      {current && current.status !== "ready" ? (
        <Notice tone={current.status === "uploading" ? "warn" : "danger"}>
          {t(`data.status_${current.status}` as "data.status_failed")}
          {current.status === "failed" ? ` — ${t("data.failedHint")}` : null}
        </Notice>
      ) : null}

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-10">
          {schema ? (
            <section aria-labelledby="schema-title" className="flex flex-col gap-3">
              <h2 id="schema-title" className="font-display text-2xl font-semibold">
                {t("data.schema")}
              </h2>
              <p className="text-[15px] text-muted">
                {t("data.rows", { count: schema.rowCount })} · {t("data.columns", { count: schema.columns.length })}
              </p>
              <div className="overflow-x-auto border-t-[3px] border-double border-rule">
                <table className="w-full min-w-[560px] text-left text-[15px]">
                  <thead className="text-sm text-muted">
                    <tr>
                      <th scope="col" className={th}>{t("upload.colName")}</th>
                      <th scope="col" className={th}>{t("upload.colType")}</th>
                      <th scope="col" className={th}>{t("upload.colFormat")}</th>
                      <th scope="col" className={`${th} text-right`}>{t("data.distinct")}</th>
                      <th scope="col" className="py-2 text-right font-semibold">{t("data.empties")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {schema.columns.map((c) => (
                      <tr key={c.name} className="border-t border-rule">
                        <td className="py-2 pr-4 font-mono text-sm">{c.name}</td>
                        <td className="py-2 pr-4">{t(`types.${c.type}`)}</td>
                        <td className="py-2 pr-4 font-mono text-sm">{c.sourceFormat ?? "—"}</td>
                        <td className="py-2 pr-4 text-right tabular-nums">{format.number(c.distinctCount)}</td>
                        <td className="py-2 text-right tabular-nums">{format.number(c.nullCount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {quality ? (
            <section aria-labelledby="quality-title" className="flex flex-col gap-2">
              <h2 id="quality-title" className="font-display text-2xl font-semibold">
                {t("data.quality")}
              </h2>
              {quality.issues.length ? (
                <ul className="list-disc pl-5 text-[15px]">
                  {quality.issues.map((issue, i) => (
                    <li key={i}>
                      {t(`qualityIssue.${issue.code}` as "qualityIssue.empty_column", {
                        column: issue.column ?? "",
                        count: issue.count ?? 0,
                        examples: issue.examples?.join("; ") ?? "",
                      })}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted">{t("data.noIssues")}</p>
              )}
            </section>
          ) : null}

          {schema ? (
            <section aria-labelledby="terms-title" className="flex flex-col gap-3">
              <h2 id="terms-title" className="font-display text-2xl font-semibold">
                {t("data.terms")}
              </h2>
              <TermsEditor
                datasetId={dataset.id}
                columns={schema.columns.map((c) => c.name)}
                terms={(termsRes.data ?? []).map((term) => ({ id: term.id, term: term.term, column: (term.target as { col?: string }).col ?? null }))}
              />
            </section>
          ) : null}

          <section aria-labelledby="new-version-title" className="flex flex-col gap-3">
            <h2 id="new-version-title" className="font-display text-2xl font-semibold">
              {t("data.newVersion")}
            </h2>
            <UploadFlow datasetId={dataset.id} defaultName={dataset.name} limits={usage ? { csv: usage.csv_bytes, xlsx: usage.xlsx_bytes } : undefined} />
          </section>
        </div>

        <aside aria-labelledby="versions-title" className="flex flex-col gap-4 lg:border-l lg:border-rule lg:pl-6">
          <h2 id="versions-title" className="font-display text-xl font-semibold">
            {t("data.versions")}
          </h2>
          <ol className="flex flex-col">
            {versions.map((v) => (
              <li key={v.id} className="border-b border-rule py-2 text-[15px]">
                <TextLink
                  href={`/app/data/${dataset.id}?versao=${v.version_number}`}
                  aria-current={v.id === current?.id ? "true" : undefined}
                  className={v.id === current?.id ? "font-semibold" : ""}
                >
                  {t("data.version", { n: v.version_number })}
                </TextLink>
                <span className="block text-sm text-muted">
                  {t(`data.status_${v.status}` as "data.status_ready")} ·{" "}
                  {format.dateTime(new Date(v.ready_at ?? v.created_at), { dateStyle: "short", timeStyle: "short" })}
                </span>
              </li>
            ))}
          </ol>
          {current?.status === "ready" ? <DeleteVersionButton versionId={current.id} datasetId={dataset.id} /> : null}
          <DeleteDatasetButton datasetId={dataset.id} />
        </aside>
      </div>
    </main>
  );
}
