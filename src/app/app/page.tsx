import { getTranslations } from "next-intl/server";
import { Headline } from "@/ui/primitives";

// Provisório (fase 2): o painel do app chega nas fases 3–6.
export default async function AppHome() {
  const t = await getTranslations();
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-16">
      <Headline>{t("app.placeholderTitle")}</Headline>
      <p className="text-muted">{t("app.placeholderBody")}</p>
      <form method="post" action="/auth/signout">
        <button type="submit" className="underline underline-offset-4">
          {t("auth.signOut")}
        </button>
      </form>
    </main>
  );
}
