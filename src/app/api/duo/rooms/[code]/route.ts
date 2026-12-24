import { NextResponse } from "next/server";
import { apiError } from "@/lib/http";
import { getDuoRoomView } from "@/lib/services/duo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await context.params;
    const hostToken = request.headers.get("x-room-host-token") ?? undefined;
    const room = await getDuoRoomView(code.toUpperCase(), hostToken || undefined);
    return NextResponse.json(room, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
