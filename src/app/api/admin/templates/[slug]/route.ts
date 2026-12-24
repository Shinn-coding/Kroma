import { NextResponse } from "next/server";
import { apiError } from "@/lib/http";
import { assertRequestBodySize, assertSameOrigin } from "@/lib/admin/origin";
import { deleteTemplatePermanently } from "@/lib/admin/templates";
import { parseJsonRequest } from "@/lib/admin/validation";
import { requireAdminApi } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    assertSameOrigin(request);
    const { supabase } = await requireAdminApi();
    assertRequestBodySize(request, 4096);
    const { slug } = await params;
    const payload = await parseJsonRequest(request);
    const confirm =
      payload && typeof payload === "object" && "confirm" in payload
        ? (payload as { confirm?: unknown }).confirm
        : undefined;
    const result = await deleteTemplatePermanently(supabase, slug, confirm);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
