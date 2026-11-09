"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      reset: (id?: string) => void;
      remove: (id?: string) => void;
    };
  }
}

const SCRIPT_ID = "cf-turnstile-script";
const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let script = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (!script) {
      // Criado pelo nosso bundle (que já tem nonce), o script é aceito pela CSP com 'strict-dynamic'.
      script = document.createElement("script");
      script.id = SCRIPT_ID;
      script.src = SCRIPT_SRC;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", () => resolve());
    script.addEventListener("error", () => reject(new Error("turnstile_load_failed")));
  });
}

/**
 * Captcha do Cloudflare Turnstile (quase invisível). Entrega o token por `onToken`;
 * `null` quando expira ou falha. Localmente usa a chave de teste que sempre aprova.
 */
export function Turnstile({ onToken, action }: { onToken: (token: string | null) => void; action: string }) {
  const t = useTranslations("auth");
  const ref = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | undefined>(undefined);
  const callback = useRef(onToken);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    callback.current = onToken;
  }, [onToken]);

  useEffect(() => {
    const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    if (!siteKey || !ref.current) return;
    let cancelled = false;
    loadScript()
      .then(() => {
        if (cancelled || !ref.current || !window.turnstile) return;
        widgetId.current = window.turnstile.render(ref.current, {
          sitekey: siteKey,
          action,
          appearance: "interaction-only",
          callback: (token: string) => callback.current(token),
          "expired-callback": () => callback.current(null),
          "error-callback": () => {
            callback.current(null);
            setFailed(true);
          },
        });
      })
      .catch((error: unknown) => {
        console.error("turnstile", error);
        callback.current(null);
        setFailed(true);
      });
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
    };
  }, [action]);

  return (
    <div>
      <div ref={ref} />
      {failed ? <p role="alert" className="text-sm text-danger">{t("captchaFailed")}</p> : null}
      <noscript>{t("captchaLoading")}</noscript>
    </div>
  );
}

/** Reinicia o widget depois de um envio (cada token vale uma vez). */
export function resetTurnstile() {
  window.turnstile?.reset();
}

/**
 * Estado do captcha para um formulário. Se a pessoa clicar antes de o token chegar (o Turnstile
 * leva alguns segundos), `waitForToken` espera em vez de mostrar erro; só desiste após 20 s.
 */
export function useCaptcha() {
  const token = useRef<string | null>(null);
  const waiters = useRef<Array<(value: string | null) => void>>([]);
  const onToken = useCallback((value: string | null) => {
    token.current = value;
    if (value) for (const resolve of waiters.current.splice(0)) resolve(value);
  }, []);
  const waitForToken = useCallback(
    (ms = 20_000) =>
      token.current
        ? Promise.resolve(token.current)
        : new Promise<string | null>((resolve) => {
            const done = (value: string | null) => {
              clearTimeout(timer);
              resolve(value);
            };
            const timer = setTimeout(() => {
              waiters.current = waiters.current.filter((w) => w !== done);
              resolve(null);
            }, ms);
            waiters.current.push(done);
          }),
    [],
  );
  /** Cada token vale uma vez: depois do envio, descarta e pede outro. */
  const consume = useCallback(() => {
    token.current = null;
    resetTurnstile();
  }, []);
  return { onToken, waitForToken, consume };
}
