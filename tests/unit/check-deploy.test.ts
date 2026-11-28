import { describe, expect, it } from "vitest";
// @ts-expect-error script .mjs sem tipos
import { problemsIn } from "../../scripts/check-deploy.mjs";

const tracked = [".env.example", "package.json", "src/a.ts"];

describe("trava de publicação", () => {
  it("aceita só o que está no Git", () => {
    expect(problemsIn([...tracked, ".vercelignore"], tracked)).toEqual([]);
  });
  it("barra segredos, inclusive em subpastas", () => {
    for (const f of [".env.cloud", ".env.local", ".env", "sub/.env.production", "chave.pem", "supabase/.temp/x/docker.env"]) {
      expect(problemsIn([...tracked, f], tracked).join(), f).toContain("segredo");
    }
  });
  it("barra segredo mesmo que alguém o tenha versionado", () => {
    expect(problemsIn([...tracked, ".env.cloud"], [...tracked, ".env.cloud"]).join()).toContain("segredo");
  });
  it("barra arquivo fora do Git, código faltando e lista vazia", () => {
    expect(problemsIn([...tracked, "notas.txt"], tracked)).toEqual(["fora do Git: notas.txt"]);
    expect(problemsIn([".env.example", "package.json"], tracked)).toEqual(["falta no envio: src/a.ts"]);
    expect(problemsIn([], tracked).length).toBeGreaterThan(0);
  });
});
