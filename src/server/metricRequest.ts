// Keep failures local to the source and never forward upstream error text.
export async function metricRequest<T>(request: Promise<
  { ok: true; data: T } | { ok: false; status?: number; error: string }
>) {
  try {
    const result = await request;
    if (result.ok) return result;
    if (result.status === 401 || result.status === 403) {
      return { ok: false as const, error: "denied" as const, status: result.status };
    }
  } catch {
    // Network failures can reject before an HTTP response exists.
  }
  return { ok: false as const, error: "failed" as const, status: 0 };
}
