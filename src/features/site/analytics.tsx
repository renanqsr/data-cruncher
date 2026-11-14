"use client";

import { Analytics as VercelAnalytics, type BeforeSendEvent } from "@vercel/analytics/next";

/**
 * Métricas de visita sem cookies. Antes de enviar, tira tudo que possa ser segredo ou dado
 * pessoal da URL: o token dos links públicos (/r/…), ids e a query string (token_hash do e-mail).
 */
export function redactUrl(raw: string): string {
  const url = new URL(raw);
  const path = url.pathname
    .replace(/^\/r\/[^/]+/, "/r/[token]")
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "/[id]");
  return `${url.origin}${path}`;
}

export function Analytics() {
  return <VercelAnalytics beforeSend={(event: BeforeSendEvent) => ({ ...event, url: redactUrl(event.url) })} />;
}
