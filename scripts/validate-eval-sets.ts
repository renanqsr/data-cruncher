// Valida os conjuntos de avaliação SEM imprimir as perguntas (mantém h1/h2 cegos).
// Uso: npx tsx scripts/validate-eval-sets.ts [h1|h2|dev ...]
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { parseAnalysisSpec } from "../src/core/spec/analysis-spec";

const sets = process.argv.slice(2).length ? process.argv.slice(2) : ["dev", "h1", "h2"];
const datasets = new Set(["vendas", "chamados", "sales", "support-tickets"]);
let failed = false;

for (const name of sets) {
  const file = `tests/interpreter/${name}.json`;
  if (!existsSync(file)) {
    console.log(`${name}: (não existe)`);
    continue;
  }
  const raw = readFileSync(file);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- validação estrutural de JSON externo
  const cases = JSON.parse(raw.toString("utf8")) as Array<Record<string, any>>;
  const errors: string[] = [];
  const ids = new Set<string>();
  const byOutcome: Record<string, number> = {};
  const byLang: Record<string, number> = {};
  const byCategory: Record<string, number> = {};
  for (const c of cases) {
    if (ids.has(c.id)) errors.push(`${c.id}: id repetido`);
    ids.add(c.id);
    if (!["pt", "en"].includes(c.lang)) errors.push(`${c.id}: lang inválido`);
    if (!datasets.has(c.dataset)) errors.push(`${c.id}: dataset inválido`);
    if (typeof c.question !== "string" || c.question.trim().length < 3) errors.push(`${c.id}: pergunta vazia`);
    const outcome = c.expect?.outcome;
    byOutcome[outcome] = (byOutcome[outcome] ?? 0) + 1;
    byLang[c.lang] = (byLang[c.lang] ?? 0) + 1;
    byCategory[c.category ?? "?"] = (byCategory[c.category ?? "?"] ?? 0) + 1;
    if (outcome === "answer") {
      for (const s of [c.expect.spec, ...(c.expect.accept ?? [])]) {
        const r = parseAnalysisSpec(s);
        if (!r.success) errors.push(`${c.id}: spec inválido (${r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")})`);
      }
    } else if (outcome === "clarify") {
      if (!["periods", "column", "value", "metric"].includes(c.expect.missing)) errors.push(`${c.id}: missing inválido`);
    } else if (outcome === "refuse") {
      if (!["forecast", "causal", "out_of_scope", "no_such_data"].includes(c.expect.reason)) errors.push(`${c.id}: reason inválido`);
    } else errors.push(`${c.id}: outcome inválido`);
  }
  const hash = createHash("sha256").update(raw).digest("hex");
  console.log(`\n${name}: ${cases.length} casos · sha256 ${hash}`);
  console.log(`  idiomas: ${JSON.stringify(byLang)} · resultados: ${JSON.stringify(byOutcome)}`);
  console.log(`  categorias: ${JSON.stringify(byCategory)}`);
  if (errors.length) {
    failed = true;
    // Mostra só ids e o motivo estrutural, nunca o texto da pergunta.
    console.log(`  ✗ ${errors.length} erro(s):\n   - ${errors.join("\n   - ")}`);
  } else console.log("  ✓ válido");
}
process.exit(failed ? 1 : 0);
