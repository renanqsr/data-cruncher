// Health check simples para o Docker (HEALTHCHECK) e para monitoramento.
// Não expõe o estado de dependências (no antigo, /health/ready mostrava banco e Storage).
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
