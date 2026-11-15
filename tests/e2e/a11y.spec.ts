import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { demoWithSamples } from "./helpers";

// Acessibilidade automática (WCAG 2.1 AA) nas telas principais, no claro e no escuro.
async function audit(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(300);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).exclude("nextjs-portal").analyze();
    const problems = result.violations.map((v) => `${name} [${scheme}] ${v.id}: ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
    expect(problems, problems.join("\n")).toEqual([]);
  }
}

test("telas públicas e do app passam no axe", async ({ page }) => {
  test.setTimeout(300_000);
  for (const path of ["/", "/login", "/signup", "/forgot-password", "/terms", "/privacy"]) {
    await page.goto(path);
    await audit(page, path);
  }
  await demoWithSamples(page);
  await audit(page, "/app");
  const appUrl = page.url();
  await page.getByRole("button", { name: "Por que as vendas caíram em setembro de 2026?" }).click();
  await page.getByRole("button", { name: "Calcular", exact: true }).click();
  await expect(page.getByText("Evidência 1").first()).toBeVisible({ timeout: 90_000 });
  await audit(page, "/app/questions");
  await page.goto(appUrl);
  await page.goto("/app/data");
  await audit(page, "/app/data");
  await page.getByRole("link", { name: "Vendas (exemplo)" }).click();
  await expect(page.getByRole("heading", { name: "Vendas (exemplo)" })).toBeVisible();
  await audit(page, "/app/data/[id]");
  await page.goto("/app/account");
  await audit(page, "/app/account");
  await page.goto("/app/reports");
  await audit(page, "/app/reports");
});
