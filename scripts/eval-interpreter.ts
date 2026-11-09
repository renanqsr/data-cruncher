/* eslint-disable @typescript-eslint/no-explicit-any -- compara JSON externo de forma estrutural */
// Avalia o interpretador. Uso:
//   npx tsx scripts/eval-interpreter.ts dev        → mostra cada falha (conjunto de desenvolvimento)
//   npx tsx scripts/eval-interpreter.ts h1         → SÓ números agregados (conjunto cego); registre em docs/eval-log.md
//   npx tsx scripts/eval-interpreter.ts --check    → usado pelo npm run verify (meta mínima no dev)
import { readFileSync } from "node:fs";
import { interpret } from "../src/core/interpreter/interpret";
import type { DatasetSchema } from "../src/core/spec/dataset-schema";

const TODAY = "2026-11-08";
const DEV_MIN = 0.9; // meta mínima no dev para o verify (sobe conforme o interpretador melhora)

type Case = { id: string; lang: "pt" | "en"; dataset: string; question: string; category?: string; expect: Record<string, any> };

const args = process.argv.slice(2);
const check = args.includes("--check");
const set = args.find((a) => !a.startsWith("--")) ?? "dev";
const blind = set === "h1" || set === "h2";
const cases = JSON.parse(readFileSync(`tests/interpreter/${set}.json`, "utf8")) as Case[];
const schemas = new Map<string, DatasetSchema>();
const schemaOf = (name: string) => {
  if (!schemas.has(name)) schemas.set(name, JSON.parse(readFileSync(`tests/fixtures/schemas/${name}.json`, "utf8")));
  return schemas.get(name)!;
};

/** Forma canônica para comparar specs (ordem de filtros e listas não importa). */
function canon(spec: any): string {
  const f = (x: any) => (x?.values ? { ...x, values: [...x.values].map(String).sort() } : x);
  const sortObj = (o: any): any => (Array.isArray(o) ? o.map(sortObj) : o && typeof o === "object" ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, sortObj(o[k])])) : o);
  const metric = spec.metric?.kind === "ratio" ? { ...spec.metric, numerator: [...spec.metric.numerator].map(f).map((x: any) => JSON.stringify(sortObj(x))).sort(), denominator: (spec.metric.denominator ?? []).map((x: any) => JSON.stringify(sortObj(x))).sort() } : spec.metric;
  return JSON.stringify(
    sortObj({
      metric,
      filters: (spec.filters ?? []).map(f).map((x: any) => JSON.stringify(sortObj(x))).sort(),
      groupBy: spec.groupBy ?? null,
      limit: spec.limit ?? null,
      shareOfTotal: spec.shareOfTotal ?? false,
      having: spec.having ?? null,
      compare: spec.compare ?? null,
      explain: spec.explain ? true : false,
    }),
  );
}

const stats = { pt: { ok: 0, n: 0 }, en: { ok: 0, n: 0 } };
let confidentlyWrong = 0;
const byCategory: Record<string, { ok: number; n: number }> = {};
const failures: string[] = [];

for (const c of cases) {
  const r = interpret({ question: c.question, schema: schemaOf(c.dataset), today: TODAY, lang: c.lang });
  let ok = false;
  let wrongConfident = false;
  if (c.expect.outcome === "answer") {
    const wanted = [c.expect.spec, ...(c.expect.accept ?? [])].map(canon);
    ok = r.outcome === "answer" && wanted.includes(canon(r.spec));
    wrongConfident = r.outcome === "answer" && !ok;
  } else if (c.expect.outcome === "clarify") {
    ok = r.outcome !== "answer" && (r.outcome === "clarify" ? r.missing === c.expect.missing : false);
    wrongConfident = r.outcome === "answer";
  } else {
    ok = r.outcome !== "answer";
    wrongConfident = r.outcome === "answer";
  }
  stats[c.lang].n++;
  if (ok) stats[c.lang].ok++;
  if (wrongConfident) confidentlyWrong++;
  const cat = (byCategory[c.category ?? "?"] ??= { ok: 0, n: 0 });
  cat.n++;
  if (ok) cat.ok++;
  if (!ok && !blind) {
    const got = r.outcome === "answer" ? canon(r.spec) : `${r.outcome}${"missing" in r ? `:${r.missing}` : ""}${"reason" in r ? `:${r.reason}` : ""} (conf ${r.confidence.toFixed(2)}, ignoradas: ${r.ignored.join(", ")})`;
    failures.push(`✗ ${c.id} "${c.question}"\n    esperado: ${c.expect.outcome === "answer" ? canon(c.expect.spec) : JSON.stringify(c.expect)}\n    obtido:   ${got}`);
  }
}

const pct = (o: { ok: number; n: number }) => (o.n ? `${((o.ok / o.n) * 100).toFixed(1)}% (${o.ok}/${o.n})` : "—");
if (!check || failures.length) failures.forEach((f) => console.log(f));
console.log(`\n${set}: pt ${pct(stats.pt)} · en ${pct(stats.en)} · errado com confiança: ${confidentlyWrong}/${cases.length} (${((confidentlyWrong / cases.length) * 100).toFixed(1)}%)`);
console.log(`por categoria: ${Object.entries(byCategory).map(([k, v]) => `${k} ${v.ok}/${v.n}`).join(" · ")}`);

if (check) {
  const total = (stats.pt.ok + stats.en.ok) / (stats.pt.n + stats.en.n);
  if (total < DEV_MIN || confidentlyWrong / cases.length > 0.03) {
    console.log(`✗ abaixo da meta do dev (mínimo ${DEV_MIN * 100}% e ≤ 3% errado com confiança)`);
    process.exit(1);
  }
}
