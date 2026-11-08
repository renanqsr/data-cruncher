"use client";

/* eslint-disable -- página de prova técnica, só em desenvolvimento (fase 0) */
import { useState } from "react";
import { openConnection } from "@/engine/duckdb-client";

type Step = { etapa: string; ms: number; detalhe?: string };

function generateCsv(rows: number): Uint8Array {
  const regioes = ["Sudeste", "Sul", "Nordeste", "Norte", "Centro-Oeste"];
  const cidades = ["São Paulo", "Porto Alegre", "Salvador", "Belém", "Goiânia", "Florianópolis"];
  const produtos = ["Notebook", "Monitor", "Teclado", "Mouse", "Cadeira", "Headset"];
  const status = ["entregue", "cancelado", "devolvido"];
  let seed = 42;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]!;
  const money = (v: number) => {
    const [i, d] = v.toFixed(2).split(".");
    return `R$ ${i!.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${d}`;
  };
  const date = (t: number) => {
    const d = new Date(t);
    return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
  };
  const out: string[] = ["pedido;data_pedido;regiao;cidade;produto;quantidade;valor;status;cliente_novo"];
  const base = Date.UTC(2025, 0, 1);
  for (let i = 1; i <= rows; i++) {
    out.push(
      [`P${i}`, date(base + Math.floor(rnd() * 670) * 86400000), pick(regioes), pick(cidades), pick(produtos), 1 + Math.floor(rnd() * 5), money(10 + rnd() * 9000), pick(status), rnd() > 0.5 ? "sim" : "não"].join(";"),
    );
  }
  const text = out.join("\r\n") + "\r\n";
  // Codifica em Windows-1252 (para estes caracteres, igual ao Latin-1): como o Excel pt-BR salva.
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
  return bytes;
}

export function SpikeRunner() {
  const [steps, setSteps] = useState<Step[]>([]);
  const [result, setResult] = useState<string>("");
  const [running, setRunning] = useState(false);

  async function run(rows: number) {
    setRunning(true);
    setSteps([]);
    setResult("");
    const log: Step[] = [];
    const push = (etapa: string, start: number, detalhe?: string) => {
      log.push({ etapa, ms: Math.round(performance.now() - start), detalhe });
      setSteps([...log]);
      console.log(`[spike] ${etapa}: ${Math.round(performance.now() - start)} ms ${detalhe ?? ""}`);
    };
    try {
      let t = performance.now();
      const bytes = generateCsv(rows);
      push("gerar arquivo", t, `${(bytes.length / 1048576).toFixed(1)} MB`);

      t = performance.now();
      let text: string;
      let encoding = "utf-8";
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        encoding = "windows-1252";
        text = new TextDecoder("windows-1252").decode(bytes);
      }
      push("decodificar", t, `${encoding}, "São Paulo": ${text.includes("São Paulo")}`);

      t = performance.now();
      const conn = await openConnection();
      push("iniciar DuckDB (worker + wasm)", t);

      t = performance.now();
      const { getDuckDB } = await import("@/engine/duckdb-client");
      const db = await getDuckDB();
      await db.registerFileText("input.csv", text);
      await conn.query("CREATE OR REPLACE TABLE raw AS SELECT * FROM read_csv('input.csv', delim=';', header=true, all_varchar=true)");
      push("carregar como texto", t);

      t = performance.now();
      const prof = await conn.query(`SELECT
        count(*) FILTER (WHERE regexp_full_match(trim(valor), '-?(R\\$\\s?)?\\d{1,3}(\\.\\d{3})*(,\\d+)?')) AS valor_br,
        count(*) FILTER (WHERE regexp_full_match(trim(data_pedido), '\\d{1,2}/\\d{1,2}/\\d{4}')) AS data_br,
        count(*) FILTER (WHERE lower(trim(cliente_novo)) IN ('sim','não','nao')) AS simnao,
        count(DISTINCT regiao) AS regioes
        FROM raw`);
      push("perfil (arquivo inteiro)", t, JSON.stringify(prof.toArray()[0]?.toJSON(), (_k, v) => (typeof v === "bigint" ? Number(v) : v)));

      t = performance.now();
      await conn.query(`CREATE OR REPLACE TABLE typed AS SELECT pedido,
        strptime(trim(data_pedido), '%d/%m/%Y')::DATE AS data_pedido, regiao, cidade, produto,
        TRY_CAST(trim(quantidade) AS INTEGER) AS quantidade,
        TRY_CAST(replace(replace(replace(trim(valor), 'R$', ''), '.', ''), ',', '.') AS DECIMAL(18,2)) AS valor,
        status, CASE lower(trim(cliente_novo)) WHEN 'sim' THEN true WHEN 'não' THEN false END AS cliente_novo
        FROM raw`);
      push("normalizar (tipos)", t);

      t = performance.now();
      await conn.query("COPY typed TO 'normalized.parquet' (FORMAT parquet, COMPRESSION zstd)");
      const pq = await db.copyFileToBuffer("normalized.parquet");
      push("gravar Parquet (extensão do próprio site)", t, `${(pq.length / 1048576).toFixed(2)} MB`);

      t = performance.now();
      await conn.query("DROP TABLE raw; DROP TABLE typed;");
      await db.registerFileBuffer("cached.parquet", pq);
      await conn.query("CREATE OR REPLACE VIEW v AS SELECT * FROM 'cached.parquet'");
      push("recarregar do Parquet", t);

      t = performance.now();
      const res = await conn.query(`SELECT regiao, CAST(sum(valor) AS VARCHAR) AS total, count(*) AS linhas FROM v
        WHERE data_pedido >= DATE '2026-01-01' AND data_pedido < DATE '2026-07-01'
        GROUP BY regiao ORDER BY sum(valor) DESC, strip_accents(lower(regiao)), regiao`);
      push("soma agrupada com período", t);
      const rowsOut = res.toArray().map((r) => r.toJSON());
      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      setResult(JSON.stringify({ rows: rowsOut, jsHeapMB: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null }, (_k, v) => (typeof v === "bigint" ? Number(v) : v), 2));
      await conn.close();
    } catch (e) {
      console.error("[spike] FALHOU", e);
      setResult(`FALHOU: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setRunning(false);
    }
  }

  return (
    <main style={{ padding: 24, fontFamily: "system-ui" }}>
      <h1>Prova S1: DuckDB-WASM no navegador</h1>
      <p>
        <button id="run-50k" disabled={running} onClick={() => run(50_000)}>Rodar 50 mil linhas</button>{" "}
        <button id="run-500k" disabled={running} onClick={() => run(500_000)}>Rodar 500 mil linhas</button>
      </p>
      <table id="steps">
        <tbody>
          {steps.map((s) => (
            <tr key={s.etapa}>
              <td>{s.etapa}</td>
              <td style={{ textAlign: "right", padding: "0 12px" }}>{s.ms} ms</td>
              <td>{s.detalhe}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <pre id="result">{result}</pre>
    </main>
  );
}
