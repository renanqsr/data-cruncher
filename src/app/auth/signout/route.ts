import { NextResponse, type NextRequest } from "next/server";
import { getServerSupabase } from "@/data/supabase/server";
import { publicOrigin } from "@/lib/http/origin";

export async function POST(request: NextRequest) {
  const supabase = await getServerSupabase();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL("/", publicOrigin(request)), 303);
}
