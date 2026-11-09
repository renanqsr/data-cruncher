import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "../database.types";
import { AUTH_COOKIE_NAME, supabasePublicConfig, supabaseServerUrl } from "./config";

/** Cliente para Server Components, Route Handlers e Server Actions, com a sessão do cookie. */
export async function getServerSupabase() {
  const cookieStore = await cookies();
  const { key } = supabasePublicConfig();
  return createServerClient<Database>(supabaseServerUrl(), key, {
    cookieOptions: { name: AUTH_COOKIE_NAME },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Components não podem gravar cookies; o proxy.ts renova a sessão nesses casos.
        }
      },
    },
  });
}
