"use client";

import en from "../../messages/en.json";
import ptBR from "../../messages/pt-BR.json";

/**
 * Último recurso, quando o próprio layout falhou: sem provedores de idioma nem estilos do app.
 * Os textos vêm dos mesmos arquivos de mensagens, escolhidos pelo idioma do navegador.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  console.error("global error", error);
  const m = typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("en") ? en.errorPages : ptBR.errorPages;
  return (
    <html lang="pt-BR">
      <body style={{ fontFamily: "system-ui, sans-serif", maxWidth: 640, margin: "80px auto", padding: "0 16px", color: "#1c1917", background: "#fbf8f3" }}>
        <h1>{m.errorTitle}</h1>
        <p>{m.errorBody}</p>
        <button type="button" onClick={() => retry()} style={{ padding: "10px 20px", fontWeight: 600 }}>
          {m.retry}
        </button>
      </body>
    </html>
  );
}
