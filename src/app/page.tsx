import { getTranslations } from "next-intl/server";

export default async function Home() {
  const t = await getTranslations();
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-3 px-4">
      <h1 className="text-3xl font-semibold">{t("common.appName")}</h1>
      <p className="opacity-80">{t("home.comingSoon")}</p>
    </main>
  );
}
