import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { decodeBytes } from "@/core/ingest/decode";
import { AnalysisSpecV1 } from "@/core/spec/analysis-spec";
import { ingestCsvText } from "@/engine/ingest";
import { runAnalysis } from "@/engine/run-analysis";
import type { DuckRunner } from "@/engine/runner";
import { nodeRunner } from "../helpers/duckdb-node";

// As amostras precisam ser lidas sem nenhuma ambiguidade e contar a história da demo.
let runner: DuckRunner;
beforeAll(async () => {
  runner = await nodeRunner();
}, 60_000);

async function load(file: string, locale: "pt-BR" | "en") {
  const decoded = decodeBytes(new Uint8Array(readFileSync(`public/samples/${file}`)));
  return { decoded, result: await ingestCsvText(runner, { text: decoded.text, datasetName: file, hints: { locale } }) };
}

describe("dados de exemplo", () => {
  it("vendas (pt-BR, Windows-1252): tipos certos e nenhuma coluna ambígua", async () => {
    const { decoded, result } = await load("vendas-v2.csv", "pt-BR");
    expect(decoded.encoding).toBe("windows-1252");
    const types = Object.fromEntries(result.decisions.map((d) => [d.name, d.type]));
    expect(types).toMatchObject({ data_pedido: "date", data_entrega: "date", valor: "decimal", desconto: "decimal", quantidade: "integer", cliente_novo: "boolean", regiao: "text" });
    expect(result.decisions.filter((d) => d.ambiguous)).toEqual([]);
  });

  it("a história: setembro/2026 cai cerca de 12% e o Sul é quem mais explica", async () => {
    const { result } = await load("vendas-v2.csv", "pt-BR");
    await runner.registerBuffer("vendas.parquet", result.parquet);
    await runner.query(`CREATE OR REPLACE VIEW v_sample AS SELECT * FROM read_parquet('vendas.parquet')`);
    const spec = AnalysisSpecV1.parse({
      v: 1,
      metric: { kind: "sum", col: "valor" },
      compare: { kind: "periods", col: "data_pedido", base: { from: "2026-08-01", to: "2026-09-01" }, current: { from: "2026-09-01", to: "2026-10-01" } },
      explain: { dimensions: ["regiao", "produto"] },
    });
    const { result: r } = await runAnalysis(runner, spec, result.schema, { current: "v_sample" });
    expect(r.kind).toBe("decomposition");
    if (r.kind !== "decomposition") return;
    const pct = Number(r.total.abs) / Number(r.total.base);
    expect(pct).toBeLessThan(-0.08);
    expect(pct).toBeGreaterThan(-0.16);
    expect(r.dims.find((d) => d.col === "regiao")!.items[0]!.key).toBe("Sul");
    expect(r.dims.find((d) => d.col === "produto")!.items[0]!.key).toBe("Monitor");
  });

  it("sales (en, US) e chamados: datas, dinheiro e data-hora reconhecidos", async () => {
    const sales = await load("sales-v2.csv", "en");
    expect(Object.fromEntries(sales.result.decisions.map((d) => [d.name, d.type]))).toMatchObject({ order_date: "date", amount: "decimal", new_customer: "boolean" });
    const tickets = await load("chamados.csv", "pt-BR");
    expect(Object.fromEntries(tickets.result.decisions.map((d) => [d.name, d.type]))).toMatchObject({ aberto_em: "datetime", fechado_em: "datetime", resolvido_primeiro_contato: "boolean", nota_satisfacao: "integer" });
  });
});
