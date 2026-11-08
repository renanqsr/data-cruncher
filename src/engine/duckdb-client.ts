import type { AsyncDuckDB, AsyncDuckDBConnection } from "@duckdb/duckdb-wasm";
import { DUCKDB_EXTENSION_REPOSITORY_PATH, DUCKDB_PUBLIC_BASE } from "./duckdb-version";

/**
 * Cliente do DuckDB-WASM no navegador. Carregado sob demanda (nunca na home), com os arquivos
 * servidos pelo próprio site. Uma única instância por aba; o DuckDB roda no próprio worker dele.
 */
let dbPromise: Promise<AsyncDuckDB> | null = null;

export function getDuckDB(): Promise<AsyncDuckDB> {
  if (!dbPromise) {
    dbPromise = instantiate().catch((error: unknown) => {
      dbPromise = null; // permite tentar de novo depois de uma falha de rede
      throw error;
    });
  }
  return dbPromise;
}

async function instantiate(): Promise<AsyncDuckDB> {
  const duckdb = await import("@duckdb/duckdb-wasm");
  const base = `${window.location.origin}${DUCKDB_PUBLIC_BASE}`;
  const worker = new Worker(`${base}/duckdb-browser-eh.worker.js`);
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
  await db.instantiate(`${base}/duckdb-eh.wasm`);
  return db;
}

/** Abre uma conexão já configurada (repositório de extensões próprio, 1 thread). */
export async function openConnection(): Promise<AsyncDuckDBConnection> {
  const db = await getDuckDB();
  const conn = await db.connect();
  const repo = `${window.location.origin}${DUCKDB_EXTENSION_REPOSITORY_PATH}`;
  await conn.query(`SET custom_extension_repository = '${repo.replace(/'/g, "''")}'`);
  return conn;
}
