// Copia os arquivos do DuckDB-WASM para public/duckdb/<versão>/ (fora do Git), junto com a
// extensão Parquet versionada em vendor/. Assim o motor é servido pelo próprio site:
// sem CDN externo, CSP com 'self' e build/Docker sem depender de internet.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const versionFile = readFileSync(path.join(root, "src/engine/duckdb-version.ts"), "utf8");
const pkgVersion = versionFile.match(/DUCKDB_WASM_PACKAGE = "([^"]+)"/)?.[1];
const coreVersion = versionFile.match(/DUCKDB_CORE = "([^"]+)"/)?.[1];

const pkgDir = path.join(root, "node_modules/@duckdb/duckdb-wasm");
const installed = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8")).version;
if (installed !== pkgVersion) {
  console.error(`[prepare-duckdb] versão instalada ${installed} ≠ fixada ${pkgVersion} (src/engine/duckdb-version.ts)`);
  process.exit(1);
}

// sha256 da extensão oficial (assinada) baixada de extensions.duckdb.org/v1.4.3/wasm_eh/
const EXTENSIONS = {
  "parquet.duckdb_extension.wasm": "22765c8f7dc741cda2b571a66ac7bb355295d7d69a6c37e5315b265672984f55",
};

const outDir = path.join(root, "public/duckdb", pkgVersion);
const extOut = path.join(outDir, "ext", coreVersion, "wasm_eh");
mkdirSync(extOut, { recursive: true });

const copyIfChanged = (from, to) => {
  if (existsSync(to) && statSync(to).size === statSync(from).size) return false;
  copyFileSync(from, to);
  return true;
};

let copied = 0;
for (const file of ["duckdb-eh.wasm", "duckdb-browser-eh.worker.js"]) {
  if (copyIfChanged(path.join(pkgDir, "dist", file), path.join(outDir, file))) copied++;
}
for (const [file, expected] of Object.entries(EXTENSIONS)) {
  const from = path.join(root, "vendor/duckdb-extensions", coreVersion, "wasm_eh", file);
  const actual = createHash("sha256").update(readFileSync(from)).digest("hex");
  if (actual !== expected) {
    console.error(`[prepare-duckdb] hash inesperado em ${file}: ${actual}`);
    process.exit(1);
  }
  if (copyIfChanged(from, path.join(extOut, file))) copied++;
}
console.log(`[prepare-duckdb] DuckDB-WASM ${pkgVersion} (core ${coreVersion}) pronto em public/duckdb (${copied} arquivo(s) copiado(s))`);
