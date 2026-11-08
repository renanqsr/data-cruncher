// Prova S1: CSV brasileiro grande (Windows-1252, ";", "R$ 1.234,56", "dd/mm/aaaa", sim/não)
// decodificação -> perfil do arquivo inteiro -> normalização tipada -> Parquet -> análise.
// Uso: node scripts/spikes/ingest-br.mjs [linhas]
import { createRequire } from "node:module";
import path from "node:path";
import { performance } from "node:perf_hooks";

const require = createRequire(import.meta.url);
const duckdb = require("@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs");
const dist = path.dirname(require.resolve("@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs"));

const ROWS = Number(process.argv[2] ?? 500_000);
const t = () => performance.now();
const ms = (a) => `${Math.round(t() - a)} ms`;

// ---------- 1. gerar o arquivo como o Excel pt-BR salvaria ----------
let a = t();
const regioes = ["Sudeste", "Sul", "Nordeste", "Norte", "Centro-Oeste"];
const cidades = ["São Paulo", "Porto Alegre", "Salvador", "Belém", "Goiânia", "Florianópolis"];
const produtos = ["Notebook", "Monitor", "Teclado", "Mouse", "Cadeira", "Headset"];
const status = ["entregue", "cancelado", "devolvido"];
let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const brMoney = (v) => {
  const [int, dec] = v.toFixed(2).split(".");
  return `R$ ${int.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${dec}`;
};
const brDate = (d) => `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
const lines = ["pedido;data_pedido;regiao;cidade;produto;quantidade;valor;status;cliente_novo"];
const base = Date.UTC(2025, 0, 1);
for (let i = 1; i <= ROWS; i++) {
  const d = new Date(base + Math.floor(rnd() * 670) * 86400000);
  lines.push([`P${i}`, brDate(d), pick(regioes), pick(cidades), pick(produtos), 1 + Math.floor(rnd() * 5), brMoney(10 + rnd() * 9000), pick(status), rnd() > 0.5 ? "sim" : "não"].join(";"));
}
const csvText = lines.join("\r\n") + "\r\n";
const bytes = Buffer.from(csvText, "latin1"); // Windows-1252 para estes caracteres
console.log(`arquivo gerado: ${(bytes.length / 1048576).toFixed(1)} MB, ${ROWS} linhas (${ms(a)})`);

// ---------- 2. decodificar como o navegador faria ----------
a = t();
let text;
let encoding = "utf-8";
try {
  text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
} catch {
  encoding = "windows-1252";
  text = new TextDecoder("windows-1252").decode(bytes);
}
console.log(`decodificação: ${encoding}, contém "São Paulo": ${text.includes("São Paulo")} (${ms(a)})`);

// ---------- 3. DuckDB ----------
a = t();
const db = await duckdb.createDuckDB(
  {
    mvp: { mainModule: path.join(dist, "duckdb-mvp.wasm"), mainWorker: path.join(dist, "duckdb-node-mvp.worker.cjs") },
    eh: { mainModule: path.join(dist, "duckdb-eh.wasm"), mainWorker: path.join(dist, "duckdb-node-eh.worker.cjs") },
  },
  new duckdb.VoidLogger(),
  duckdb.NODE_RUNTIME,
);
await db.instantiate(() => {});
const conn = db.connect();
conn.query("SET threads=1");
console.log(`duckdb pronto (${ms(a)})`);

a = t();
db.registerFileText("input.csv", text);
conn.query("CREATE TABLE raw AS SELECT * FROM read_csv('input.csv', delim=';', header=true, all_varchar=true)");
const cols = conn.query("SELECT column_name FROM information_schema.columns WHERE table_name='raw' ORDER BY ordinal_position").toArray().map((r) => r.column_name);
console.log(`carga como texto: ${cols.length} colunas (${ms(a)})`);

// ---------- 4. perfil: uma consulta sobre o arquivo inteiro ----------
a = t();
const patterns = {
  int: String.raw`[+-]?\d+`,
  br_number: String.raw`-?(R\$\s?)?\d{1,3}(\.\d{3})*(,\d+)?|-?(R\$\s?)?\d+(,\d+)?`,
  us_number: String.raw`-?\$?\d{1,3}(,\d{3})*(\.\d+)?|-?\$?\d+(\.\d+)?`,
  br_date: String.raw`\d{1,2}/\d{1,2}/\d{4}`,
  iso_date: String.raw`\d{4}-\d{2}-\d{2}`,
  bool_pt: String.raw`(?i)(sim|não|nao|s|n)`,
};
const q = (c) => `"${c.replace(/"/g, '""')}"`;
const parts = cols.flatMap((c) => [
  `count(${q(c)}) FILTER (WHERE trim(${q(c)}) <> '') AS "${c}__nonempty"`,
  `approx_count_distinct(${q(c)}) AS "${c}__distinct"`,
  ...Object.entries(patterns).map(([k, re]) => `count(*) FILTER (WHERE regexp_full_match(trim(${q(c)}), '${re.replace(/'/g, "''")}')) AS "${c}__${k}"`),
]);
const profile = conn.query(`SELECT ${parts.join(", ")} FROM raw`).toArray()[0].toJSON();
const summary = cols.map((c) => {
  const row = { coluna: c, preenchidos: Number(profile[`${c}__nonempty`]), distintos: Number(profile[`${c}__distinct`]) };
  for (const k of Object.keys(patterns)) row[k] = Number(profile[`${c}__${k}`]);
  return row;
});
console.log(`perfil do arquivo inteiro (${ms(a)})`);
console.table(summary);

// ---------- 5. normalização tipada (o SQL que seria gerado pela decisão) ----------
a = t();
conn.query(`CREATE TABLE typed AS SELECT
  pedido,
  strptime(trim(data_pedido), '%d/%m/%Y')::DATE AS data_pedido,
  regiao, cidade, produto,
  TRY_CAST(trim(quantidade) AS INTEGER) AS quantidade,
  TRY_CAST(replace(replace(replace(trim(valor), 'R$', ''), '.', ''), ',', '.') AS DECIMAL(18,2)) AS valor,
  status,
  CASE lower(trim(cliente_novo)) WHEN 'sim' THEN true WHEN 'não' THEN false WHEN 'nao' THEN false END AS cliente_novo
FROM raw`);
const fails = conn.query("SELECT count(*) FILTER (WHERE valor IS NULL) AS valor_falhou, count(*) FILTER (WHERE data_pedido IS NULL) AS data_falhou FROM typed").toArray()[0].toJSON();
console.log(`normalização: ${JSON.stringify(fails, (k, v) => (typeof v === "bigint" ? Number(v) : v))} (${ms(a)})`);

// ---------- 6. Parquet ----------
a = t();
conn.query("COPY typed TO 'normalized.parquet' (FORMAT parquet, COMPRESSION zstd)");
const pq = db.copyFileToBuffer("normalized.parquet");
console.log(`parquet: ${(pq.length / 1048576).toFixed(1)} MB (${ms(a)})`);

// ---------- 7. recarregar do "cache" e analisar ----------
a = t();
db.registerFileBuffer("cached.parquet", pq);
conn.query("CREATE OR REPLACE VIEW v AS SELECT * FROM 'cached.parquet'");
console.log(`recarga do parquet (${ms(a)})`);

a = t();
const res = conn.query(`SELECT regiao, sum(valor) AS total, count(*) AS linhas FROM v
  WHERE data_pedido >= DATE '2026-01-01' AND data_pedido < DATE '2026-07-01'
  GROUP BY regiao ORDER BY total DESC, strip_accents(lower(regiao)), regiao`);
const elapsed = ms(a);
console.table(res.toArray().map((r) => ({ regiao: r.regiao, total: String(r.total), linhas: Number(r.linhas) })));
console.log(`soma agrupada com filtro de período: ${elapsed}`);
console.log(`memória do processo (rss): ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB`);
conn.close();
