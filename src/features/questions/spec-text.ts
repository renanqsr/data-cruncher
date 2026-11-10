"use client";

import { useLocale, useTranslations } from "next-intl";
import { formatRange, formatValue, type Locale } from "@/core/format/display";
import type { AnalysisSpec, Filter, Metric } from "@/core/spec/analysis-spec";
import type { DatasetSchema } from "@/core/spec/dataset-schema";

export type ChipSlot = "metric" | "filter" | "group" | "limit" | "having" | "share" | "compare" | "explain";
export interface Chip {
  slot: ChipSlot;
  index?: number;
  text: string;
}

type SpecT = (key: string, values?: Record<string, string | number>) => string;

/** Transforma o spec em pedaços legíveis ("Somar valor", "regiao = Sul", "por mês de data"). */
export function useSpecText(schema: DatasetSchema, versionNumbers?: { current: number; base?: number }) {
  const t = useTranslations("spec");
  const locale = useLocale() as Locale;
  return makeSpecText(t as unknown as SpecT, locale, schema, versionNumbers);
}

/** Versão sem hooks (usada também no PDF). `t` traduz chaves do namespace "spec". */
export function makeSpecText(t: SpecT, locale: Locale, schema: DatasetSchema, versionNumbers?: { current: number; base?: number }) {
  const col = (name: string) => schema.columns.find((c) => c.name === name);

  const value = (column: string, v: string | number | boolean) => {
    if (typeof v === "boolean") return v ? t("yes") : t("no");
    if (typeof v === "number") {
      const unit = col(column)?.unit;
      return formatValue(String(v), unit === "BRL" || unit === "USD" || unit === "percent" ? unit : "number", locale);
    }
    return v;
  };

  const filter = (f: Filter): string => {
    switch (f.op) {
      case "eq":
      case "neq":
      case "gt":
      case "gte":
      case "lt":
      case "lte":
        return t(`f_${f.op}`, { col: f.col, value: value(f.col, f.value) });
      case "in":
      case "not_in":
        return t(`f_${f.op}`, { col: f.col, values: f.values.map((v) => value(f.col, v)).join(", ") });
      case "between":
        return t("f_between", { col: f.col, min: value(f.col, f.min), max: value(f.col, f.max) });
      case "date_range":
        return t("f_date_range", { col: f.col, range: formatRange(f.range, locale) });
      case "is_null":
      case "not_null":
        return t(`f_${f.op}`, { col: f.col });
    }
  };

  const metric = (m: Metric): string => {
    switch (m.kind) {
      case "count":
        return t("metric_count");
      case "avg_days_between":
        return t("metric_avg_days_between", { start: m.start, end: m.end });
      case "ratio": {
        const cond = m.numerator.map(filter).join(t("and"));
        const of = m.of === "rows" ? t("ratio_rows", { cond }) : "sum" in m.of ? t("ratio_sum", { col: m.of.sum, cond }) : t("ratio_distinct", { col: m.of.distinct, cond });
        return m.denominator?.length ? t("ratio_among", { ratio: of, base: m.denominator.map(filter).join(t("and")) }) : of;
      }
      default:
        return t(`metric_${m.kind}`, { col: m.col });
    }
  };

  /** Forma de substantivo, para frases ("Total de valor passou de…"). */
  const noun = (spec: AnalysisSpec): string => {
    const m = spec.metric;
    const base =
      m.kind === "count" ? t("noun_count") : m.kind === "sum" || m.kind === "avg" || m.kind === "min" || m.kind === "max" || m.kind === "distinct" ? t(`noun_${m.kind}`, { col: m.col }) : metric(m);
    return spec.filters.length ? `${base} (${spec.filters.map(filter).join(", ")})` : base;
  };

  const chips = (spec: AnalysisSpec): Chip[] => {
    const out: Chip[] = [{ slot: "metric", text: metric(spec.metric) }];
    spec.filters.forEach((f, index) => out.push({ slot: "filter", index, text: filter(f) }));
    if (spec.groupBy) out.push({ slot: "group", text: spec.groupBy.bucket ? t(`group_${spec.groupBy.bucket}`, { col: spec.groupBy.col }) : t("group", { col: spec.groupBy.col }) });
    if (spec.shareOfTotal) out.push({ slot: "share", text: t("share") });
    if (spec.having) out.push({ slot: "having", text: t(`having_${spec.having.op}`, { value: formatValue(String(spec.having.value), "number", locale) }) });
    if (spec.limit) out.push({ slot: "limit", text: spec.sort?.dir === "asc" ? t("bottom", { n: spec.limit }) : t("top", { n: spec.limit }) });
    if (spec.compare?.kind === "periods") {
      out.push({ slot: "compare", text: t("cmp_periods", { current: formatRange(spec.compare.current, locale), base: formatRange(spec.compare.base, locale), col: spec.compare.col }) });
    } else if (spec.compare?.kind === "versions") {
      out.push({ slot: "compare", text: t("cmp_versions", { current: versionNumbers?.current ?? "?", base: versionNumbers?.base ?? "?" }) });
    }
    if (spec.explain) out.push({ slot: "explain", text: spec.explain.dimensions.length ? t("explain", { dims: spec.explain.dimensions.join(", ") }) : t("explain_auto") });
    return out;
  };

  return { chips, metric, filter, noun };
}
