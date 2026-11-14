import type { AnalysisSpec, DateRange, Filter, Metric } from "@/core/spec/analysis-spec";
import type { ColumnSchema, DatasetSchema } from "@/core/spec/dataset-schema";

/**
 * Compila um AnalysisSpec em SQL do DuckDB com parâmetros posicionais ($1, $2...).
 * Identificadores vêm do esquema (validados e entre aspas); valores nunca são concatenados.
 * Toda saída numérica sai como TEXTO decimal canônico (exato, sem perder centavos).
 */

export class CompileError extends Error {
  constructor(public code: "unknown_column" | "type_mismatch" | "unsupported" | "invalid_spec", detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
  }
}

export interface Compiled {
  sql: string;
  params: unknown[];
  shape: "scalar" | "table" | "compare" | "decomposition";
}

export interface CompileTarget {
  /** View/tabela da versão atual (e da base, na comparação de versões). */
  current: string;
  base?: string;
}

const q = (name: string) => `"${name.replace(/"/g, '""')}"`;
const NUMERIC = new Set(["integer", "decimal"]);
const TEMPORAL = new Set(["date", "datetime"]);
/** Arredondamento das médias e proporções (casas decimais). */
const SCALE = 10;

class Ctx {
  params: unknown[] = [];
  constructor(private schema: DatasetSchema) {}
  col(name: string): ColumnSchema {
    const c = this.schema.columns.find((x) => x.name === name);
    if (!c) throw new CompileError("unknown_column", name);
    return c;
  }
  p(value: unknown, cast?: string): string {
    this.params.push(value);
    return cast ? `CAST($${this.params.length} AS ${cast})` : `$${this.params.length}`;
  }
}

function castFor(c: ColumnSchema): string | undefined {
  if (c.type === "integer") return "BIGINT";
  if (c.type === "decimal") return "DECIMAL(38, 10)";
  if (c.type === "boolean") return "BOOLEAN";
  if (c.type === "date") return "DATE";
  if (c.type === "datetime") return "TIMESTAMP";
  return undefined;
}

function rangeSql(ctx: Ctx, c: ColumnSchema, r: DateRange): string {
  if (!TEMPORAL.has(c.type)) throw new CompileError("type_mismatch", `${c.name} não é data`);
  const cast = c.type === "date" ? "DATE" : "TIMESTAMP";
  const parts: string[] = [];
  if (r.from) parts.push(`${q(c.name)} >= ${ctx.p(r.from, cast)}`);
  if (r.to) parts.push(`${q(c.name)} < ${ctx.p(r.to, cast)}`);
  return parts.join(" AND ");
}

export function filterSql(ctx: Ctx, f: Filter): string {
  const c = ctx.col(f.col);
  const col = q(c.name);
  switch (f.op) {
    case "eq":
    case "neq": {
      const op = f.op === "eq" ? "=" : "IS DISTINCT FROM";
      return `${col} ${op} ${ctx.p(f.value, castFor(c))}`;
    }
    case "in":
    case "not_in": {
      const items = f.values.map((v) => ctx.p(v, castFor(c))).join(", ");
      return f.op === "in" ? `${col} IN (${items})` : `(${col} IS NULL OR ${col} NOT IN (${items}))`;
    }
    case "gt":
    case "gte":
    case "lt":
    case "lte": {
      if (!NUMERIC.has(c.type)) throw new CompileError("type_mismatch", `${c.name} não é número`);
      const op = { gt: ">", gte: ">=", lt: "<", lte: "<=" }[f.op];
      return `${col} ${op} ${ctx.p(f.value, "DECIMAL(38, 10)")}`;
    }
    case "between":
      if (!NUMERIC.has(c.type)) throw new CompileError("type_mismatch", `${c.name} não é número`);
      return `${col} BETWEEN ${ctx.p(Math.min(f.min, f.max), "DECIMAL(38, 10)")} AND ${ctx.p(Math.max(f.min, f.max), "DECIMAL(38, 10)")}`;
    case "date_range":
      return rangeSql(ctx, c, f.range);
    case "is_null":
      return `${col} IS NULL`;
    case "not_null":
      return `${col} IS NOT NULL`;
  }
}

const where = (conds: string[]) => (conds.length ? conds.map((x) => `(${x})`).join(" AND ") : "TRUE");

/** Expressão agregada da métrica + expressões de suporte (linhas, valores usados). */
function metricSql(ctx: Ctx, m: Metric): { value: string; used: string } {
  switch (m.kind) {
    case "count":
      return { value: "CAST(count(*) AS DECIMAL(38, 0))", used: "count(*)" };
    case "sum":
    case "avg":
    case "min":
    case "max": {
      const c = ctx.col(m.col);
      if (!NUMERIC.has(c.type)) throw new CompileError("type_mismatch", `${c.name} não é número`);
      const col = q(c.name);
      const value =
        m.kind === "avg" ? `round(avg(CAST(${col} AS DECIMAL(38, 10))), ${SCALE})` : m.kind === "sum" ? `sum(${col})` : `${m.kind}(${col})`;
      return { value, used: `count(${col})` };
    }
    case "distinct": {
      const col = q(ctx.col(m.col).name);
      return { value: `CAST(count(DISTINCT ${col}) AS DECIMAL(38, 0))`, used: `count(${col})` };
    }
    case "date_min":
    case "date_max": {
      const c = ctx.col(m.col);
      if (!TEMPORAL.has(c.type)) throw new CompileError("type_mismatch", `${c.name} não é data`);
      return { value: `${m.kind === "date_min" ? "min" : "max"}(${q(c.name)})`, used: `count(${q(c.name)})` };
    }
    case "avg_days_between": {
      const s = ctx.col(m.start);
      const e = ctx.col(m.end);
      if (!TEMPORAL.has(s.type) || !TEMPORAL.has(e.type)) throw new CompileError("type_mismatch", "datas");
      const diff = `(epoch(CAST(${q(e.name)} AS TIMESTAMP)) - epoch(CAST(${q(s.name)} AS TIMESTAMP))) / 86400.0`;
      return {
        value: `round(CAST(avg(${diff}) AS DECIMAL(38, 10)), 4)`,
        used: `count(*) FILTER (WHERE ${q(s.name)} IS NOT NULL AND ${q(e.name)} IS NOT NULL)`,
      };
    }
    case "ratio": {
      const num = where(m.numerator.map((f) => filterSql(ctx, f)));
      const den = where((m.denominator ?? []).map((f) => filterSql(ctx, f)));
      let measure: (cond: string) => string;
      if (m.of === "rows") measure = (cond) => `CAST(count(*) FILTER (WHERE ${cond}) AS DECIMAL(38, 10))`;
      else if ("sum" in m.of) {
        const c = ctx.col(m.of.sum);
        if (!NUMERIC.has(c.type)) throw new CompileError("type_mismatch", `${c.name} não é número`);
        measure = (cond) => `CAST(coalesce(sum(${q(c.name)}) FILTER (WHERE ${cond}), 0) AS DECIMAL(38, 10))`;
      } else {
        const c = ctx.col(m.of.distinct);
        measure = (cond) => `CAST(count(DISTINCT ${q(c.name)}) FILTER (WHERE ${cond}) AS DECIMAL(38, 10))`;
      }
      const n = measure(`(${num}) AND (${den})`);
      const d = measure(den);
      return { value: `round(${n} / nullif(${d}, 0), ${SCALE})`, used: `count(*) FILTER (WHERE ${den})` };
    }
  }
}

function groupKeySql(ctx: Ctx, g: NonNullable<AnalysisSpec["groupBy"]>): string {
  const c = ctx.col(g.col);
  const col = q(c.name);
  if (!g.bucket) return `CAST(${col} AS VARCHAR)`;
  if (!TEMPORAL.has(c.type)) throw new CompileError("type_mismatch", `${c.name} não é data`);
  if (g.bucket === "month") return `strftime(${col}, '%Y-%m')`;
  if (g.bucket === "year") return `strftime(${col}, '%Y')`;
  return `strftime(${col}, '%Y') || '-T' || CAST(quarter(${col}) AS VARCHAR)`;
}

const out = (expr: string) => `CAST(${expr} AS VARCHAR)`;

/** Consulta básica (sem comparação): escalar ou tabela agrupada. */
function basicSelect(ctx: Ctx, spec: AnalysisSpec, table: string, extra: string[] = []): { sql: string; grouped: boolean } {
  const m = metricSql(ctx, spec.metric);
  const conds = where([...spec.filters.map((f) => filterSql(ctx, f)), ...extra]);
  if (!spec.groupBy) {
    return {
      grouped: false,
      sql: `SELECT ${m.value} AS value, count(*) AS rows, ${m.used} AS used FROM ${q(table)} WHERE ${conds}`,
    };
  }
  const key = groupKeySql(ctx, spec.groupBy);
  return {
    grouped: true,
    sql: `SELECT ${key} AS key, ${m.value} AS value, count(*) AS rows, ${m.used} AS used FROM ${q(table)} WHERE ${conds} GROUP BY 1`,
  };
}

function orderAndLimit(spec: AnalysisSpec, valueCol = "value", keyCol = "key"): string {
  const temporal = Boolean(spec.groupBy?.bucket);
  const by = spec.sort?.by ?? (temporal ? "key" : "value");
  const dir = (spec.sort?.dir ?? (by === "key" ? "asc" : "desc")).toUpperCase();
  // Desempate estável e independente de localidade (BUG-15).
  const tie = `strip_accents(lower(${keyCol})) ASC, ${keyCol} ASC`;
  const order = by === "key" ? `${keyCol} IS NULL, ${keyCol} ${dir}` : `${valueCol} IS NULL, ${valueCol} ${dir}, ${tie}`;
  return `ORDER BY ${order}`;
}

const MAX_GROUPS = 1000;

export function compile(spec: AnalysisSpec, schema: DatasetSchema, target: CompileTarget): Compiled {
  const ctx = new Ctx(schema);

  if (spec.compare) {
    let baseExtra: string[] = [];
    let curExtra: string[] = [];
    let baseTable = target.current;
    if (spec.compare.kind === "periods") {
      const c = ctx.col(spec.compare.col);
      baseExtra = [rangeSql(ctx, c, spec.compare.base)];
      curExtra = [rangeSql(ctx, c, spec.compare.current)];
    } else {
      if (!target.base) throw new CompileError("invalid_spec", "comparação de versões sem versão base");
      baseTable = target.base;
    }
    const b = basicSelect(ctx, spec, baseTable, baseExtra);
    const cur = basicSelect(ctx, spec, target.current, curExtra);

    if (spec.explain) {
      if (spec.metric.kind !== "count" && spec.metric.kind !== "sum" && spec.metric.kind !== "avg") {
        throw new CompileError("unsupported", "decomposição só para soma, contagem e média na v1");
      }
      const dims = spec.explain.dimensions.length ? spec.explain.dimensions : autoDimensions(schema, spec);
      if (!dims.length) throw new CompileError("unsupported", "sem dimensões para explicar");
      const conds = spec.filters.map((f) => filterSql(ctx, f));
      if (spec.metric.kind === "avg") {
        return { sql: avgDecompositionSql(ctx, spec.metric.col, dims, conds, { baseTable, baseExtra, curTable: target.current, curExtra }), params: ctx.params, shape: "decomposition" };
      }
      const m = metricSql(ctx, spec.metric);
      const per = dims.map((d) => {
        const col = q(ctx.col(d).name);
        const side = (table: string, extra: string[]) =>
          `SELECT CAST(${col} AS VARCHAR) AS key, ${m.value} AS value FROM ${q(table)} WHERE ${where([...conds, ...extra])} GROUP BY 1`;
        return `SELECT ${ctx.p(d)} AS dim, coalesce(c.key, b.key) AS key, coalesce(b.value, 0) AS base, coalesce(c.value, 0) AS current
          FROM (${side(baseTable, baseExtra)}) b FULL OUTER JOIN (${side(target.current, curExtra)}) c ON b.key IS NOT DISTINCT FROM c.key`;
      });
      const sql = `WITH tb AS (${b.sql}), tc AS (${cur.sql}), parts AS (${per.join(" UNION ALL ")})
        SELECT 'total' AS row_type, NULL AS dim, NULL AS key, ${out("(SELECT value FROM tb)")} AS base, ${out("(SELECT value FROM tc)")} AS current,
               ${out("(SELECT value FROM tc) - (SELECT value FROM tb)")} AS abs, NULL AS share
        UNION ALL
        SELECT 'item', dim, key, ${out("base")}, ${out("current")}, ${out("current - base")},
               ${out(`round(CAST((current - base) AS DECIMAL(38, 10)) / nullif(CAST((SELECT value FROM tc) - (SELECT value FROM tb) AS DECIMAL(38, 10)), 0), ${SCALE})`)}
        FROM parts`;
      return { sql, params: ctx.params, shape: "decomposition" };
    }

    if (!b.grouped) {
      const sql = `WITH tb AS (${b.sql}), tc AS (${cur.sql})
        SELECT ${out("tb.value")} AS base, ${out("tc.value")} AS current, ${out("tc.value - tb.value")} AS abs,
               ${out(`round(CAST(tc.value - tb.value AS DECIMAL(38, 10)) / nullif(abs(CAST(tb.value AS DECIMAL(38, 10))), 0), ${SCALE})`)} AS pct,
               tb.rows AS base_rows, tc.rows AS current_rows
        FROM tb, tc`;
      return { sql, params: ctx.params, shape: "compare" };
    }
    // Agrupada: junta TODOS os grupos dos dois lados antes do top N (BUG-17).
    const limit = spec.limit ? `LIMIT ${spec.limit}` : `LIMIT ${MAX_GROUPS}`;
    const sql = `WITH tb AS (${b.sql}), tc AS (${cur.sql}),
      j AS (SELECT coalesce(tc.key, tb.key) AS key, tb.value AS base, tc.value AS current,
                   CASE WHEN tb.key IS NULL THEN 'new' WHEN tc.key IS NULL THEN 'gone' ELSE 'both' END AS presence
            FROM tb FULL OUTER JOIN tc ON tb.key IS NOT DISTINCT FROM tc.key)
      SELECT key, ${out("base")} AS base, ${out("current")} AS current, ${out("coalesce(current, 0) - coalesce(base, 0)")} AS abs,
             ${out(`round(CAST(current - base AS DECIMAL(38, 10)) / nullif(abs(CAST(base AS DECIMAL(38, 10))), 0), ${SCALE})`)} AS pct,
             presence, count(*) OVER () AS total_groups
      FROM j ${orderAndLimit(spec, "coalesce(j.current, j.base)", "j.key")} ${limit}`;
    return { sql, params: ctx.params, shape: "compare" };
  }

  const basic = basicSelect(ctx, spec, target.current);
  if (!basic.grouped) {
    return { sql: `SELECT ${out("value")} AS value, rows, used FROM (${basic.sql})`, params: ctx.params, shape: "scalar" };
  }
  const having = spec.having
    ? `WHERE value ${{ gt: ">", gte: ">=", lt: "<", lte: "<=" }[spec.having.op]} ${ctx.p(spec.having.value, "DECIMAL(38, 10)")}`
    : "";
  const share = spec.shareOfTotal ? `round(CAST(value AS DECIMAL(38, 10)) / nullif(sum(CAST(value AS DECIMAL(38, 10))) OVER (), 0), ${SCALE})` : "NULL";
  const limit = `LIMIT ${spec.limit ?? MAX_GROUPS}`;
  const sql = `WITH g AS (${basic.sql}), h AS (SELECT *, ${share} AS share_raw FROM g), f AS (SELECT * FROM h ${having})
    SELECT key, ${out("value")} AS value, ${out("share_raw")} AS share, rows, used, count(*) OVER () AS total_groups,
           ${out("(SELECT sum(value) FROM f)")} AS total
    FROM f ${orderAndLimit(spec, "f.value", "f.key")} ${limit}`;
  return { sql, params: ctx.params, shape: "table" };
}

/**
 * "Por que mudou?" para MÉDIA (mix × taxa), identidade exata. Com s = soma e n = quantidade de
 * valores de cada grupo, N = total de valores de cada lado e A0 = média geral anterior:
 *   contribuição do grupo = s1/N1 − s0/N0 − (n1/N1 − n0/N0) · A0
 * A soma das contribuições é exatamente a variação da média geral (Σ n/N = 1 dos dois lados).
 * Ela se divide em efeito de média dentro do grupo, (n0/N0)·(s1/n1 − s0/n0) quando o grupo existe
 * nos dois lados, e efeito de peso (mix), o restante.
 */
function avgDecompositionSql(
  ctx: Ctx,
  metricCol: string,
  dims: string[],
  conds: string[],
  sides: { baseTable: string; baseExtra: string[]; curTable: string; curExtra: string[] },
): string {
  const c = ctx.col(metricCol);
  if (!NUMERIC.has(c.type)) throw new CompileError("type_mismatch", `${c.name} não é número`);
  const mc = q(c.name);
  const num = `CAST(${mc} AS DECIMAL(38, 10))`;
  const dec = (x: string) => `CAST(${x} AS DECIMAL(38, 10))`;
  const total = (table: string, extra: string[]) => `SELECT sum(${num}) AS s, count(${mc}) AS n FROM ${q(table)} WHERE ${where([...conds, ...extra])}`;
  const per = dims.map((d) => {
    const col = q(ctx.col(d).name);
    const side = (table: string, extra: string[]) =>
      `SELECT CAST(${col} AS VARCHAR) AS key, sum(${num}) AS s, count(${mc}) AS n FROM ${q(table)} WHERE ${where([...conds, ...extra])} GROUP BY 1`;
    return `SELECT ${ctx.p(d)} AS dim, coalesce(c.key, b.key) AS key, coalesce(b.s, 0) AS s0, coalesce(b.n, 0) AS n0, coalesce(c.s, 0) AS s1, coalesce(c.n, 0) AS n1
      FROM (${side(sides.baseTable, sides.baseExtra)}) b FULL OUTER JOIN (${side(sides.curTable, sides.curExtra)}) c ON b.key IS NOT DISTINCT FROM c.key`;
  });
  const a0 = `(t0.s / nullif(${dec("t0.n")}, 0))`;
  const a1 = `(t1.s / nullif(${dec("t1.n")}, 0))`;
  return `WITH t0 AS (${total(sides.baseTable, sides.baseExtra)}), t1 AS (${total(sides.curTable, sides.curExtra)}),
    parts AS (${per.join(" UNION ALL ")}),
    k AS (
      SELECT parts.*,
        s1 / nullif(${dec("t1.n")}, 0) - s0 / nullif(${dec("t0.n")}, 0) - (${dec("n1")} / nullif(${dec("t1.n")}, 0) - ${dec("n0")} / nullif(${dec("t0.n")}, 0)) * ${a0} AS contrib,
        CASE WHEN n0 > 0 AND n1 > 0 THEN ${dec("n0")} / nullif(${dec("t0.n")}, 0) * (s1 / ${dec("n1")} - s0 / ${dec("n0")}) ELSE 0 END AS rate_effect,
        ${a1} - ${a0} AS delta
      FROM parts, t0, t1)
    SELECT 'total' AS row_type, NULL AS dim, NULL AS key, ${out(`round(${a0}, ${SCALE})`)} AS base, ${out(`round(${a1}, ${SCALE})`)} AS current,
           ${out(`round(${a1} - ${a0}, ${SCALE})`)} AS abs, NULL AS share, NULL AS rate, NULL AS mix
    FROM t0, t1
    UNION ALL
    SELECT 'item', dim, key, ${out(`round(CASE WHEN n0 > 0 THEN s0 / ${dec("n0")} END, ${SCALE})`)}, ${out(`round(CASE WHEN n1 > 0 THEN s1 / ${dec("n1")} END, ${SCALE})`)},
           ${out(`round(contrib, ${SCALE})`)}, ${out(`round(contrib / nullif(delta, 0), ${SCALE})`)},
           ${out(`round(rate_effect, ${SCALE})`)}, ${out(`round(contrib - rate_effect, ${SCALE})`)}
    FROM k`;
}

/** Dimensões automáticas para "Por que mudou?": texto/booleano com poucos valores, sem a coluna de data da comparação. */
export function autoDimensions(schema: DatasetSchema, spec: AnalysisSpec): string[] {
  const used = new Set<string>([spec.compare?.kind === "periods" ? spec.compare.col : ""]);
  return schema.columns
    .filter((c) => (c.type === "text" || c.type === "boolean") && !used.has(c.name) && c.distinctCount >= 2 && c.distinctCount <= 50)
    .filter((c) => c.distinctCount < schema.rowCount * 0.5)
    .slice(0, 5)
    .map((c) => c.name);
}
