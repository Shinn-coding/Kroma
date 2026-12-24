import { NextResponse } from "next/server";

export class AppError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = "BAD_REQUEST") {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
  }
}

export function apiError(error: unknown) {
  if (error instanceof AppError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  console.error("Unhandled API error:", error);
  return NextResponse.json(
    { error: "Terjadi kesalahan di server. Coba lagi sebentar lagi.", code: "INTERNAL_ERROR" },
    { status: 500 },
  );
}

export function requireSupabase<T>(client: T | null): T {
  if (!client) {
    throw new AppError(
      "Fitur berbagi belum aktif karena Supabase belum dikonfigurasi. Isi .env.local lalu jalankan migration.",
      503,
      "SUPABASE_NOT_CONFIGURED",
    );
  }
  return client;
}
