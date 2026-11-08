import fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import { AnalysisSpecV1 } from "@/core/spec/analysis-spec";
import type { DatasetSchema } from "@/core/spec/dataset-schema";
import { runAnalysis } from "@/engine/run-analysis";
import type { DuckRunner } from "@/engine/runner";
import { nodeRunner } from "../helpers/duckdb-node";

// Propriedade: para dados e análises aleatórios, o SQL do motor dá exatamente o mesmo resultado
// que um cálculo ingênuo em TypeScript (somas em centavos inteiros, sem ponto flutuante).

const REGIOES = ["Sul", "Sudeste", "Norte", "Nordeste"];
const STATUS = ["entregue", "cancelado"];
type Row = { regiao: string; status: string; cents: number };

const schema: DatasetSchema = {
  datasetName: "prop",
  locale: "pt-BR",
  rowCount: 0,
  columns: [
    { name: "regiao", type: "text", nullCount: 0, distinctCount: 4 },
    { name: "status", type: "text", nullCount: 0, distinctCount: 2 },
    { name: "valor", type: "decimal", nullCount: 0, distinctCount: 0 },
  ],
};

let runner: DuckRunner;
beforeAll(async () => {
  runner = await nodeRunner();
}, 60_000);

const rowArb = fc.record({
  regiao: fc.constantFrom(...REGIOES),
  status: fc.constantFrom(...STATUS),
  cents: fc.integer({ min: -50_000, max: 5_000_000 }),
});

const specArb = fc.record({
  metric: fc.constantFrom("count", "sum"),
  filterStatus: fc.option(fc.constantFrom(...STATUS), { nil: undefined }),
  group: fc.boolean(),
});

const toText = (cents: number) => {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
};

function oracle(rows: Row[], s: { metric: string; filterStatus?: string; group: boolean }) {
  const filtered = rows.filter((r) => !s.filterStatus || r.status === s.filterStatus);
  const agg = (rs: Row[]) => (s.metric === "count" ? String(rs.length) : toText(rs.reduce((a, r) => a + r.cents, 0)));
  if (!s.group) return s.metric === "sum" && filtered.length === 0 ? null : agg(filtered);
  const groups = new Map<string, Row[]>();
  for (const r of filtered) groups.set(r.regiao, [...(groups.get(r.regiao) ?? []), r]);
  return Object.fromEntries([...groups.entries()].map(([k, rs]) => [k, agg(rs)]));
}

describe("propriedade: motor = oráculo", () => {
  it("contagem e soma, com e sem filtro e agrupamento, em 500 casos", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(rowArb, { minLength: 0, maxLength: 40 }), specArb, async (rows, s) => {
        const values = rows.length
          ? rows.map((r) => `('${r.regiao}', '${r.status}', CAST('${toText(r.cents)}' AS DECIMAL(18, 2)))`).join(", ")
          : "(NULL, NULL, NULL)";
        await runner.query(
          `CREATE OR REPLACE TABLE prop AS SELECT * FROM (VALUES ${values}) t(regiao, status, valor) ${rows.length ? "" : "WHERE false"}`,
        );
        const spec = AnalysisSpecV1.parse({
          v: 1,
          metric: s.metric === "count" ? { kind: "count" } : { kind: "sum", col: "valor" },
          filters: s.filterStatus ? [{ col: "status", op: "eq", value: s.filterStatus }] : [],
          ...(s.group ? { groupBy: { col: "regiao" } } : {}),
        });
        const { result } = await runAnalysis(runner, spec, schema, { current: "prop" });
        const expected = oracle(rows, s);
        if (result.kind === "scalar") {
          // DuckDB devolve "0" ou "0.00"/null de acordo com o tipo; normaliza para comparar.
          const got = result.value === null ? null : s.metric === "sum" ? toText(Math.round(Number(result.value) * 100)) : result.value;
          expect(got).toBe(expected);
        } else if (result.kind === "table") {
          const got = Object.fromEntries(result.rows.map((r) => [r.key, s.metric === "sum" ? toText(Math.round(Number(r.value) * 100)) : r.value]));
          expect(got).toEqual(expected);
        } else {
          throw new Error(`resultado inesperado: ${JSON.stringify(result)}`);
        }
      }),
      { numRuns: 500 },
    );
  }, 120_000);
});
