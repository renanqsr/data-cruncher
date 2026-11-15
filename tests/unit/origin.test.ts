import { describe, expect, it } from "vitest";
import { publicOrigin } from "@/lib/http/origin";

const req = (headers: Record<string, string>, origin = "http://0.0.0.0:3000") => ({
  headers: new Headers(headers),
  nextUrl: { origin, protocol: new URL(origin).protocol },
});

describe("origem pública para redirecionar", () => {
  it("usa o Host que o navegador mandou, não o endereço interno do servidor", () => {
    expect(publicOrigin(req({ host: "localhost:3000" }))).toBe("http://localhost:3000");
  });
  it("respeita o proxy (X-Forwarded-*)", () => {
    expect(publicOrigin(req({ host: "interno:3000", "x-forwarded-host": "data-cruncher.vercel.app", "x-forwarded-proto": "https" }))).toBe(
      "https://data-cruncher.vercel.app",
    );
  });
  it("ignora Host malformado", () => {
    expect(publicOrigin(req({ host: "evil.com/x?y" }, "http://localhost:3000"))).toBe(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000");
  });
});
