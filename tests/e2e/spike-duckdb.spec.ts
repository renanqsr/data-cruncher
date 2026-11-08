import { expect, test } from "@playwright/test";

// Prova S1 no navegador (fase 0): DuckDB-WASM em worker, sob CSP estrita, com a extensão
// Parquet servida pelo próprio site. Só roda com SPIKE=1 (a página só existe em dev).
test.skip(!process.env.SPIKE, "prova técnica: rode com SPIKE=1");

for (const rows of [50_000, 500_000]) {
  test(`DuckDB no navegador com ${rows} linhas`, async ({ page, browserName }) => {
    test.setTimeout(240_000);
    const cspViolations: string[] = [];
    const logs: string[] = [];
    page.on("console", (msg) => {
      const text = msg.text();
      if (/Content Security Policy|Refused to/i.test(text)) cspViolations.push(text);
      if (text.startsWith("[spike]")) logs.push(text);
    });

    await page.goto("/dev/duckdb");
    await page.click(rows === 50_000 ? "#run-50k" : "#run-500k");
    await expect(page.locator("#result")).not.toBeEmpty({ timeout: 220_000 });

    const result = await page.locator("#result").innerText();
    console.log(`\n=== ${browserName} · ${rows} linhas ===\n${logs.join("\n")}\n${result.slice(0, 400)}`);
    expect(result).not.toContain("FALHOU");
    expect(cspViolations, cspViolations.join("\n")).toHaveLength(0);
  });
}
