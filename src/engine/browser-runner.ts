import type { AsyncDuckDBConnection } from "@duckdb/duckdb-wasm";
import { getDuckDB, openConnection } from "./duckdb-client";
import { plainRow, type DuckRunner } from "./runner";

let runnerPromise: Promise<DuckRunner> | null = null;

/** O DuckDB do navegador com a interface usada pelo motor (a mesma dos testes em Node). */
export function getBrowserRunner(): Promise<DuckRunner> {
  if (!runnerPromise) runnerPromise = create().catch((e) => {
    runnerPromise = null;
    throw e;
  });
  return runnerPromise;
}

async function create(): Promise<DuckRunner> {
  const db = await getDuckDB();
  const conn: AsyncDuckDBConnection = await openConnection();
  const version = String((await conn.query("SELECT version() AS v")).toArray()[0]?.toJSON().v ?? "");
  return {
    version,
    async query(sql) {
      return (await conn.query(sql)).toArray().map((r) => plainRow(r.toJSON()));
    },
    async queryParams(sql, params) {
      const stmt = await conn.prepare(sql);
      try {
        return (await stmt.query(...params)).toArray().map((r) => plainRow(r.toJSON()));
      } finally {
        await stmt.close();
      }
    },
    async registerText(name, text) {
      await db.registerFileText(name, text);
    },
    async registerBuffer(name, bytes) {
      await db.registerFileBuffer(name, bytes);
    },
    async readFile(name) {
      return db.copyFileToBuffer(name);
    },
    async dropFile(name) {
      // Arquivo já ausente não é erro: o objetivo (não estar registrado) foi atingido.
      await db.dropFile(name).catch((error: unknown) => console.warn("dropFile", name, error));
    },
  };
}

/** Pré-carrega o motor quando o navegador estiver ocioso (depois do login), sem atrapalhar a tela. */
export function prefetchEngine() {
  if (typeof window === "undefined") return;
  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 1500));
  // Falha aqui não é mostrada: a tela que precisar do motor tenta de novo e mostra o erro.
  idle(() => void getBrowserRunner().catch((error: unknown) => console.warn("prefetchEngine", error)));
}
