import { NextResponse } from "next/server";
import { apiError } from "@/lib/http";
import { assertSameOrigin } from "@/lib/admin/origin";
import { createAuthServerClient } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const supabase = await createAuthServerClient();
    if (supabase) await supabase.auth.signOut();
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
