// DuckDB-WASM em Node (build "blocking") para os testes: mesmo motor do navegador.
import { rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { DuckRunner } from "@/engine/runner";
import { plainRow } from "@/engine/runner";

const require = createRequire(import.meta.url);

type BlockingConnection = {
  query: (sql: string) => { toArray: () => Array<{ toJSON: () => Record<string, unknown> }> };
  prepare: (sql: string) => { query: (...params: unknown[]) => { toArray: () => Array<{ toJSON: () => Record<string, unknown> }> }; close: () => void };
  close: () => void;
};

let shared: Promise<DuckRunner> | null = null;

export function nodeRunner(): Promise<DuckRunner> {
  if (!shared) shared = create();
  return shared;
}

async function create(): Promise<DuckRunner> {
  const duckdb = require("@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs");
  const dist = path.dirname(require.resolve("@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs"));
  const db = await duckdb.createDuckDB(
    {
      mvp: { mainModule: path.join(dist, "duckdb-mvp.wasm"), mainWorker: path.join(dist, "duckdb-node-mvp.worker.cjs") },
      eh: { mainModule: path.join(dist, "duckdb-eh.wasm"), mainWorker: path.join(dist, "duckdb-node-eh.worker.cjs") },
    },
    new duckdb.VoidLogger(),
    duckdb.NODE_RUNTIME,
  );
  await db.instantiate(() => {});
  const conn: BlockingConnection = db.connect();
  conn.query("SET threads=1");
  // Nos testes a extensão Parquet vem do repositório oficial (precisa de internet). Apontar o
  // repositório para uma pasta local trava no Node; no navegador ele é servido por HTTP pelo site.
  const version = String(conn.query("SELECT version() AS v").toArray()[0]!.toJSON().v);

  return {
    version,
    async query(sql) {
      return conn.query(sql).toArray().map((r) => plainRow(r.toJSON()));
    },
    async queryParams(sql, params) {
      const stmt = conn.prepare(sql);
      try {
        return stmt.query(...params).toArray().map((r) => plainRow(r.toJSON()));
      } finally {
        stmt.close();
      }
    },
    async registerText(name, text) {
      db.registerFileText(name, text);
    },
    async registerBuffer(name, bytes) {
      db.registerFileBuffer(name, bytes);
    },
    async readFile(name) {
      return db.copyFileToBuffer(name);
    },
    async dropFile(name) {
      try {
        db.dropFile(name);
      } catch {
        // arquivo já removido: nada a fazer
      }
      // No Node, COPY TO grava de verdade na pasta atual: apaga o Parquet temporário da leitura.
      if (/^norm_[0-9a-f]{8}\.parquet$/.test(name)) rmSync(name, { force: true });
    },
  };
}
