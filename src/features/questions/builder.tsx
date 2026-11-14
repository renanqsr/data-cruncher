"use client";

import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { AnalysisSpecV1, MAX_FILTERS, type AnalysisSpec, type Filter } from "@/core/spec/analysis-spec";
import type { ColumnSchema, DatasetSchema } from "@/core/spec/dataset-schema";
import { Button, Notice } from "@/ui/primitives";

type MetricKind = "count" | "sum" | "avg" | "min" | "max" | "distinct" | "avg_days_between" | "ratio";
type Op = Filter["op"];

interface DraftFilter {
  col: string;
  op: Op;
  value: string;
  value2: string;
}

interface Draft {
  metric: MetricKind;
  col: string;
  start: string;
  end: string;
  ratio: DraftFilter;
  filters: DraftFilter[];
  group: string;
  bucket: "" | "month" | "quarter" | "year";
  limit: string;
  dir: "desc" | "asc";
  compare: "" | "periods" | "versions";
  cmpCol: string;
  baseFrom: string;
  baseTo: string;
  curFrom: string;
  curTo: string;
  explain: boolean;
}

const NUMERIC = new Set(["integer", "decimal"]);
const TEMPORAL = new Set(["date", "datetime"]);
const isNum = (c?: ColumnSchema) => Boolean(c && NUMERIC.has(c.type));
const isDate = (c?: ColumnSchema) => Boolean(c && TEMPORAL.has(c.type));

/** Datas do spec têm fim exclusivo; na tela o fim é inclusivo (o último dia aparece). */
const dayBefore = (iso: string) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) - 1)).toISOString().slice(0, 10);
const dayAfter = (iso: string) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + 1)).toISOString().slice(0, 10);

function opsFor(c?: ColumnSchema): Op[] {
  if (!c) return ["eq"];
  if (isNum(c)) return ["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_null", "not_null"];
  if (isDate(c)) return ["date_range", "is_null", "not_null"];
  if (c.type === "boolean") return ["eq", "is_null", "not_null"];
  return ["eq", "neq", "in", "not_in", "is_null", "not_null"];
}

function filterToDraft(f: Filter): DraftFilter {
  switch (f.op) {
    case "eq":
    case "neq":
    case "gt":
    case "gte":
    case "lt":
    case "lte":
      return { col: f.col, op: f.op, value: String(f.value), value2: "" };
    case "in":
    case "not_in":
      return { col: f.col, op: f.op, value: f.values.join("; "), value2: "" };
    case "between":
      return { col: f.col, op: f.op, value: String(f.min), value2: String(f.max) };
    case "date_range":
      return { col: f.col, op: f.op, value: f.range.from ?? "", value2: f.range.to ? dayBefore(f.range.to) : "" };
    default:
      return { col: f.col, op: f.op, value: "", value2: "" };
  }
}

function toDraft(spec: AnalysisSpec | undefined, schema: DatasetSchema): Draft {
  const firstNum = schema.columns.find(isNum)?.name ?? "";
  const firstDate = schema.columns.find(isDate)?.name ?? "";
  const m = spec?.metric;
  const draft: Draft = {
    metric: "count",
    col: firstNum || schema.columns[0]!.name,
    start: firstDate,
    end: schema.columns.filter(isDate)[1]?.name ?? firstDate,
    ratio: { col: schema.columns.find((c) => c.type === "text" || c.type === "boolean")?.name ?? schema.columns[0]!.name, op: "eq", value: "", value2: "" },
    filters: (spec?.filters ?? []).map(filterToDraft),
    group: spec?.groupBy?.col ?? "",
    bucket: spec?.groupBy?.bucket ?? "",
    limit: spec?.limit ? String(spec.limit) : "",
    dir: spec?.sort?.dir ?? "desc",
    compare: spec?.compare?.kind ?? "",
    cmpCol: spec?.compare?.kind === "periods" ? spec.compare.col : firstDate,
    baseFrom: spec?.compare?.kind === "periods" ? (spec.compare.base.from ?? "") : "",
    baseTo: spec?.compare?.kind === "periods" && spec.compare.base.to ? dayBefore(spec.compare.base.to) : "",
    curFrom: spec?.compare?.kind === "periods" ? (spec.compare.current.from ?? "") : "",
    curTo: spec?.compare?.kind === "periods" && spec.compare.current.to ? dayBefore(spec.compare.current.to) : "",
    explain: Boolean(spec?.explain),
  };
  if (m) {
    if (m.kind === "avg_days_between") Object.assign(draft, { metric: m.kind, start: m.start, end: m.end });
    else if (m.kind === "ratio") {
      draft.metric = "ratio";
      if (m.numerator[0]) draft.ratio = filterToDraft(m.numerator[0]);
    } else if (m.kind === "date_min" || m.kind === "date_max") draft.metric = "count";
    else if (m.kind !== "count") Object.assign(draft, { metric: m.kind, col: m.col });
  }
  return draft;
}

function parseNumber(text: string): number {
  const s = text.trim().replace(/\s/g, "");
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^-?\d+,\d+$/.test(s)) return Number(s.replace(/\./g, "").replace(",", "."));
  return Number(s.replace(/,/g, ""));
}

function draftFilter(d: DraftFilter, schema: DatasetSchema): Filter {
  const c = schema.columns.find((x) => x.name === d.col);
  const scalar = (v: string) => (c?.type === "boolean" ? v === "true" : isNum(c) ? parseNumber(v) : v);
  switch (d.op) {
    case "eq":
    case "neq":
      return { col: d.col, op: d.op, value: scalar(d.value) };
    case "gt":
    case "gte":
    case "lt":
    case "lte":
      return { col: d.col, op: d.op, value: parseNumber(d.value) };
    case "in":
    case "not_in":
      return { col: d.col, op: d.op, values: d.value.split(";").map((v) => v.trim()).filter(Boolean).map(scalar) };
    case "between":
      return { col: d.col, op: d.op, min: parseNumber(d.value), max: parseNumber(d.value2) };
    case "date_range":
      return { col: d.col, op: d.op, range: { from: d.value || undefined, to: d.value2 ? dayAfter(d.value2) : undefined } };
    default:
      return { col: d.col, op: d.op };
  }
}

function fromDraft(d: Draft, schema: DatasetSchema) {
  const metric =
    d.metric === "count"
      ? { kind: "count" as const }
      : d.metric === "avg_days_between"
        ? { kind: "avg_days_between" as const, start: d.start, end: d.end }
        : d.metric === "ratio"
          ? { kind: "ratio" as const, of: "rows" as const, numerator: [draftFilter(d.ratio, schema)] }
          : { kind: d.metric, col: d.col };
  const groupCol = schema.columns.find((c) => c.name === d.group);
  const spec = {
    v: 1 as const,
    metric,
    filters: d.filters.map((f) => draftFilter(f, schema)),
    groupBy: d.group ? { col: d.group, bucket: isDate(groupCol) ? d.bucket || "month" : undefined } : undefined,
    limit: d.group && d.limit ? Number(d.limit) : undefined,
    sort: d.group && d.limit ? { by: "value" as const, dir: d.dir } : undefined,
    compare:
      d.compare === "periods"
        ? { kind: "periods" as const, col: d.cmpCol, base: { from: d.baseFrom || undefined, to: d.baseTo ? dayAfter(d.baseTo) : undefined }, current: { from: d.curFrom || undefined, to: d.curTo ? dayAfter(d.curTo) : undefined } }
        : d.compare === "versions"
          ? { kind: "versions" as const, base: "previous" as const }
          : undefined,
    explain: d.compare && d.explain ? { dimensions: [] } : undefined,
  };
  return AnalysisSpecV1.safeParse(spec);
}

const control = "min-h-10 rounded-sm border border-rule bg-surface px-2.5 text-[15px]";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-2 md:grid-cols-[160px_minmax(0,1fr)] md:items-center">
      <span className="font-semibold">{label}</span>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

function ColumnSelect({ value, onChange, columns, label }: { value: string; onChange: (v: string) => void; columns: ColumnSchema[]; label: string }) {
  return (
    <select aria-label={label} className={control} value={value} onChange={(e) => onChange(e.target.value)}>
      {columns.map((c) => (
        <option key={c.name} value={c.name}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

function FilterEditor({ f, schema, onChange, onRemove }: { f: DraftFilter; schema: DatasetSchema; onChange: (f: DraftFilter) => void; onRemove?: () => void }) {
  const t = useTranslations("builder");
  const c = schema.columns.find((x) => x.name === f.col);
  const ops = opsFor(c);
  const listId = `vals-${f.col.replace(/\W/g, "_")}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ColumnSelect
        label={t("column")}
        value={f.col}
        columns={schema.columns}
        onChange={(col) => {
          const next = opsFor(schema.columns.find((x) => x.name === col));
          onChange({ col, op: next[0]!, value: "", value2: "" });
        }}
      />
      <select aria-label={t("operator")} className={control} value={f.op} onChange={(e) => onChange({ ...f, op: e.target.value as Op })}>
        {ops.map((op) => (
          <option key={op} value={op}>
            {t(`op_${op}`)}
          </option>
        ))}
      </select>
      {f.op === "is_null" || f.op === "not_null" ? null : c?.type === "boolean" ? (
        <select aria-label={t("value")} className={control} value={f.value} onChange={(e) => onChange({ ...f, value: e.target.value })}>
          <option value="">—</option>
          <option value="true">{t("yes")}</option>
          <option value="false">{t("no")}</option>
        </select>
      ) : f.op === "date_range" ? (
        <>
          <input type="date" aria-label={t("from")} className={control} value={f.value} onChange={(e) => onChange({ ...f, value: e.target.value })} />
          <span>{t("to")}</span>
          <input type="date" aria-label={t("until")} className={control} value={f.value2} onChange={(e) => onChange({ ...f, value2: e.target.value })} />
        </>
      ) : (
        <>
          <input
            aria-label={t("value")}
            className={`${control} w-44`}
            value={f.value}
            list={c?.topValues ? listId : undefined}
            inputMode={isNum(c) ? "decimal" : undefined}
            placeholder={f.op === "in" || f.op === "not_in" ? t("valuesHint") : undefined}
            onChange={(e) => onChange({ ...f, value: e.target.value })}
          />
          {f.op === "between" ? (
            <>
              <span>{t("and")}</span>
              <input aria-label={t("value")} className={`${control} w-32`} inputMode="decimal" value={f.value2} onChange={(e) => onChange({ ...f, value2: e.target.value })} />
            </>
          ) : null}
          {c?.topValues ? (
            <datalist id={listId}>
              {c.topValues.map((v) => (
                <option key={String(v.value)} value={String(v.value)} />
              ))}
            </datalist>
          ) : null}
        </>
      )}
      {onRemove ? (
        <Button variant="quiet" className="text-sm" onClick={onRemove}>
          {t("remove")}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Construtor guiado: monta (ou ajusta) a análise campo a campo. Abre preenchido com o que o
 * interpretador entendeu, inclusive quando ele não teve confiança suficiente.
 */
export function Builder({
  schema,
  initial,
  hasPreviousVersion,
  busy,
  onRun,
  onCancel,
}: {
  schema: DatasetSchema;
  initial?: AnalysisSpec;
  hasPreviousVersion: boolean;
  busy?: boolean;
  onRun: (spec: AnalysisSpec) => void;
  onCancel?: () => void;
}) {
  const t = useTranslations("builder");
  const [d, setD] = useState<Draft>(() => toDraft(initial, schema));
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Draft>) => setD((prev) => ({ ...prev, ...patch }));
  const numeric = schema.columns.filter(isNum);
  const dates = schema.columns.filter(isDate);
  const groupCol = schema.columns.find((c) => c.name === d.group);
  const metricKinds: MetricKind[] = ["count", "distinct", ...(numeric.length ? (["sum", "avg", "min", "max"] as const) : []), ...(dates.length >= 2 ? (["avg_days_between"] as const) : []), "ratio"];

  function submit() {
    const parsed = fromDraft(d, schema);
    if (!parsed.success) {
      console.warn("builder", parsed.error.issues);
      setError(t("invalid"));
      return;
    }
    setError(null);
    onRun(parsed.data);
  }

  return (
    <section aria-label={t("title")} className="flex flex-col gap-4 rounded-sm border border-rule bg-surface p-4 md:p-5">
      <Row label={t("measure")}>
        <select aria-label={t("measure")} className={control} value={d.metric} onChange={(e) => set({ metric: e.target.value as MetricKind })}>
          {metricKinds.map((k) => (
            <option key={k} value={k}>
              {t(`metric_${k}`)}
            </option>
          ))}
        </select>
        {d.metric === "sum" || d.metric === "avg" || d.metric === "min" || d.metric === "max" ? (
          <ColumnSelect label={t("column")} value={isNum(schema.columns.find((c) => c.name === d.col)) ? d.col : (numeric[0]?.name ?? "")} columns={numeric} onChange={(col) => set({ col })} />
        ) : d.metric === "distinct" ? (
          <ColumnSelect label={t("column")} value={d.col} columns={schema.columns} onChange={(col) => set({ col })} />
        ) : d.metric === "avg_days_between" ? (
          <>
            <ColumnSelect label={t("start")} value={d.start} columns={dates} onChange={(start) => set({ start })} />
            <span>{t("to")}</span>
            <ColumnSelect label={t("end")} value={d.end} columns={dates} onChange={(end) => set({ end })} />
          </>
        ) : d.metric === "ratio" ? (
          <>
            <span>{t("ratioWhere")}</span>
            <FilterEditor f={d.ratio} schema={schema} onChange={(ratio) => set({ ratio })} />
          </>
        ) : null}
      </Row>

      <Row label={t("filters")}>
        <div className="flex w-full flex-col gap-2">
          {d.filters.map((f, i) => (
            <FilterEditor
              key={i}
              f={f}
              schema={schema}
              onChange={(nf) => set({ filters: d.filters.map((x, j) => (j === i ? nf : x)) })}
              onRemove={() => set({ filters: d.filters.filter((_, j) => j !== i) })}
            />
          ))}
          {d.filters.length < MAX_FILTERS ? (
            <Button
              variant="quiet"
              className="self-start text-sm"
              onClick={() => {
                const c = schema.columns[0]!;
                set({ filters: [...d.filters, { col: c.name, op: opsFor(c)[0]!, value: "", value2: "" }] });
              }}
            >
              {t("addFilter")}
            </Button>
          ) : null}
        </div>
      </Row>

      <Row label={t("groupBy")}>
        <select aria-label={t("groupBy")} className={control} value={d.group} onChange={(e) => set({ group: e.target.value })}>
          <option value="">{t("noGroup")}</option>
          {schema.columns.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
        {isDate(groupCol) ? (
          <select aria-label={t("bucket")} className={control} value={d.bucket || "month"} onChange={(e) => set({ bucket: e.target.value as Draft["bucket"] })}>
            <option value="month">{t("bucket_month")}</option>
            <option value="quarter">{t("bucket_quarter")}</option>
            <option value="year">{t("bucket_year")}</option>
          </select>
        ) : null}
        {d.group ? (
          <>
            <select aria-label={t("order")} className={control} value={d.dir} onChange={(e) => set({ dir: e.target.value as "asc" | "desc" })}>
              <option value="desc">{t("topN")}</option>
              <option value="asc">{t("bottomN")}</option>
            </select>
            <input aria-label={t("limit")} type="number" min={1} max={100} placeholder={t("all")} className={`${control} w-24`} value={d.limit} onChange={(e) => set({ limit: e.target.value })} />
          </>
        ) : null}
      </Row>

      <Row label={t("compare")}>
        <select aria-label={t("compare")} className={control} value={d.compare} onChange={(e) => set({ compare: e.target.value as Draft["compare"] })}>
          <option value="">{t("noCompare")}</option>
          {dates.length ? <option value="periods">{t("comparePeriods")}</option> : null}
          {hasPreviousVersion ? <option value="versions">{t("compareVersions")}</option> : null}
        </select>
        {d.compare === "periods" ? (
          <div className="flex w-full flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <ColumnSelect label={t("dateColumn")} value={d.cmpCol} columns={dates} onChange={(cmpCol) => set({ cmpCol })} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-20 text-sm text-muted">{t("before")}</span>
              <input type="date" aria-label={t("baseFrom")} className={control} value={d.baseFrom} onChange={(e) => set({ baseFrom: e.target.value })} />
              <span>{t("to")}</span>
              <input type="date" aria-label={t("baseTo")} className={control} value={d.baseTo} onChange={(e) => set({ baseTo: e.target.value })} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-20 text-sm text-muted">{t("after")}</span>
              <input type="date" aria-label={t("curFrom")} className={control} value={d.curFrom} onChange={(e) => set({ curFrom: e.target.value })} />
              <span>{t("to")}</span>
              <input type="date" aria-label={t("curTo")} className={control} value={d.curTo} onChange={(e) => set({ curTo: e.target.value })} />
            </div>
          </div>
        ) : null}
        {d.compare && (d.metric === "sum" || d.metric === "count" || d.metric === "avg") ? (
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={d.explain} onChange={(e) => set({ explain: e.target.checked })} className="size-4" />
            <span>{t("explain")}</span>
          </label>
        ) : null}
      </Row>

      {error ? <Notice tone="danger">{error}</Notice> : null}
      <div className="flex flex-wrap gap-3">
        <Button onClick={submit} disabled={busy} aria-busy={busy}>
          {t("run")}
        </Button>
        {onCancel ? (
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {t("cancel")}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
