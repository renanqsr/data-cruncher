import { expect, test } from "@playwright/test";
import { demoWithSamples } from "./helpers";

// Caminhos só com teclado: pular para o conteúdo, perguntar com Enter, ler o gráfico pelo foco.
test("teclado: pular cabeçalho, perguntar e navegar no gráfico", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Pular para o conteúdo" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#conteudo")).toBeFocused();

  await demoWithSamples(page);
  const box = page.getByRole("textbox", { name: "O que você quer descobrir?" });
  await box.focus();
  await page.keyboard.type("Faturamento por região em 2026");
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/app\/questions\//);
  // Nada é calculado antes de conferir os chips: o botão Calcular também funciona pelo teclado.
  await page.getByRole("button", { name: "Calcular", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Evidência 1").first()).toBeVisible({ timeout: 90_000 });

  // A primeira barra recebe foco pelo Tab e mostra a dica com o valor (o mesmo que está na tabela).
  const firstMark = page.locator('svg[role="group"] [role="img"]').first();
  await firstMark.focus();
  await expect(firstMark).toBeFocused();
  const label = (await firstMark.getAttribute("aria-label"))!.split(":")[0]!;
  await expect(page.getByRole("status").filter({ hasText: label })).toBeVisible();
});
