"use client";

import { useFormatter, useTranslations } from "next-intl";
import { orderedEvidence, schemaForAnalysis, type SnapshotV1 } from "@/core/report/snapshot";
import { ResultView } from "@/features/evidence/evidence-card";
import { useSpecText } from "@/features/questions/spec-text";
import type { DatasetSchema } from "@/core/spec/dataset-schema";

function EvidenceChips({ schema, analysis, versionNumbers }: { schema: DatasetSchema; analysis: SnapshotV1["analyses"][number]; versionNumbers: { current: number; base?: number } }) {
  const { chips } = useSpecText(schema, versionNumbers);
  return (
    <ul className="flex flex-wrap gap-1.5">
      {chips(analysis.spec).map((chip, i) => (
        <li key={i} className="rounded-sm border border-rule px-2 py-0.5 text-[15px]">
          {chip.text}
        </li>
      ))}
    </ul>
  );
}

/**
 * O relatório como dados congelados no momento da publicação. Os números vêm do snapshot;
 * nada é recalculado ao exibir. `printable` = versão para HTML exportado (gráfico + tabela).
 */
export function ReportView({ snapshot, title, deletedSources, printable = false }: { snapshot: SnapshotV1; title: string; deletedSources: string[]; printable?: boolean }) {
  const t = useTranslations("report");
  const format = useFormatter();
  const evidence = orderedEvidence(snapshot);
  const numberOf = new Map(evidence.map((e) => [e.id, e.number]));
  const versionNumber = (id: string) => snapshot.sources.find((s) => s.versionId === id)?.versionNumber;
  const deleted = snapshot.sources.filter((s) => deletedSources.includes(s.versionId));

  return (
    <article className="flex flex-col gap-10">
      <header className="flex flex-col gap-3">
        <p className="font-mono text-xs text-muted">
          {t("kicker", { date: format.dateTime(new Date(snapshot.publishedAt), { dateStyle: "long" }) })}
        </p>
        <h1 className="font-display text-4xl font-semibold leading-[1.08] tracking-tight md:text-5xl">{title}</h1>
        {title !== snapshot.question ? <p className="text-lg text-muted">{snapshot.question}</p> : null}
      </header>

      {deleted.length ? (
        <div role="status" className="border-l-2 border-warn bg-warn-soft px-4 py-3 text-[15px]">
          {t("sourceDeleted", { files: deleted.map((s) => `${s.originalFilename} (${t("versionN", { n: s.versionNumber })})`).join(", ") })}
        </div>
      ) : null}

      <section aria-labelledby="report-conclusions" className="flex flex-col gap-4">
        <h2 id="report-conclusions" className="font-display text-2xl font-semibold">
          {t("conclusions")}
        </h2>
        <ol className="flex flex-col gap-4">
          {[...snapshot.conclusions]
            .sort((a, b) => a.position - b.position)
            .map((c) => (
              <li key={c.position} className="max-w-[68ch] text-[18px] leading-relaxed">
                {c.body}{" "}
                {c.analysisIds.map((id) =>
                  numberOf.has(id) ? (
                    <a key={id} href={`#evidencia-${numberOf.get(id)}`} className="align-super font-mono text-xs text-evidence no-underline hover:underline" aria-label={t("seeEvidence", { n: numberOf.get(id)! })}>
                      [{numberOf.get(id)}]
                    </a>
                  ) : null,
                )}
              </li>
            ))}
        </ol>
      </section>

      <section aria-labelledby="report-evidence" className="flex flex-col gap-10">
        <h2 id="report-evidence" className="font-display text-2xl font-semibold">
          {t("evidence")}
        </h2>
        {evidence.map((a) => {
          const schema = schemaForAnalysis(snapshot, a);
          const versions = { current: versionNumber(a.versionIds[0]!) ?? 0, base: a.versionIds[1] ? versionNumber(a.versionIds[1]) : undefined };
          return (
            <article key={a.id} id={`evidencia-${a.number}`} className="flex scroll-mt-6 flex-col gap-4 border-t-[3px] border-double border-rule pt-5">
              <p className="font-mono text-xs text-muted">{t("evidenceN", { n: a.number })}</p>
              <EvidenceChips schema={schema} analysis={a} versionNumbers={versions} />
              <ResultView result={a.result} analysis={a} schema={schema} printable={printable} />
              <footer className="flex flex-col gap-2 border-l-2 border-evidence pl-4 text-sm text-muted">
                <p>
                  <span className="font-semibold text-ink">{t("provenance")}</span>{" "}
                  {a.provenance.versions.map((v) => t("provFile", { file: v.filename, n: v.number, rows: format.number(v.rowCount) })).join(" · ")}.{" "}
                  {t("provComputed", { date: format.dateTime(new Date(a.provenance.computedAt), { dateStyle: "short", timeStyle: "short" }), engine: a.provenance.engine })}
                </p>
                <details open={printable}>
                  <summary className="cursor-pointer underline-offset-4 hover:underline">{t("provSql")}</summary>
                  <pre className="mt-2 overflow-auto whitespace-pre-wrap rounded-sm bg-surface p-3 font-mono text-xs text-ink">
                    {a.provenance.sql}
                    {a.provenance.params.length ? `\n\n-- ${JSON.stringify(a.provenance.params)}` : ""}
                  </pre>
                </details>
                <p className="font-mono text-[11px] break-all">{t("fingerprint", { hash: a.resultHash.slice(0, 16) })}</p>
              </footer>
            </article>
          );
        })}
      </section>

      <footer className="flex flex-col gap-2 border-t border-rule pt-5 text-sm text-muted">
        <p>{t("trust")}</p>
        <ul className="list-disc pl-5">
          {snapshot.sources.map((s) => (
            <li key={s.versionId}>
              {t("source", { name: s.datasetName, file: s.originalFilename, n: s.versionNumber, rows: format.number(s.rowCount), cols: s.columnCount })}{" "}
              <span className="font-mono text-[11px] break-all">sha256 {s.originalSha256.slice(0, 16)}…</span>
            </li>
          ))}
        </ul>
      </footer>
    </article>
  );
}
