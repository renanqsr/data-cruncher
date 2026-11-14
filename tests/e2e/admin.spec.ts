import { expect, test } from "@playwright/test";
import { latestEmail, signUpAndConfirm } from "./helpers";

// /admin só existe para os e-mails de ADMIN_EMAILS; para os demais é 404 (nem revela que existe).
test("/admin é 404 para quem não é administrador", async ({ page }) => {
  test.setTimeout(120_000);
  await signUpAndConfirm(page);
  const res = await page.goto("/admin");
  expect(res?.status()).toBe(404);
});

// Requer ADMIN_EMAILS com o e-mail abaixo no .env.local (veja .env.example).
test("/admin mostra o painel para o administrador", async ({ page }) => {
  test.skip(!process.env.E2E_ADMIN_EMAIL, "defina E2E_ADMIN_EMAIL (e o mesmo e-mail em ADMIN_EMAILS)");
  test.setTimeout(120_000);
  const email = process.env.E2E_ADMIN_EMAIL!;
  const password = "senha-admin-123";
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  // Primeira vez: a conta ainda não existe; cria e confirma pelo Mailpit.
  const signedIn = await page.waitForURL(/\/app/, { timeout: 15_000 }).then(() => true, () => false);
  if (!signedIn) {
    await page.goto("/signup");
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha").fill(password);
    await page.getByRole("button", { name: "Criar conta" }).click();
    await expect(page.getByText("Confira seu e-mail")).toBeVisible({ timeout: 30_000 });
    const mail = await latestEmail(page, email);
    const link = /href="([^"]*\/auth\/confirm\?[^"]+)"/.exec(mail.html)?.[1]?.replace(/&amp;/g, "&");
    await page.goto(link!);
    await page.getByRole("button", { name: "Confirmar" }).click();
    await page.waitForURL(/\/app/);
  }
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Painel" })).toBeVisible();
  await expect(page.getByText(/Perguntas não entendidas/)).toBeVisible();
});
