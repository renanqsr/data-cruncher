import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import ptBR from "../../messages/pt-BR.json";
import { negotiateLocale, normalizeLocale } from "@/i18n/config";

function keys(obj: unknown, prefix = ""): string[] {
  if (obj === null || typeof obj !== "object") return [prefix];
  return Object.entries(obj).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe("mensagens", () => {
  it("pt-BR e en têm exatamente as mesmas chaves (nenhum texto vaza no outro idioma)", () => {
    expect(keys(en).sort()).toEqual(keys(ptBR).sort());
  });

  it("nenhuma mensagem está vazia", () => {
    const flat = (o: unknown): string[] =>
      o !== null && typeof o === "object" ? Object.values(o).flatMap(flat) : [String(o)];
    for (const value of [...flat(ptBR), ...flat(en)]) expect(value.trim()).not.toBe("");
  });
});

describe("idioma", () => {
  it("normaliza variações", () => {
    expect(normalizeLocale("en-US")).toBe("en");
    expect(normalizeLocale("pt")).toBe("pt-BR");
    expect(normalizeLocale("es")).toBeNull();
  });

  it("respeita a preferência do Accept-Language e cai em pt-BR", () => {
    expect(negotiateLocale("en-US,en;q=0.9,pt;q=0.8")).toBe("en");
    expect(negotiateLocale("es-ES,pt-BR;q=0.7,en;q=0.5")).toBe("pt-BR");
    expect(negotiateLocale("fr-FR")).toBe("pt-BR");
    expect(negotiateLocale(null)).toBe("pt-BR");
  });
});
