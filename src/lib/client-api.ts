export class ApiClientError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = "REQUEST_FAILED") {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
  }
}

async function parseResponse<T>(response: Response): Promise<T> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // Respons non-JSON ditangani di bawah.
  }

  if (!response.ok) {
    const data = payload as { error?: string; code?: string } | null;
    throw new ApiClientError(
      data?.error ?? "Permintaan gagal. Coba lagi sebentar lagi.",
      response.status,
      data?.code ?? "REQUEST_FAILED",
    );
  }

  return payload as T;
}

async function safeFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new ApiClientError("Tidak bisa terhubung ke server. Periksa koneksi internetmu.", 0, "NETWORK_ERROR");
  }
}

export async function postFormData<T>(url: string, form: FormData, headers?: HeadersInit): Promise<T> {
  const response = await safeFetch(url, { method: "POST", body: form, headers });
  return parseResponse<T>(response);
}

export async function getJson<T>(url: string, headers?: HeadersInit): Promise<T> {
  const response = await safeFetch(url, { cache: "no-store", headers });
  return parseResponse<T>(response);
}

export async function postJson<T>(url: string, body: unknown, headers?: HeadersInit): Promise<T> {
  const response = await safeFetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(headers ?? {}) },
    body: JSON.stringify(body),
  });
  return parseResponse<T>(response);
}

export async function putJson<T>(url: string, body: unknown, headers?: HeadersInit): Promise<T> {
  const response = await safeFetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...(headers ?? {}) },
    body: JSON.stringify(body),
  });
  return parseResponse<T>(response);
}

export async function deleteJson<T>(url: string, headers?: HeadersInit): Promise<T> {
  const response = await safeFetch(url, { method: "DELETE", headers });
  return parseResponse<T>(response);
}

export async function deleteJsonWithBody<T>(url: string, body: unknown, headers?: HeadersInit): Promise<T> {
  const response = await safeFetch(url, {
    method: "DELETE",
    headers: { "Content-Type": "application/json", ...(headers ?? {}) },
    body: JSON.stringify(body),
  });
  return parseResponse<T>(response);
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      textarea.remove();
      return copied;
    } catch {
      return false;
    }
  }
}
