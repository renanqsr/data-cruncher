import { expect, test } from "@playwright/test";

// Demo → dados de exemplo → lista e detalhe do arquivo (fase 3).
test("demo carrega os exemplos e mostra o arquivo com versões", async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("/login");
  await page.getByRole("button", { name: "Experimentar sem cadastro" }).click();
  await page.waitForURL(/\/app/);
  await page.getByRole("button", { name: "Usar dados de exemplo" }).click();
  await page.waitForURL(/\/app\?dataset=/, { timeout: 150_000 });
  await expect(page.getByRole("heading", { name: "O que você quer descobrir?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Por que as vendas caíram em setembro de 2026?" })).toBeVisible();

  await page.goto("/app/data");
  await expect(page.getByRole("link", { name: "Vendas (exemplo)" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Chamados de suporte (exemplo)" })).toBeVisible();
  await page.getByRole("link", { name: "Vendas (exemplo)" }).click();
  await expect(page.getByRole("heading", { name: "Vendas (exemplo)" })).toBeVisible();
  await expect(page.getByText("versão 2").first()).toBeVisible();
  await expect(page.getByRole("cell", { name: "data_pedido" })).toBeVisible();
  expect(errors.filter((e) => !/favicon|Download the React DevTools/.test(e))).toEqual([]);
});
