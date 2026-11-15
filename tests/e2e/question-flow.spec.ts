import { expect, test } from "@playwright/test";
import { demoWithSamples } from "./helpers";

// Pergunta sugerida → chips → evidência com decomposição → recalcular e conferir → conclusão sugerida.
test("'Por que caiu?' mostra a decomposição com o Sul em primeiro e confere o recálculo", async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await demoWithSamples(page);
  await page.getByRole("button", { name: "Por que as vendas caíram em setembro de 2026?" }).click();
  await page.waitForURL(/\/app\/questions\//);
  await expect(page.getByRole("heading", { name: "Entendi assim" })).toBeVisible();
  await page.getByRole("button", { name: "Calcular", exact: true }).click();
  await expect(page.getByText("Evidência 1").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Por regiao" })).toBeVisible();
  await expect(page.getByText(/^Sul responde por/)).toBeVisible();

  await page.getByRole("button", { name: "Recalcular e conferir" }).click();
  await expect(page.getByText("Conferido: o recálculo deu exatamente o mesmo resultado.")).toBeVisible({ timeout: 30_000 });

  // A conclusão sugerida já vem preenchida com números do resultado.
  await expect(page.getByLabel("Conclusão 1")).toHaveValue(/^Total de valor passou de .*Sul responde por/s);
  expect(errors.filter((e) => !/favicon|DevTools/.test(e))).toEqual([]);
});
