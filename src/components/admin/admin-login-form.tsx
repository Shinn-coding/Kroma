"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, Eye, EyeOff, LoaderCircle, LogIn } from "lucide-react";
import { ApiClientError, postJson } from "@/lib/client-api";

function safeNextPath(nextPath: string | undefined): string {
  if (!nextPath || !nextPath.startsWith("/admin") || nextPath.startsWith("//")) return "/admin/templates";
  return nextPath;
}

export function AdminLoginForm({
  initialError,
  nextPath,
}: {
  initialError?: string | null;
  nextPath?: string;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await postJson<{ ok: boolean; email: string }>("/api/admin/auth/login", {
        email: email.trim(),
        password,
      });
      window.location.assign(safeNextPath(nextPath));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Gagal login. Coba lagi sebentar lagi");
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-4">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-base border border-neutral-200 bg-neutral-50 p-3 text-sm leading-6 text-neutral-700"
        >
          <AlertCircle size={17} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}
      <label className="grid gap-1.5 text-sm font-medium text-neutral-900">
        Email admin
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="field-input"
          placeholder="nama@email.com"
        />
      </label>
      <div className="grid gap-1.5 text-sm font-medium text-neutral-900">
        <label htmlFor="admin-password">Password</label>
        <div className="relative">
          <input
            id="admin-password"
            type={showPassword ? "text" : "password"}
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="field-input pr-11"
            placeholder="••••••••"
          />
          <button
            type="button"
            onClick={() => setShowPassword((current) => !current)}
            aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
            aria-pressed={showPassword}
            aria-controls="admin-password"
            className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-base text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
          >
            {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        </div>
      </div>
      <button type="submit" className="btn btn-primary mt-1 w-full" disabled={submitting}>
        {submitting ? (
          <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
        ) : (
          <LogIn size={16} aria-hidden="true" />
        )}
        {submitting ? "Memeriksa..." : "Masuk ke admin"}
      </button>
    </form>
  );
}
