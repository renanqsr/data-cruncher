import { beforeAll, describe, expect, it } from "vitest";
import { AnalysisSpecV1, type AnalysisSpecInput } from "@/core/spec/analysis-spec";
import type { DatasetSchema } from "@/core/spec/dataset-schema";
import { ingestCsvText } from "@/engine/ingest";
import { runAnalysis, type AnalysisResult } from "@/engine/run-analysis";
import type { DuckRunner } from "@/engine/runner";
import { nodeRunner } from "../helpers/duckdb-node";

// 10 pedidos em formato brasileiro. Respostas conferidas à mão (ver cada teste).
const CSV = `pedido;data;regiao;produto;valor;status;entrega
P1;03/08/2026;Sul;Monitor;100,00;entregue;05/08/2026
P2;10/08/2026;Sul;Teclado;50,00;cancelado;
P3;15/08/2026;Sudeste;Monitor;200,00;entregue;20/08/2026
P4;20/08/2026;Norte;Mouse;30,00;entregue;23/08/2026
P5;02/09/2026;Sul;Monitor;40,00;entregue;04/09/2026
P6;05/09/2026;Sudeste;Monitor;210,00;entregue;06/09/2026
P7;12/09/2026;Sudeste;Teclado;60,00;devolvido;20/09/2026
P8;20/09/2026;Norte;Mouse;30,00;cancelado;
P9;25/09/2026;Sul;Teclado;10,00;entregue;28/09/2026
P10;28/09/2026;Nordeste;Mouse;25,50;entregue;29/09/2026
`;

let runner: DuckRunner;
let schema: DatasetSchema;
const AUG = { from: "2026-08-01", to: "2026-09-01" };
const SEP = { from: "2026-09-01", to: "2026-10-01" };

beforeAll(async () => {
  runner = await nodeRunner();
  const r = await ingestCsvText(runner, { text: CSV, datasetName: "Vendas", hints: { locale: "pt-BR" } });
  schema = r.schema;
  await runner.registerBuffer("golden.parquet", r.parquet);
  await runner.query(`CREATE OR REPLACE VIEW v_current AS SELECT * FROM read_parquet('golden.parquet')`);
}, 60_000);

async function run(spec: AnalysisSpecInput): Promise<AnalysisResult> {
  const out = await runAnalysis(runner, AnalysisSpecV1.parse(spec), schema, { current: "v_current" });
  return out.result;
}

describe("motor: análises simples", () => {
  it("contagem, soma, média, mínimo, máximo, distintos", async () => {
    expect(await run({ v: 1, metric: { kind: "count" } })).toMatchObject({ kind: "scalar", value: "10", rows: 10 });
    expect(await run({ v: 1, metric: { kind: "sum", col: "valor" } })).toMatchObject({ value: "755.50" });
    expect(await run({ v: 1, metric: { kind: "avg", col: "valor" } })).toMatchObject({ value: "75.55" });
    expect(await run({ v: 1, metric: { kind: "max", col: "valor" } })).toMatchObject({ value: "210.00" });
    expect(await run({ v: 1, metric: { kind: "distinct", col: "produto" } })).toMatchObject({ value: "3" });
    expect(await run({ v: 1, metric: { kind: "date_min", col: "data" } })).toMatchObject({ value: "2026-08-03" });
  });

  it("filtros: igualdade, negação, faixa numérica, período", async () => {
    expect(await run({ v: 1, metric: { kind: "count" }, filters: [{ col: "status", op: "not_in", values: ["cancelado"] }] })).toMatchObject({ value: "8" });
    expect(await run({ v: 1, metric: { kind: "count" }, filters: [{ col: "valor", op: "between", min: 30, max: 60 }] })).toMatchObject({ value: "5" });
    expect(await run({ v: 1, metric: { kind: "sum", col: "valor" }, filters: [{ col: "data", op: "date_range", range: AUG }] })).toMatchObject({ value: "380.00" });
    expect(await run({ v: 1, metric: { kind: "sum", col: "valor" }, filters: [{ col: "regiao", op: "eq", value: "Sul" }, { col: "valor", op: "gt", value: 20 }] })).toMatchObject({ value: "190.00" });
  });

  it("taxa de cancelamento (proporção de linhas)", async () => {
    expect(await run({ v: 1, metric: { kind: "ratio", of: "rows", numerator: [{ col: "status", op: "eq", value: "cancelado" }] } })).toMatchObject({ value: "0.2" });
  });

  it("média de dias entre pedido e entrega, com e sem filtro (BUG-05)", async () => {
    expect(await run({ v: 1, metric: { kind: "avg_days_between", start: "data", end: "entrega" } })).toMatchObject({ value: "3.1250", used: 8 });
    expect(
      await run({ v: 1, metric: { kind: "avg_days_between", start: "data", end: "entrega" }, filters: [{ col: "regiao", op: "eq", value: "Sudeste" }] }),
    ).toMatchObject({ value: "4.6667" });
  });
});

describe("motor: agrupamentos", () => {
  it("soma por região, top 2, total e grupos observados", async () => {
    const r = await run({ v: 1, metric: { kind: "sum", col: "valor" }, groupBy: { col: "regiao" }, limit: 2 });
    expect(r).toMatchObject({ kind: "table", totalGroups: 4, truncated: true, total: "755.50" });
    expect(r.kind === "table" && r.rows.map((x) => [x.key, x.value])).toEqual([["Sudeste", "470.00"], ["Sul", "200.00"]]);
  });

  it("participação no total (BUG-05: 'participação do Sudeste')", async () => {
    const r = await run({ v: 1, metric: { kind: "sum", col: "valor" }, groupBy: { col: "regiao" }, shareOfTotal: true });
    expect(r.kind === "table" && r.rows[0]).toMatchObject({ key: "Sudeste", share: "0.6221045665" });
  });

  it("condição sobre o resultado: regiões com mais de 100 (BUG-05: 'acima de 5000')", async () => {
    const r = await run({ v: 1, metric: { kind: "sum", col: "valor" }, groupBy: { col: "regiao" }, having: { op: "gt", value: 100 } });
    expect(r.kind === "table" && r.rows.map((x) => x.key)).toEqual(["Sudeste", "Sul"]);
  });

  it("evolução mensal ordenada pelo mês", async () => {
    const r = await run({ v: 1, metric: { kind: "sum", col: "valor" }, groupBy: { col: "data", bucket: "month" } });
    expect(r.kind === "table" && r.rows.map((x) => [x.key, x.value])).toEqual([["2026-08", "380.00"], ["2026-09", "375.50"]]);
  });

  it("desempate estável e independente de localidade (BUG-15)", async () => {
    const r = await run({ v: 1, metric: { kind: "count" }, groupBy: { col: "produto" } });
    expect(r.kind === "table" && r.rows.map((x) => [x.key, x.value])).toEqual([["Monitor", "4"], ["Mouse", "3"], ["Teclado", "3"]]);
  });
});

describe("motor: comparações e 'Por que mudou?'", () => {
  it("comparação de períodos escalar", async () => {
    const r = await run({ v: 1, metric: { kind: "sum", col: "valor" }, compare: { kind: "periods", col: "data", base: AUG, current: SEP } });
    expect(r).toMatchObject({ kind: "compare", base: "380.00", current: "375.50", abs: "-4.50", pct: "-0.0118421053" });
  });

  it("comparação por região inclui grupos novos e não some com top N (BUG-17)", async () => {
    const r = await run({ v: 1, metric: { kind: "sum", col: "valor" }, groupBy: { col: "regiao" }, compare: { kind: "periods", col: "data", base: AUG, current: SEP } });
    expect(r.kind).toBe("compare_table");
    if (r.kind !== "compare_table") return;
    const byKey = Object.fromEntries(r.rows.map((x) => [x.key, x]));
    expect(byKey.Sul).toMatchObject({ base: "150.00", current: "50.00", abs: "-100.00", presence: "both" });
    expect(byKey.Nordeste).toMatchObject({ base: null, current: "25.50", presence: "new" });
    expect(r.totalGroups).toBe(4);
  });

  it("decomposição: quanto cada região explica da variação", async () => {
    const r = await run({
      v: 1,
      metric: { kind: "sum", col: "valor" },
      compare: { kind: "periods", col: "data", base: AUG, current: SEP },
      explain: { dimensions: ["regiao", "produto"] },
    });
    expect(r.kind).toBe("decomposition");
    if (r.kind !== "decomposition") return;
    expect(r.total).toEqual({ base: "380.00", current: "375.50", abs: "-4.50" });
    const regiao = r.dims.find((d) => d.col === "regiao")!;
    expect(regiao.items[0]).toMatchObject({ key: "Sul", abs: "-100.00" });
    const sum = regiao.items.reduce((acc, it) => acc + Number(it.abs), 0);
    expect(sum).toBeCloseTo(-4.5, 10); // contribuições somam exatamente a variação
  });

  it("decomposição de média (mix × taxa): contribuições somam a variação da média", async () => {
    // Agosto: 4 pedidos, média 95. Setembro: 6 pedidos, média 62,583… → variação −32,4166…
    // Sul: 50/6 − 150/4 − (2/6 − 2/4)·95 = −13,333…; taxa = (2/4)·(25 − 75) = −25; peso = +11,666…
    const r = await run({ v: 1, metric: { kind: "avg", col: "valor" }, compare: { kind: "periods", col: "data", base: AUG, current: SEP }, explain: { dimensions: ["regiao"] } });
    expect(r.kind).toBe("decomposition");
    if (r.kind !== "decomposition") return;
    expect(r.method).toBe("mix_rate");
    expect(Number(r.total.base)).toBeCloseTo(95, 8);
    expect(Number(r.total.current)).toBeCloseTo(62.5833333333, 8);
    const items = r.dims[0]!.items;
    const sul = items.find((i) => i.key === "Sul")!;
    expect(items[0]!.key).toBe("Sul");
    expect(Number(sul.abs)).toBeCloseTo(-13.3333333333, 8);
    expect(Number(sul.rate)).toBeCloseTo(-25, 8);
    expect(Number(sul.mix)).toBeCloseTo(11.6666666667, 8);
    expect(Number(sul.base)).toBeCloseTo(75, 8);
    expect(Number(items.find((i) => i.key === "Nordeste")!.abs)).toBeCloseTo(-11.5833333333, 8);
    const sum = items.reduce((acc, it) => acc + Number(it.abs), 0);
    expect(sum).toBeCloseTo(Number(r.total.abs), 8);
  });

  it("decomposição de proporção ainda é recusada (roadmap)", async () => {
    const r = await run({
      v: 1,
      metric: { kind: "ratio", of: "rows", numerator: [{ col: "status", op: "eq", value: "cancelado" }] },
      compare: { kind: "periods", col: "data", base: AUG, current: SEP },
      explain: { dimensions: [] },
    });
    expect(r).toMatchObject({ kind: "failure", code: "invalid_spec" });
  });

  it("coluna inexistente vira falha explicada, não exceção", async () => {
    expect(await run({ v: 1, metric: { kind: "sum", col: "lucro" } })).toMatchObject({ kind: "failure", code: "invalid_spec" });
  });
});
