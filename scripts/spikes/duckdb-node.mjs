// Prova S2: DuckDB-WASM (build "blocking" para Node) — mesmo binário do navegador.
// Uso: node scripts/spikes/duckdb-node.mjs
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const duckdb = require("@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs");
const dist = path.dirname(require.resolve("@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs"));

const bundles = {
  mvp: { mainModule: path.join(dist, "duckdb-mvp.wasm"), mainWorker: path.join(dist, "duckdb-node-mvp.worker.cjs") },
  eh: { mainModule: path.join(dist, "duckdb-eh.wasm"), mainWorker: path.join(dist, "duckdb-node-eh.worker.cjs") },
};

const logger = new duckdb.VoidLogger();
const db = await duckdb.createDuckDB(bundles, logger, duckdb.NODE_RUNTIME);
await db.instantiate(() => {});
const conn = db.connect();

const show = (sql) => {
  const t = conn.query(sql);
  console.log(`\n> ${sql}`);
  console.table(t.toArray().map((r) => r.toJSON()));
};

show("SELECT version() AS v");
show("SELECT extension_name, loaded, installed, install_mode FROM duckdb_extensions() WHERE extension_name IN ('parquet','json','icu','excel','autocomplete')");
try {
  show("COPY (SELECT 1 AS a, 'x' AS b) TO 'probe.parquet' (FORMAT parquet)");
  show("SELECT * FROM 'probe.parquet'");
} catch (e) {
  console.log("\nPARQUET FALHOU:", e.message);
}
conn.close();
