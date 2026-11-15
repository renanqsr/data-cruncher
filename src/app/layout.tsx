import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { ThemeProvider } from "next-themes";
import { headers } from "next/headers";
import { Analytics } from "@/features/site/analytics";
import { SkipLink } from "@/features/site/skip-link";
import { fontVariables } from "@/ui/fonts";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  return {
    title: { default: t("title"), template: `%s · ${t("title")}` },
    description: t("description"),
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html lang={locale} className={fontVariables} suppressHydrationWarning>
      <body className="bg-bg text-ink">
        <SkipLink />
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange nonce={nonce}>
          <NextIntlClientProvider>{children}</NextIntlClientProvider>
          {/* O script de métricas só existe na Vercel (fora dela, como no Docker, daria 404). */}
          {process.env.VERCEL ? <Analytics /> : null}
        </ThemeProvider>
      </body>
    </html>
  );
}
