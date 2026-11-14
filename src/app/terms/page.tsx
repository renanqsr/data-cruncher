import { getTranslations } from "next-intl/server";
import { LegalPage } from "@/features/site/legal-page";

export async function generateMetadata() {
  const t = await getTranslations("legal");
  return { title: t("termsTitle") };
}

export default function Page() {
  return <LegalPage kind="terms" />;
}
