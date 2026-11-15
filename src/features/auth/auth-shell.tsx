import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { SiteFooter } from "@/features/site/site-footer";

/** Moldura das telas de acesso: manchete à esquerda, formulário à direita (empilha no celular). */
export async function AuthShell({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  const t = await getTranslations();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-rule">
        <div className="mx-auto flex max-w-6xl items-baseline justify-between gap-4 px-4 py-4 md:px-6">
          <Link href="/" className="font-display text-2xl font-bold no-underline">
            {t("common.appName")}
          </Link>
        </div>
      </header>
      <main id="conteudo" tabIndex={-1} className="outline-none mx-auto flex w-full max-w-6xl flex-1 flex-wrap gap-10 px-4 py-10 md:px-6 md:py-16">
        <section className="min-w-0 flex-[999_1_420px]">
          <h1 className="font-display text-4xl font-semibold leading-tight tracking-tight md:text-5xl">{title}</h1>
          <p className="mt-4 max-w-[46ch] text-lg text-muted">{t("auth.brandLine")}</p>
          {aside ? <div className="mt-8">{aside}</div> : null}
        </section>
        <section className="min-w-0 flex-[1_1_360px] md:border-l md:border-rule md:pl-10">{children}</section>
      </main>
      <SiteFooter />
    </div>
  );
}
