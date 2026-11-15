import { redirect } from "next/navigation";
import { getServerSupabase } from "@/data/supabase/server";
import { AppHeader } from "@/features/shell/app-header";
import { EnginePrefetch } from "@/features/shell/engine-prefetch";
import { SiteFooter } from "@/features/site/site-footer";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await getServerSupabase();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login?next=/app");
  const isAnonymous = Boolean((data.claims as { is_anonymous?: boolean }).is_anonymous);
  let demoExpiresAt: string | null = null;
  if (isAnonymous) {
    const { data: usage } = await supabase.rpc("get_usage");
    demoExpiresAt = (usage as { demo_expires_at?: string } | null)?.demo_expires_at ?? null;
  }
  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader demoExpiresAt={demoExpiresAt} />
      <EnginePrefetch />
      <div id="conteudo" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </div>
      <SiteFooter />
    </div>
  );
}
