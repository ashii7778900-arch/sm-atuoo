export async function safeFetchJson<T>(
  url: string,
  options?: RequestInit,
  authToken?: string | null
): Promise<T> {
  const headers = new Headers(options?.headers || {});
  if (authToken) {
    headers.set("Authorization", `Bearer ${authToken}`);
  }

  const res = await fetch(url, {
    credentials: "include",
    ...options,
    headers,
  });
  const rawText = await res.text();

  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    parsed = null;
  }

  if (!parsed) {
    if (rawText.trim().toLowerCase().startsWith("<!doctype") || rawText.trim().startsWith("<html")) {
      throw new Error(
        `Request timed out or server is restarting (HTTP ${res.status}). Please click Try Again.`
      );
    }
    throw new Error(`Unexpected response from server (HTTP ${res.status}).`);
  }

  if (!res.ok) {
    const msg =
      (typeof parsed.message === "string" && parsed.message) ||
      (typeof parsed.error === "string" && parsed.error) ||
      `Request failed with status ${res.status}`;
    throw new Error(msg);
  }

  return parsed as T;
}

export async function fetchAuthenticatedBlobUrl(
  url: string,
  authToken: string
): Promise<string> {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${authToken}`,
    },
  });
  if (!res.ok) {
    throw new Error(`Could not load media asset (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
