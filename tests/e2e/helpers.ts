import { expect, type Page } from "@playwright/test";

export const MAILPIT = process.env.E2E_MAILPIT_URL ?? "http://127.0.0.1:54324";

/** Entra no modo demonstração e carrega os dados de exemplo. */
export async function demoWithSamples(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Experimentar sem cadastro" }).click();
  await page.waitForURL(/\/app/);
  await page.getByRole("button", { name: "Usar dados de exemplo" }).click();
  await page.waitForURL(/\/app\?dataset=/, { timeout: 150_000 });
}

/** Procura no Mailpit o e-mail mais recente enviado para `to` e devolve o HTML. */
export async function latestEmail(page: Page, to: string): Promise<{ subject: string; html: string; text: string }> {
  for (let i = 0; i < 30; i++) {
    const res = await page.request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    const list = (await res.json()) as { messages?: Array<{ ID: string; Subject: string }> };
    const first = list.messages?.[0];
    if (first) {
      const msg = (await (await page.request.get(`${MAILPIT}/api/v1/message/${first.ID}`)).json()) as { HTML: string; Text: string; Subject: string };
      return { subject: msg.Subject, html: msg.HTML, text: msg.Text };
    }
    await page.waitForTimeout(1000);
  }
  throw new Error(`nenhum e-mail para ${to}`);
}

/** Cria uma conta com e-mail e senha e confirma pelo link do e-mail (Mailpit local). */
export async function signUpAndConfirm(page: Page): Promise<string> {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("senha-forte-123");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByText("Confira seu e-mail")).toBeVisible({ timeout: 30_000 });
  const mail = await latestEmail(page, email);
  const link = /href="([^"]*\/auth\/confirm\?[^"]+)"/.exec(mail.html)?.[1]?.replace(/&amp;/g, "&");
  if (!link) throw new Error("link de confirmação ausente no e-mail");
  await page.goto(link);
  await page.getByRole("button", { name: "Confirmar" }).click();
  await page.waitForURL(/\/app/);
  return email;
}
