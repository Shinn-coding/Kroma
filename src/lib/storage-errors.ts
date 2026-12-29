interface StorageErrorLike {
  code?: string | null;
  status?: number | null;
  statusCode?: string | null;
  message?: string | null;
}

const MISSING_CODES = new Set(["nosuchkey", "notfound", "not_found"]);
const NON_MISSING_CODES = new Set(["nosuchbucket", "accessdenied", "invalidjwt"]);

/**
 * SDK storage.remove() mengembalikan error null untuk path yang sudah tidak ada.
 * Error HTTP 404 untuk objek yang hilang juga dianggap idempoten; bucket hilang
 * atau auth gagal tetap dianggap error.
 */
export function isStorageObjectMissingError(error: StorageErrorLike | null | undefined): boolean {
  if (!error) return true;
  const code = (error.code ?? "").trim().toLowerCase();
  const statusCode = (error.statusCode ?? "").trim().toLowerCase();
  if (NON_MISSING_CODES.has(code) || NON_MISSING_CODES.has(statusCode)) return false;
  if (MISSING_CODES.has(code) || MISSING_CODES.has(statusCode)) return true;
  return error.status === 404;
}
