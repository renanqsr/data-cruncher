import { expect, test } from "@playwright/test";
import { signUpAndConfirm } from "./helpers";

// Conta: trocar senha exige a senha atual (SEG-05) e excluir apaga de verdade (SEG-02).
test("trocar senha pede a atual e excluir a conta apaga tudo", async ({ page }) => {
  test.setTimeout(180_000);
  const email = await signUpAndConfirm(page);
  await page.goto("/app/account");
  await expect(page.getByText(email)).toBeVisible();

  await page.getByLabel("Senha atual").fill("senha-errada-999");
  await page.getByLabel("Nova senha").fill("outra-senha-456");
  await page.getByRole("button", { name: "Trocar senha" }).click();
  await expect(page.getByText("A senha atual não confere.")).toBeVisible({ timeout: 30_000 });

  await page.getByLabel("Senha atual").fill("senha-forte-123");
  await page.getByLabel("Nova senha").fill("outra-senha-456");
  await page.getByRole("button", { name: "Trocar senha" }).click();
  await expect(page.getByText("Senha trocada.")).toBeVisible({ timeout: 30_000 });

  await page.getByRole("button", { name: "Excluir conta" }).last().click();
  await page.getByLabel("Digite excluir para confirmar").fill("excluir");
  await page.getByRole("button", { name: "Excluir tudo para sempre" }).click();
  await page.waitForURL(/\/\?conta=apagada/);

  // A conta não existe mais: entrar com a senha nova falha.
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("outra-senha-456");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /senha/i })).toBeVisible({ timeout: 30_000 });
});
