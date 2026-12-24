import { NextResponse } from "next/server";
import { apiError } from "@/lib/http";
import { completeDuoRoomByHost } from "@/lib/services/duo";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await context.params;
    const hostToken = request.headers.get("x-room-host-token") ?? "";
    const result = await completeDuoRoomByHost(code.toUpperCase(), hostToken);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
