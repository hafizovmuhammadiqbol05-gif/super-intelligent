/** Small typed fetch helper for the browser. Throws an Error whose `code` is the API error code. */
export async function api<T = any>(url: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || "error"), { code: data.error || "generic" });
  return data as T;
}

export type PublicUser = {
  id: string; email: string | null; name: string | null; image: string | null;
  plan: string; isAnonymous: boolean; hasPassword: boolean; emailVerified: boolean;
  aboutMe: string | null; responseStyle: string | null;
};
