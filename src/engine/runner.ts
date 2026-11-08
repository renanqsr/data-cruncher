/**
 * Interface mínima do DuckDB usada pelo motor. Implementada pelo DuckDB-WASM no navegador
 * (engine/duckdb-client.ts) e pelo build "blocking" para Node nos testes — o mesmo binário.
 */
export interface DuckRunner {
  /** Executa SQL e devolve as linhas como objetos simples (BIGINT vem como bigint). */
  query(sql: string): Promise<Record<string, unknown>[]>;
  /** Executa SQL com parâmetros posicionais ($1, $2...) via prepared statement. */
  queryParams(sql: string, params: unknown[]): Promise<Record<string, unknown>[]>;
  registerText(name: string, text: string): Promise<void>;
  registerBuffer(name: string, bytes: Uint8Array): Promise<void>;
  readFile(name: string): Promise<Uint8Array>;
  dropFile(name: string): Promise<void>;
  /** Versão do DuckDB (vai para a proveniência). */
  readonly version: string;
}

/** Converte valores do Arrow para JSON simples (bigint → number quando seguro, senão texto). */
export function plain(value: unknown): unknown {
  if (typeof value === "bigint") {
    return value <= BigInt(Number.MAX_SAFE_INTEGER) && value >= BigInt(Number.MIN_SAFE_INTEGER) ? Number(value) : value.toString();
  }
  if (value instanceof Date) return value.toISOString();
  return value;
}

export function plainRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) out[k] = plain(v);
  return out;
}
