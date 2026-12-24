import { NextResponse } from "next/server";
import { apiError } from "@/lib/http";
import { assertRequestBodySize, assertSameOrigin } from "@/lib/admin/origin";
import { finalizeTemplateUpload, listAdminTemplates } from "@/lib/admin/templates";
import { parseJsonRequest } from "@/lib/admin/validation";
import { requireAdminApi } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    const { supabase } = await requireAdminApi();
    const templates = await listAdminTemplates(supabase);
    return NextResponse.json({ templates }, { headers: NO_STORE });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { supabase } = await requireAdminApi();
    assertRequestBodySize(request, 32 * 1024);
    const payload = await parseJsonRequest(request);
    const result = await finalizeTemplateUpload(supabase, payload);
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    return apiError(error);
  }
}
