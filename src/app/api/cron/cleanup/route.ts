import { NextResponse } from "next/server";
import { apiError } from "@/lib/http";
import { cleanupExpiredDuoRooms } from "@/lib/services/duo";
import { cleanupExpiredResults } from "@/lib/services/results";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleCleanup(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const results = await cleanupExpiredResults();
    const rooms = await cleanupExpiredDuoRooms();
    return NextResponse.json({ results, rooms }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}

export const GET = handleCleanup;
