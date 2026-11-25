export class ApiError extends Error {
  constructor(readonly code: string, message: string, readonly status: number) {
    super(message);
  }
}

/** Browser-side call to this app's API, unwrapping the { ok, data | error } envelope. */
export async function api<T = unknown>(path: string, method = "GET", json?: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method, signal,
      ...(json !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(json) } : {}),
    });
  } catch {
    throw new ApiError("network", "Could not reach the server. Check your connection and try again.", 0);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.ok) throw new ApiError(body?.error?.code ?? "error", body?.error?.message ?? "Something went wrong.", res.status);
  return body.data as T;
}
export const messageOf = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong.");
