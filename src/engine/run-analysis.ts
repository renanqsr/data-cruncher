import type { AnalysisSpec } from "@/core/spec/analysis-spec";
import type { DatasetSchema } from "@/core/spec/dataset-schema";
import { compile, CompileError, type CompileTarget } from "@/core/sql/compile";
import type { DuckRunner } from "./runner";

/** Números como texto decimal canônico ("1234.56"); null = ausência (não é zero). */
export type Num = string | null;

export type AnalysisResult =
  | { kind: "scalar"; value: Num; rows: number; used: number }
  | { kind: "table"; rows: Array<{ key: string | null; value: Num; share: Num; rows: number }>; totalGroups: number; truncated: boolean; total: Num }
  | { kind: "compare"; base: Num; current: Num; abs: Num; pct: Num; baseRows: number; currentRows: number }
  | {
      kind: "compare_table";
      rows: Array<{ key: string | null; base: Num; current: Num; abs: Num; pct: Num; presence: "both" | "new" | "gone" }>;
      totalGroups: number;
      truncated: boolean;
    }
  | {
      kind: "decomposition";
      /** Ausente = aditiva (soma/contagem). "mix_rate" = média: cada item traz efeito de média (rate) e de peso (mix). */
      method?: "mix_rate";
      total: { base: Num; current: Num; abs: Num };
      dims: Array<{ col: string; concentration: number; items: Array<{ key: string | null; base: Num; current: Num; abs: Num; share: Num; rate?: Num; mix?: Num }> }>;
    }
  | { kind: "failure"; code: "too_many_groups" | "invalid_spec" | "engine_error"; detail?: string };

export interface RunOutput {
  result: AnalysisResult;
  sql: string;
  params: unknown[];
  engine: string;
  ms: number;
}

const MAX_GROUPS = 1000;
const s = (v: unknown): Num => (v === null || v === undefined ? null : String(v));
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

export async function runAnalysis(runner: DuckRunner, spec: AnalysisSpec, schema: DatasetSchema, target: CompileTarget): Promise<RunOutput> {
  const started = performance.now();
  let compiled;
  try {
    compiled = compile(spec, schema, target);
  } catch (error) {
    const detail = error instanceof CompileError ? error.message : String(error);
    return { result: { kind: "failure", code: "invalid_spec", detail }, sql: "", params: [], engine: runner.version, ms: 0 };
  }
  const base = { sql: compiled.sql, params: compiled.params, engine: runner.version };
  let rows: Record<string, unknown>[];
  try {
    rows = await runner.queryParams(compiled.sql, compiled.params);
  } catch (error) {
    return { ...base, result: { kind: "failure", code: "engine_error", detail: String(error).slice(0, 300) }, ms: performance.now() - started };
  }
  const ms = performance.now() - started;

  switch (compiled.shape) {
    case "scalar": {
      const r = rows[0] ?? {};
      return { ...base, ms, result: { kind: "scalar", value: s(r.value), rows: n(r.rows), used: n(r.used) } };
    }
    case "table": {
      const totalGroups = n(rows[0]?.total_groups);
      if (totalGroups > MAX_GROUPS && !spec.limit) return { ...base, ms, result: { kind: "failure", code: "too_many_groups", detail: String(totalGroups) } };
      return {
        ...base,
        ms,
        result: {
          kind: "table",
          rows: rows.map((r) => ({ key: s(r.key), value: s(r.value), share: s(r.share), rows: n(r.rows) })),
          totalGroups,
          truncated: totalGroups > rows.length,
          total: s(rows[0]?.total),
        },
      };
    }
    case "compare": {
      if (!spec.groupBy) {
        const r = rows[0] ?? {};
        return {
          ...base,
          ms,
          result: { kind: "compare", base: s(r.base), current: s(r.current), abs: s(r.abs), pct: s(r.pct), baseRows: n(r.base_rows), currentRows: n(r.current_rows) },
        };
      }
      const totalGroups = n(rows[0]?.total_groups);
      return {
        ...base,
        ms,
        result: {
          kind: "compare_table",
          rows: rows.map((r) => ({ key: s(r.key), base: s(r.base), current: s(r.current), abs: s(r.abs), pct: s(r.pct), presence: r.presence as "both" | "new" | "gone" })),
          totalGroups,
          truncated: totalGroups > rows.length,
        },
      };
    }
    case "decomposition": {
      const totalRow = rows.find((r) => r.row_type === "total") ?? {};
      const mixRate = spec.metric.kind === "avg";
      type Item = { key: string | null; base: Num; current: Num; abs: Num; share: Num; rate?: Num; mix?: Num };
      const byDim = new Map<string, Item[]>();
      for (const r of rows.filter((x) => x.row_type === "item")) {
        const list = byDim.get(String(r.dim)) ?? [];
        const item: Item = { key: s(r.key), base: s(r.base), current: s(r.current), abs: s(r.abs), share: s(r.share) };
        if (mixRate) Object.assign(item, { rate: s(r.rate), mix: s(r.mix) });
        list.push(item);
        byDim.set(String(r.dim), list);
      }
      const dims = [...byDim.entries()].map(([col, items]) => {
        const sorted = items.sort((a, b) => Math.abs(Number(b.abs)) - Math.abs(Number(a.abs)) || String(a.key).localeCompare(String(b.key), "pt-BR"));
        const totalAbs = sorted.reduce((acc, it) => acc + Math.abs(Number(it.abs)), 0);
        const top3 = sorted.slice(0, 3).reduce((acc, it) => acc + Math.abs(Number(it.abs)), 0);
        return { col, concentration: totalAbs ? top3 / totalAbs : 0, items: sorted.slice(0, 10) };
      });
      // A dimensão que concentra a variação em menos grupos explica melhor; empate pela maior contribuição.
      dims.sort((a, b) => Math.abs(Number(b.items[0]?.share ?? 0)) - Math.abs(Number(a.items[0]?.share ?? 0)) || b.concentration - a.concentration);
      return { ...base, ms, result: { kind: "decomposition", ...(mixRate ? { method: "mix_rate" as const } : {}), total: { base: s(totalRow.base), current: s(totalRow.current), abs: s(totalRow.abs) }, dims } };
    }
  }
}
