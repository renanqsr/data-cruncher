// Versões fixadas do motor. Mudar aqui exige mudar package.json e vendor/duckdb-extensions,
// e o scripts/prepare-duckdb.mjs falha o build se não baterem.
export const DUCKDB_WASM_PACKAGE = "1.32.0";
export const DUCKDB_CORE = "v1.4.3";

/** Caminho público (servido pelo próprio site) dos arquivos do DuckDB-WASM. */
export const DUCKDB_PUBLIC_BASE = `/duckdb/${DUCKDB_WASM_PACKAGE}`;
export const DUCKDB_EXTENSION_REPOSITORY_PATH = `${DUCKDB_PUBLIC_BASE}/ext`;
