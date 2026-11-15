// Orçamento de tamanho (rodado pelo verify depois do build): bibliotecas pesadas só podem
// chegar sob demanda, nunca no carregamento inicial de uma página.
//   - leitor de Excel (SheetJS)       → só quando alguém envia .xlsx
//   - gerador de PDF (@react-pdf)     → só quando alguém pede o PDF
// E nenhuma página pode carregar mais que MAX_KB de JavaScript próprio no início.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const MAX_KB = 900;
const HEAVY = [
  ["SheetJS", /SheetJS|xlsx\.full|XLSX\.version/],
  ["@react-pdf", /react-pdf|yoga-layout|yoga\.wasm/],
];

const chunksDir = ".next/static/chunks";
const heavyChunks = new Map();
for (const file of readdirSync(chunksDir).filter((f) => f.endsWith(".js"))) {
  const text = readFileSync(path.join(chunksDir, file), "utf8");
  for (const [name, re] of HEAVY) if (re.test(text)) heavyChunks.set(file, name);
}

function manifests(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return manifests(full);
    return entry === "page_client-reference-manifest.js" ? [full] : [];
  });
}

const problems = [];
const report = [];
for (const manifest of manifests(".next/server/app")) {
  const route = "/" + path.relative(".next/server/app", path.dirname(manifest)).replace(/\\/g, "/");
  const text = readFileSync(manifest, "utf8");
  // Chunks citados no manifesto da página = o que ela carrega no início.
  const chunks = [...new Set([...text.matchAll(/static\/chunks\/([\w.-]+\.js)/g)].map((m) => m[1]))];
  let bytes = 0;
  for (const c of chunks) {
    try {
      bytes += statSync(path.join(chunksDir, c)).size;
    } catch {
      // chunk citado mas inexistente: não conta no tamanho (não é carregado)
      continue;
    }
    if (heavyChunks.has(c)) problems.push(`${route}: carrega ${heavyChunks.get(c)} no início (${c})`);
  }
  const kb = Math.round(bytes / 1024);
  report.push({ rota: route, kb });
  if (kb > MAX_KB) problems.push(`${route}: ${kb} KB de JavaScript inicial (limite ${MAX_KB} KB)`);
}

console.table(report.sort((a, b) => b.kb - a.kb).slice(0, 8));
if (problems.length) {
  console.error("✗ orçamento de tamanho estourado:\n  " + problems.join("\n  "));
  process.exit(1);
}
console.log(`✓ orçamento de tamanho ok (nenhuma página acima de ${MAX_KB} KB; Excel e PDF só sob demanda)`);
