/**
 * Origem pública da requisição (o endereço que o NAVEGADOR usou). Atrás de proxy ou no Docker
 * (standalone com HOSTNAME=0.0.0.0), `request.nextUrl.origin` vira o endereço interno do
 * servidor; redirecionar para ele quebra o fluxo e a CSP (form-action 'self') bloqueia.
 */
export function publicOrigin(request: { headers: Headers; nextUrl: { origin: string; protocol: string } }): string {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host && /^[\w.-]+(:\d+)?$/.test(host)) {
    const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || request.nextUrl.protocol.replace(":", "") || "http";
    return `${proto === "https" ? "https" : "http"}://${host}`;
  }
  return process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin;
}
