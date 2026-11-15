// Verificação completa antes de considerar uma etapa pronta: npm run verify
// typecheck → lint → testes unitários → avaliação do interpretador → build → orçamento de tamanho.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const steps = [
  ["typecheck", "npm run typecheck"],
  ["lint", "npm run lint"],
  ["testes", "npm test"],
  ...(existsSync("scripts/eval-interpreter.ts") ? [["eval do interpretador", "npx tsx scripts/eval-interpreter.ts --check"]] : []),
  ["build", "npm run build"],
  ["orçamento de tamanho", "node scripts/check-bundle.mjs"],
];

const results = [];
for (const [name, cmd] of steps) {
  const start = Date.now();
  console.log(`\n▶ ${name}: ${cmd}`);
  const { status } = spawnSync(cmd, { stdio: "inherit", shell: true });
  results.push({ etapa: name, ok: status === 0, segundos: Math.round((Date.now() - start) / 1000) });
  if (status !== 0) break;
}
console.table(results);
const failed = results.find((r) => !r.ok) || results.length < steps.length;
console.log(failed ? "\n✗ verify falhou" : "\n✓ verify passou");
process.exit(failed ? 1 : 0);
