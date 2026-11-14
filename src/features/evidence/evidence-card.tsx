"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { formatCompact, formatKey, formatSigned, formatValue, resultContext, type Locale, type ValueKind } from "@/core/format/display";
import type { DatasetSchema } from "@/core/spec/dataset-schema";
import type { AnalysisResult } from "@/engine/run-analysis";
import type { SavedAnalysis } from "@/features/questions/run-service";
import { useSpecText } from "@/features/questions/spec-text";
import { Button } from "@/ui/primitives";
import { BarChart, TimeChart, type ChartDatum } from "./charts";

const CHART_ROWS = 15;
const num = (v: string | null) => (v === null ? 0 : Number(v));

function Th({ children, right }: { children: ReactNode; right?: boolean }) {
  return <th scope="col" className={`py-2 pr-4 font-semibold ${right ? "text-right" : ""}`}>{children}</th>;
}

/** Visualização de um resultado (sem cabeçalho nem rodapé). Reutilizada no relatório. */
export function ResultView({ result, analysis, schema, printable = false }: { result: AnalysisResult; analysis: Pick<SavedAnalysis, "spec">; schema: DatasetSchema; printable?: boolean }) {
  const t = useTranslations("evidence");
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const [asTable, setAsTable] = useState(false);
  const { kind, groupColumn, bucket } = resultContext(analysis.spec, schema);
  const fv = (v: string | null, k: ValueKind = kind) => formatValue(v, k, locale);
  const key = (k: string | null) => formatKey(k, groupColumn, bucket, locale);
  const showChart = printable || !asTable;
  const showTable = printable || asTable;
  const toggle = printable ? null : (
    <Button variant="quiet" className="text-sm" onClick={() => setAsTable((v) => !v)}>
      {asTable ? t("showChart") : t("showTable")}
    </Button>
  );

  switch (result.kind) {
    case "scalar":
      return (
        <div className="flex flex-col gap-1">
          <p className="text-5xl font-semibold leading-none tracking-tight md:text-6xl">{fv(result.value)}</p>
          <p className="text-[15px] text-muted">{t("rowsUsed", { used: format.number(result.used), rows: format.number(result.rows) })}</p>
        </div>
      );

    case "table": {
      if (result.rows.length === 0) return <p className="text-muted">{t("noData")}</p>;
      const temporal = Boolean(bucket);
      const shown = temporal ? result.rows : result.rows.slice(0, CHART_ROWS);
      const data: ChartDatum[] = shown.map((r) => ({
        label: key(r.key),
        value: num(r.value),
        display: fv(r.value),
        details: [
          ...(r.share !== null ? [t("shareOf", { share: fv(r.share, "percent") })] : []),
          t("rowsCount", { count: r.rows }),
        ],
      }));
      return (
        <div className="flex flex-col gap-3">
          {showChart ? (
            temporal ? (
              <TimeChart data={data} label={t("chartLabel")} tick={(v) => formatCompact(v, kind, locale)} />
            ) : (
              <BarChart data={data} label={t("chartLabel")} />
            )
          ) : null}
          {showTable ? (
            <div className={printable ? "" : "max-h-[420px] overflow-auto"}>
              <table className="w-full text-left text-[15px]">
                <thead className="sticky top-0 bg-bg text-sm text-muted">
                  <tr>
                    <Th>{groupColumn?.name ?? t("colGroup")}</Th>
                    <Th right>{t("colValue")}</Th>
                    {result.rows.some((r) => r.share !== null) ? <Th right>{t("colShare")}</Th> : null}
                    <Th right>{t("colRows")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((r, i) => (
                    <tr key={i} className="border-t border-rule">
                      <td className="py-1.5 pr-4">{key(r.key)}</td>
                      <td className="py-1.5 pr-4 text-right tabular-nums">{fv(r.value)}</td>
                      {r.share !== null ? <td className="py-1.5 pr-4 text-right tabular-nums">{fv(r.share, "percent")}</td> : null}
                      <td className="py-1.5 pr-4 text-right tabular-nums">{format.number(r.rows)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <div className="flex flex-wrap items-baseline justify-between gap-3 text-sm text-muted">
            <span>
              {result.truncated || (!temporal && !showTable && result.rows.length > CHART_ROWS) ? t("truncated", { shown: showTable ? result.rows.length : shown.length, total: result.totalGroups }) : t("groups", { count: result.totalGroups })}
            </span>
            {toggle}
          </div>
        </div>
      );
    }

    case "compare":
      return (
        <div className="grid gap-6 sm:grid-cols-3">
          <div>
            <p className="text-sm text-muted">{t("base")}</p>
            <p className="text-3xl font-semibold">{fv(result.base)}</p>
            <p className="text-sm text-muted">{t("rowsCount", { count: result.baseRows })}</p>
          </div>
          <div>
            <p className="text-sm text-muted">{t("current")}</p>
            <p className="text-3xl font-semibold">{fv(result.current)}</p>
            <p className="text-sm text-muted">{t("rowsCount", { count: result.currentRows })}</p>
          </div>
          <div>
            <p className="text-sm text-muted">{t("change")}</p>
            <p className="text-3xl font-semibold">{result.pct !== null ? formatSigned(result.pct, "percent", locale) : "—"}</p>
            <p className="text-sm text-muted">{formatSigned(result.abs, kind, locale)}</p>
          </div>
        </div>
      );

    case "compare_table": {
      const rows = result.rows;
      if (rows.length === 0) return <p className="text-muted">{t("noData")}</p>;
      const ranked = [...rows].sort((a, b) => Math.abs(num(b.abs)) - Math.abs(num(a.abs))).slice(0, CHART_ROWS);
      const data: ChartDatum[] = ranked.map((r) => ({
        label: key(r.key),
        value: num(r.abs),
        display: formatSigned(r.abs, kind, locale),
        details: [`${t("base")}: ${fv(r.base)}`, `${t("current")}: ${fv(r.current)}`, ...(r.pct !== null ? [formatSigned(r.pct, "percent", locale)] : []), ...(r.presence !== "both" ? [t(`presence_${r.presence}`)] : [])],
      }));
      return (
        <div className="flex flex-col gap-3">
          {showChart ? <BarChart data={data} label={t("chartLabel")} diverging /> : null}
          {showTable ? (
            <div className={printable ? "overflow-x-auto" : "max-h-[420px] overflow-auto"}>
              <table className="w-full min-w-[520px] text-left text-[15px]">
                <thead className="sticky top-0 bg-bg text-sm text-muted">
                  <tr>
                    <Th>{groupColumn?.name ?? t("colGroup")}</Th>
                    <Th right>{t("base")}</Th>
                    <Th right>{t("current")}</Th>
                    <Th right>{t("colAbs")}</Th>
                    <Th right>{t("colPct")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i} className="border-t border-rule">
                      <td className="py-1.5 pr-4">
                        {key(r.key)}
                        {r.presence !== "both" ? <span className="ml-2 text-xs text-muted">({t(`presence_${r.presence}`)})</span> : null}
                      </td>
                      <td className="py-1.5 pr-4 text-right tabular-nums">{fv(r.base)}</td>
                      <td className="py-1.5 pr-4 text-right tabular-nums">{fv(r.current)}</td>
                      <td className="py-1.5 pr-4 text-right tabular-nums">{formatSigned(r.abs, kind, locale)}</td>
                      <td className="py-1.5 pr-4 text-right tabular-nums">{formatSigned(r.pct, "percent", locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <div className="flex flex-wrap items-baseline justify-between gap-3 text-sm text-muted">
            <span>{t("rankedByChange")}</span>
            {toggle}
          </div>
        </div>
      );
    }

    case "decomposition": {
      const total = result.total;
      const pct = total.base && Number(total.base) !== 0 ? String(num(total.abs) / Math.abs(num(total.base))) : null;
      return (
        <div className="flex flex-col gap-6">
          <div className="grid gap-6 sm:grid-cols-3">
            <div>
              <p className="text-sm text-muted">{t("base")}</p>
              <p className="text-3xl font-semibold">{fv(total.base)}</p>
            </div>
            <div>
              <p className="text-sm text-muted">{t("current")}</p>
              <p className="text-3xl font-semibold">{fv(total.current)}</p>
            </div>
            <div>
              <p className="text-sm text-muted">{t("change")}</p>
              <p className="text-3xl font-semibold">{pct !== null ? formatSigned(pct, "percent", locale) : "—"}</p>
              <p className="text-sm text-muted">{formatSigned(total.abs, kind, locale)}</p>
            </div>
          </div>
          {result.method === "mix_rate" ? <p className="max-w-[62ch] text-[15px] text-muted">{t("mixRateNote")}</p> : null}
          {result.dims.map((dim) => {
            const column = schema.columns.find((c) => c.name === dim.col);
            const items = dim.items.slice(0, 8);
            const top = dim.items[0];
            return (
              <section key={dim.col} className="flex flex-col gap-2">
                <h4 className="font-semibold">{t("byDimension", { col: dim.col })}</h4>
                {top && top.share !== null ? (
                  <p className="text-[15px] text-muted">{t("concentration", { key: formatKey(top.key, column, undefined, locale), share: fv(top.share, "percent") })}</p>
                ) : null}
                <BarChart
                  diverging
                  label={t("byDimension", { col: dim.col })}
                  data={items.map((it) => ({
                    label: formatKey(it.key, column, undefined, locale),
                    value: num(it.abs),
                    display: formatSigned(it.abs, kind, locale),
                    details: [`${t("base")}: ${fv(it.base)}`, `${t("current")}: ${fv(it.current)}`, ...(it.share !== null ? [t("shareOfChange", { share: fv(it.share, "percent") })] : []), ...(it.rate != null ? [t("rateEffect", { value: formatSigned(it.rate, kind, locale) }), t("mixEffect", { value: formatSigned(it.mix ?? null, kind, locale) })] : [])],
                  }))}
                />
              </section>
            );
          })}
        </div>
      );
    }

    case "failure":
      return <p className="text-[15px]">{t(`failure_${result.code}`, { detail: result.detail ?? "" })}</p>;
  }
}

/** Cartão de evidência: o que foi calculado, o resultado e de onde ele veio. */
export function EvidenceCard({
  analysis,
  number,
  schema,
  versionNumbers,
  onAdjust,
  onHide,
  onRecheck,
}: {
  analysis: SavedAnalysis;
  number: number;
  schema: DatasetSchema;
  versionNumbers: { current: number; base?: number };
  onAdjust?: () => void;
  onHide?: () => void;
  onRecheck?: () => Promise<"same" | "different">;
}) {
  const t = useTranslations("evidence");
  const format = useFormatter();
  const { chips } = useSpecText(schema, versionNumbers);
  const [check, setCheck] = useState<"idle" | "running" | "same" | "different" | "error">("idle");
  const result: AnalysisResult = analysis.result ?? { kind: "failure", code: (analysis.failureCode as "engine_error") ?? "engine_error" };
  const prov = analysis.provenance;

  return (
    <article className="flex flex-col gap-5 border-t-[3px] border-double border-rule pt-5" aria-labelledby={`ev-${analysis.id}`}>
      <header className="flex flex-col gap-2">
        <p className="font-mono text-xs text-muted" id={`ev-${analysis.id}`}>
          {t("title", { n: number })}
        </p>
        <ul className="flex flex-wrap gap-1.5" aria-label={t("understood")}>
          {chips(analysis.spec).map((chip, i) => (
            <li key={i} className="rounded-sm border border-rule bg-surface px-2 py-0.5 text-[15px]">
              {chip.text}
            </li>
          ))}
        </ul>
      </header>

      <ResultView result={result} analysis={analysis} schema={schema} />

      {prov ? (
        <footer className="flex flex-col gap-2 border-l-2 border-evidence pl-4 text-sm text-muted">
          <p>
            <span className="font-semibold text-ink">{t("provenance")}</span>{" "}
            {prov.versions
              .map((v) => t("provFile", { file: v.filename, n: v.number, rows: format.number(v.rowCount) }))
              .join(" · ")}
            . {t("provComputed", { date: format.dateTime(new Date(prov.computedAt), { dateStyle: "short", timeStyle: "short" }), ms: prov.ms })}
          </p>
          <details>
            <summary className="cursor-pointer underline-offset-4 hover:underline">{t("provSql")}</summary>
            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-sm bg-surface p-3 font-mono text-xs text-ink">
              {prov.sql}
              {prov.params.length ? `\n\n-- ${t("params")}: ${JSON.stringify(prov.params)}` : ""}
              {`\n-- ${prov.engine}`}
            </pre>
          </details>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            {onRecheck && analysis.status === "done" ? (
              <Button
                variant="quiet"
                className="text-sm"
                disabled={check === "running"}
                onClick={async () => {
                  setCheck("running");
                  try {
                    setCheck(await onRecheck());
                  } catch (error) {
                    console.error("recheck", error);
                    setCheck("error");
                  }
                }}
              >
                {check === "running" ? t("rechecking") : t("recheck")}
              </Button>
            ) : null}
            {onAdjust ? (
              <Button variant="quiet" className="text-sm" onClick={onAdjust}>
                {t("adjust")}
              </Button>
            ) : null}
            {onHide ? (
              <Button variant="quiet" className="text-sm" onClick={onHide}>
                {t("hide")}
              </Button>
            ) : null}
          </div>
          {check === "same" ? <p role="status" className="text-ok">{t("recheckOk")}</p> : null}
          {check === "different" ? <p role="alert" className="text-danger">{t("recheckDiff")}</p> : null}
          {check === "error" ? <p role="alert" className="text-danger">{t("recheckError")}</p> : null}
        </footer>
      ) : null}
    </article>
  );
}
