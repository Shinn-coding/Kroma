import { NextResponse } from "next/server";
import { apiError } from "@/lib/http";
import { cleanupExpiredRateLimits } from "@/lib/rate-limit";
import { safeEqual } from "@/lib/secure-compare";
import { cleanupExpiredDuoRooms } from "@/lib/services/duo";
import { cleanupExpiredResults } from "@/lib/services/results";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleCleanup(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(authorization, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const results = await cleanupExpiredResults();
    const rooms = await cleanupExpiredDuoRooms();
    const rateLimits = await cleanupExpiredRateLimits();
    return NextResponse.json({ results, rooms, rateLimits }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}

export const GET = handleCleanup;
