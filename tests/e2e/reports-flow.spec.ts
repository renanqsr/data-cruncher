import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { signUpAndConfirm } from "./helpers";

// Jornada completa com conta: exemplos → pergunta → conclusão → publicar → HTML/PDF →
// link público deslogado (pt e en) → apagar a origem → aviso → desligar o link.
test("publicar relatório, compartilhar, exportar e avisar quando a origem é apagada", async ({ page, browser }) => {
  test.setTimeout(480_000);
  await signUpAndConfirm(page);
  await page.getByRole("button", { name: "Usar dados de exemplo" }).click();
  await page.waitForURL(/\/app\?dataset=/, { timeout: 150_000 });
  await page.getByRole("button", { name: "Qual região vendeu mais em setembro de 2026?" }).click();
  await page.getByRole("button", { name: "Calcular", exact: true }).click();
  await expect(page.getByText("Evidência 1").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByLabel("Conclusão 1")).toHaveValue(/lidera/);

  await page.getByRole("button", { name: "Publicar relatório" }).click();
  await page.waitForURL(/\/app\/reports\//);
  await expect(page.getByRole("heading", { name: "Conclusões" })).toBeVisible();

  const [html] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Baixar HTML" }).click()]);
  const htmlText = readFileSync((await html.path())!, "utf8");
  expect(htmlText).toContain("<!doctype html>");
  expect(htmlText).toContain("lidera");
  expect(htmlText).not.toContain("<script");

  const [pdfFile] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.getByRole("button", { name: "Baixar PDF" }).click()]);
  expect(readFileSync((await pdfFile.path())!).subarray(0, 5).toString()).toBe("%PDF-");

  await page.getByRole("button", { name: "Criar link público" }).click();
  const link = await page.getByLabel("Link público do relatório").inputValue();
  expect(link).toMatch(/\/r\/[0-9a-f]{64}$/);

  const anon = await browser.newContext({ locale: "pt-BR" });
  const pub = await anon.newPage();
  await pub.goto(link);
  await expect(pub.getByText("Relatório compartilhado por link. Só leitura.")).toBeVisible();
  await expect(pub.getByText(/lidera/).first()).toBeVisible();
  await pub.goto(`${link}?lang=en`);
  await expect(pub.getByText("Report shared by link. Read-only.")).toBeVisible();

  // Apagar o arquivo de origem: o relatório continua, com aviso.
  await page.goto("/app/data");
  await page.getByRole("link", { name: "Vendas (exemplo)" }).click();
  await page.getByRole("button", { name: "Apagar arquivo" }).click();
  await page.getByRole("button", { name: "Apagar arquivo" }).last().click();
  await page.waitForURL(/\/app\/data$/);
  // ?lang= grava o idioma no cookie da janela anônima: volta para o português explicitamente.
  await pub.goto(`${link}?lang=pt-BR`);
  await expect(pub.getByText(/O arquivo de origem foi apagado depois da publicação/)).toBeVisible();

  // Desligar o link: some na hora.
  await page.goto("/app/reports");
  await page.getByRole("link").filter({ hasText: "Qual região vendeu mais" }).first().click();
  await page.getByRole("button", { name: /Desligar o link/ }).click();
  await expect(page.getByRole("button", { name: "Criar link público" })).toBeVisible();
  const gone = await pub.goto(link);
  expect(gone?.status()).toBe(404);
  await anon.close();
});
