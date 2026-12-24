import { NextResponse, type NextRequest } from "next/server";
import { assertSameOrigin } from "@/lib/admin/origin";
import { updateAdminSession } from "@/lib/supabase/middleware";

const PUBLIC_ADMIN_PATHS = new Set(["/admin/login", "/api/admin/auth/login"]);

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (PUBLIC_ADMIN_PATHS.has(pathname)) {
    if (pathname === "/api/admin/auth/login" && request.method === "POST") {
      try {
        assertSameOrigin(request);
      } catch {
        return NextResponse.json({ error: "Origin permintaan tidak valid.", code: "CSRF_REJECTED" }, { status: 403 });
      }
    }
    return NextResponse.next();
  }

  const isApi = pathname.startsWith("/api/admin");
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    if (isApi) {
      return NextResponse.json(
        { error: "Supabase belum dikonfigurasi untuk admin.", code: "SUPABASE_NOT_CONFIGURED" },
        { status: 503 },
      );
    }
    const login = request.nextUrl.clone();
    login.pathname = "/admin/login";
    login.search = "?error=config";
    return NextResponse.redirect(login);
  }

  const { response, user } = await updateAdminSession(request);
  if (!user) {
    if (isApi) {
      return NextResponse.json({ error: "Akses admin diperlukan. Silakan login.", code: "UNAUTHORIZED" }, { status: 401 });
    }
    const login = request.nextUrl.clone();
    login.pathname = "/admin/login";
    login.search = `?next=${encodeURIComponent(`${pathname}${search}`)}`;
    return NextResponse.redirect(login);
  }

  if (isApi && request.method !== "GET" && request.method !== "HEAD") {
    try {
      assertSameOrigin(request);
    } catch {
      return NextResponse.json({ error: "Origin permintaan tidak valid.", code: "CSRF_REJECTED" }, { status: 403 });
    }
  }

  return response;
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};
