// Trava antes de publicar: simula o envio para a Vercel (não envia nada) e falha se for subir
// segredo, arquivo fora do Git ou se faltar código do app. Uso: npm run deploy:check
import { execSync } from "node:child_process";

const run = (cmd) => execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });

/** Decide a partir das listas de nomes (puro, para ser testado sem rede). */
export function problemsIn(sent, tracked) {
  const git = new Set(tracked);
  const out = [];
  for (const f of sent) {
    const name = f.split("/").pop();
    if ((/^\.env(\.|$)/.test(name) && f !== ".env.example") || /\.(pem|key)$/.test(name) || /(^|\/)docker\.env$/.test(f)) out.push(`segredo: ${f}`);
    else if (!git.has(f) && f !== ".vercelignore") out.push(`fora do Git: ${f}`);
  }
  const list = new Set(sent);
  const needed = tracked.filter((f) => /^(src|messages|vendor|public)\//.test(f) || ["package.json", "package-lock.json", "next.config.ts", "vercel.json", "scripts/prepare-duckdb.mjs"].includes(f));
  for (const f of needed) if (!list.has(f)) out.push(`falta no envio: ${f}`);
  if (!sent.length) out.push("a simulação não listou nenhum arquivo");
  return out;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/check-deploy.mjs")) {
  let sent;
  try {
    const raw = run("npx --yes vercel@latest deploy --dry --json");
    sent = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)).files.map((f) => f.path.replace(/\\/g, "/"));
  } catch (error) {
    // Sem simulação não há garantia: na dúvida, não publica.
    console.error("✗ não consegui simular o envio; não publique.", error.message);
    process.exit(1);
  }
  const problems = problemsIn(sent, run("git ls-files").split(/\r?\n/).filter(Boolean));
  if (problems.length) {
    console.error("✗ não publique:\n  " + problems.join("\n  "));
    process.exit(1);
  }
  console.log(`✓ ${sent.length} arquivos, nenhum segredo e nada fora do Git`);
}
