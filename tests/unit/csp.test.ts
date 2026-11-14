import { describe, expect, it } from "vitest";
import { redactUrl } from "@/features/site/analytics";
import { buildContentSecurityPolicy } from "@/lib/security/csp";

describe("CSP", () => {
  const prod = buildContentSecurityPolicy({ nonce: "abc", isDev: false, supabaseUrl: "https://x.supabase.co" });

  it("scripts só com nonce, sem unsafe-inline nem unsafe-eval em produção", () => {
    const script = prod.split("; ").find((d) => d.startsWith("script-src"));
    expect(script).toContain("'nonce-abc'");
    expect(script).toContain("'strict-dynamic'");
    expect(script).toContain("'wasm-unsafe-eval'");
    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
  });

  it("libera Supabase (https e wss) e bloqueia moldura de terceiros", () => {
    expect(prod).toContain("connect-src 'self' https://x.supabase.co wss://x.supabase.co");
    expect(prod).toContain("frame-ancestors 'none'");
    expect(prod).toContain("upgrade-insecure-requests");
  });

  it("em desenvolvimento não força https (Supabase local é http)", () => {
    const dev = buildContentSecurityPolicy({ nonce: "n", isDev: true, supabaseUrl: "http://127.0.0.1:54321" });
    expect(dev).not.toContain("upgrade-insecure-requests");
    expect(dev).toContain("ws://127.0.0.1:54321");
  });
});

describe("métricas sem segredos na URL", () => {
  it("tira token de link público, ids e query string", () => {
    expect(redactUrl(`https://x.dev/r/${"a".repeat(64)}?lang=en`)).toBe("https://x.dev/r/[token]");
    expect(redactUrl("https://x.dev/auth/confirm?token_hash=abc&type=email")).toBe("https://x.dev/auth/confirm");
    expect(redactUrl("https://x.dev/app/questions/3ff8c509-8aef-401c-b8d3-9c9c7a6408ea")).toBe("https://x.dev/app/questions/[id]");
  });
});
