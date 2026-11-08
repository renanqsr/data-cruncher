import { beforeAll, describe, expect, it } from "vitest";
import { decodeBytes } from "@/core/ingest/decode";
import { ingestCsvText, type IngestResult } from "@/engine/ingest";
import type { DuckRunner } from "@/engine/runner";
import { nodeRunner } from "../helpers/duckdb-node";

let runner: DuckRunner;
beforeAll(async () => {
  runner = await nodeRunner();
}, 60_000);

const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);
const col = (r: IngestResult, name: string) => r.schema.columns.find((c) => c.name === name)!;
const dec = (r: IngestResult, name: string) => r.decisions.find((d) => d.name === name)!;

async function ingest(text: string, locale: "pt-BR" | "en" = "pt-BR", overrides?: Parameters<typeof ingestCsvText>[1]["overrides"]) {
  return ingestCsvText(runner, { text, datasetName: "Teste", hints: { locale }, overrides });
}

describe("leitura de CSV brasileiro (BUG-01, BUG-02)", () => {
  it("Windows-1252 com ;, R$ 1.234,56, dd/mm/aaaa, sim/não e %", async () => {
    const csv = [
      "pedido;data_pedido;regiao;valor;desconto;cliente_novo;quantidade",
      "P1;05/10/2026;São Paulo;R$ 1.234,56;10%;sim;2",
      "P2;31/12/2025;Goiânia;R$ 99,90;12,5%;não;1",
      "P3;01/02/2026;Belém;-R$ 10,00;0%;Sim;3",
      "P4;15/07/2026;Sul;(R$ 2.000,00);5%;NÃO;10",
    ].join("\r\n");
    const { text } = decodeBytes(latin1(csv));
    const r = await ingest(text);

    expect(r.rowCount).toBe(4);
    expect(dec(r, "valor")).toMatchObject({ type: "decimal", numberLocale: "br", unit: "BRL", ambiguous: false });
    expect(dec(r, "data_pedido")).toMatchObject({ type: "date", dateOrder: "dmy" });
    expect(dec(r, "cliente_novo").type).toBe("boolean");
    expect(dec(r, "desconto")).toMatchObject({ type: "decimal", unit: "percent" });
    expect(dec(r, "quantidade").type).toBe("integer");
    expect(col(r, "valor").min).toBe("-2000.00");
    expect(col(r, "valor").max).toBe("1234.56");
    expect(col(r, "data_pedido").min).toBe("2025-12-31");
    expect(col(r, "desconto").max).toBe("0.1250");
    expect(col(r, "regiao").topValues?.map((t) => t.value)).toContain("São Paulo");

    const sum = (await runner.query(`SELECT CAST(sum(valor) AS VARCHAR) AS s FROM read_parquet('chk.parquet')`).catch(() => null));
    expect(sum).toBeNull(); // o Parquet não fica registrado: quem guarda é o chamador
    await runner.registerBuffer("chk.parquet", r.parquet);
    const [row] = await runner.query(`SELECT CAST(sum(valor) AS VARCHAR) AS s, count(*) FILTER (WHERE cliente_novo) AS novos FROM read_parquet('chk.parquet')`);
    expect(row).toEqual({ s: "-675.54", novos: 2 });
    await runner.dropFile("chk.parquet");
  });

  it("CSV americano: 1,234.56, MM/DD/YYYY, yes/no", async () => {
    const r = await ingest(["id,amount,order_date,new", "1,\"$1,234.56\",10/31/2026,yes", "2,$7.99,01/02/2026,no"].join("\n"), "en");
    expect(dec(r, "amount")).toMatchObject({ type: "decimal", numberLocale: "us", unit: "USD" });
    expect(dec(r, "order_date")).toMatchObject({ type: "date", dateOrder: "mdy", ambiguous: false });
    expect(col(r, "amount").max).toBe("1234.56");
  });

  it("data 01/02/2026 sem dia > 12 é ambígua: segue o idioma e pede revisão", async () => {
    const r = await ingest("data;v\n01/02/2026;1\n03/04/2026;2\n");
    expect(dec(r, "data")).toMatchObject({ type: "date", dateOrder: "dmy", ambiguous: true });
    const fixed = await ingest("data;v\n01/02/2026;1\n03/04/2026;2\n", "pt-BR", { data: { dateOrder: "mdy" } });
    expect(col(fixed, "data").min).toBe("2026-01-02");
    expect(dec(fixed, "data").ambiguous).toBe(false);
  });

  it("CEP/códigos com zero à esquerda continuam texto", async () => {
    const r = await ingest("cep;cidade\n01310100;São Paulo\n04538132;São Paulo\n");
    expect(dec(r, "cep").type).toBe("text");
  });

  it("tokens de vazio do Excel viram vazio, não texto", async () => {
    const r = await ingest("valor;obs\n1.234,56;a\n-;b\n#N/D;c\n10,00;d\n");
    expect(dec(r, "valor").type).toBe("decimal");
    expect(col(r, "valor").nullCount).toBe(2);
  });

  it("coluna com muitos valores inválidos volta para texto e avisa", async () => {
    const rows = ["valor;x", ...Array.from({ length: 50 }, (_, i) => `${i},5;a`), "abc;b", "def;c"];
    const r = await ingest(rows.join("\n"));
    expect(dec(r, "valor").type).toBe("text");
  });

  it("qualidade: espaços nas pontas, maiúsculas diferentes e linhas duplicadas (BUG-16)", async () => {
    const r = await ingest("regiao;v\nSul;1\nSul ;1\nsul;2\nNorte;3\nNorte;3\n");
    const codes = r.quality.issues.map((i) => i.code);
    expect(codes).toContain("untrimmed");
    expect(codes).toContain("case_variants");
    expect(codes).toContain("duplicate_rows");
    // espaços nas pontas são removidos na normalização
    expect(col(r, "regiao").topValues?.map((t) => t.value)).not.toContain("Sul ");
  });

  it("linha de título acima do cabeçalho (exportação de ERP)", async () => {
    const r = await ingest("Relatório de vendas - Outubro;;\n\npedido;valor;regiao\nP1;10,00;Sul\nP2;20,50;Norte\nP3;5,25;Sul\n");
    expect(r.preview.columns).toEqual(["pedido", "valor", "regiao"]);
    expect(dec(r, "valor").type).toBe("decimal");
  });
});
