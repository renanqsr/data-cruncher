import { expect, test } from "@playwright/test";
import { demoWithSamples, latestEmail } from "./helpers";

// Demo → "Criar conta e manter meus dados" → confirma o e-mail → cria senha → dados continuam.
test("converter a demonstração em conta mantém os arquivos", async ({ page }) => {
  test.setTimeout(240_000);
  await demoWithSamples(page);
  await page.getByRole("link", { name: "Criar conta e manter meus dados" }).click();
  await expect(page.getByRole("heading", { name: "Manter seus dados" })).toBeVisible();

  const email = `e2e-conv-${Date.now()}@example.com`;
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Enviar link de confirmação" }).click();
  await expect(page.getByText(/Enviamos um link para/)).toBeVisible({ timeout: 30_000 });

  const mail = await latestEmail(page, email);
  const link = /href="([^"]*\/auth\/confirm\?[^"]+)"/.exec(mail.html)?.[1]?.replace(/&amp;/g, "&");
  expect(link, "link de confirmação no e-mail").toBeTruthy();
  await page.goto(link!);
  await page.getByRole("button").filter({ hasText: /Confirmar/ }).first().click();
  await page.waitForURL(/\/app\/account\?email=confirmado/);
  await expect(page.getByText("E-mail confirmado. Sua conta agora é permanente.")).toBeVisible();
  await expect(page.getByText("Modo demonstração")).toHaveCount(0);

  await page.getByLabel("Nova senha").fill("senha-nova-789");
  await page.getByRole("button", { name: "Criar senha" }).click();
  await expect(page.getByText("Senha criada.")).toBeVisible({ timeout: 30_000 });

  await page.goto("/app/data");
  await expect(page.getByRole("link", { name: "Vendas (exemplo)" })).toBeVisible();
});
