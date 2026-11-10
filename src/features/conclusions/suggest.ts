import { formatKey, formatSigned, formatValue, resultContext, type Locale } from "@/core/format/display";
import type { DatasetSchema } from "@/core/spec/dataset-schema";
import type { SavedAnalysis } from "@/features/questions/run-service";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export interface ConclusionDraft {
  body: string;
  analysisIds: string[];
}

/**
 * Conclusões sugeridas por modelos de frase. Só usam números que estão no resultado da
 * análise (nada é estimado nem inventado); a pessoa edita antes de publicar.
 */
export function suggestConclusion(a: SavedAnalysis, schema: DatasetSchema, what: string, locale: Locale, t: Translate): ConclusionDraft | null {
  const r = a.result;
  if (!r || a.status !== "done") return null;
  const { kind, groupColumn, bucket } = resultContext(a.spec, schema);
  const v = (x: string | null) => formatValue(x, kind, locale);
  const pct = (x: string | null) => formatValue(x, "percent", locale);
  const key = (k: string | null) => formatKey(k, groupColumn, bucket, locale);
  const one = (body: string) => ({ body, analysisIds: [a.id] });

  switch (r.kind) {
    case "scalar":
      return one(t("scalar", { what, value: v(r.value) }));
    case "table": {
      if (r.rows.length === 0) return null;
      if (bucket) {
        const sorted = [...r.rows].filter((x) => x.value !== null).sort((x, y) => Number(y.value) - Number(x.value));
        const max = sorted[0];
        const min = sorted[sorted.length - 1];
        if (!max || !min) return null;
        return one(t("temporal", { what, maxKey: key(max.key), maxValue: v(max.value), minKey: key(min.key), minValue: v(min.value) }));
      }
      const [first, second] = r.rows;
      if (!first) return null;
      const share = first.share !== null ? t("shareSuffix", { share: pct(first.share) }) : "";
      const lead = a.spec.sort?.dir === "asc" ? "lowest" : "leader";
      return one(t(lead, { what, key: key(first.key), value: v(first.value), share }) + (second ? ` ${t("followedBy", { key: key(second.key), value: v(second.value) })}` : ""));
    }
    case "compare":
      return one(t("compare", { what, base: v(r.base), current: v(r.current), pct: r.pct !== null ? formatSigned(r.pct, "percent", locale) : formatSigned(r.abs, kind, locale) }));
    case "compare_table": {
      const withAbs = r.rows.filter((x) => x.abs !== null);
      const up = [...withAbs].sort((x, y) => Number(y.abs) - Number(x.abs))[0];
      const down = [...withAbs].sort((x, y) => Number(x.abs) - Number(y.abs))[0];
      const parts: string[] = [];
      if (up && Number(up.abs) > 0) parts.push(t("biggestUp", { key: key(up.key), abs: formatSigned(up.abs, kind, locale) }));
      if (down && Number(down.abs) < 0) parts.push(t("biggestDown", { key: key(down.key), abs: formatSigned(down.abs, kind, locale) }));
      return parts.length ? one(`${what}: ${parts.join("; ")}.`) : null;
    }
    case "decomposition": {
      const total = r.total;
      const change = total.base && Number(total.base) !== 0 ? formatSigned(String(Number(total.abs) / Math.abs(Number(total.base))), "percent", locale) : formatSigned(total.abs, kind, locale);
      const parts = [t("decomposition", { what, base: v(total.base), current: v(total.current), change })];
      for (const dim of r.dims.slice(0, 2)) {
        const top = dim.items[0];
        if (top && top.share !== null) {
          const column = schema.columns.find((c) => c.name === dim.col);
          parts.push(t("concentration", { col: dim.col, key: formatKey(top.key, column, undefined, locale), abs: formatSigned(top.abs, kind, locale), share: pct(top.share) }));
        }
      }
      return one(parts.join(" "));
    }
    default:
      return null;
  }
}
