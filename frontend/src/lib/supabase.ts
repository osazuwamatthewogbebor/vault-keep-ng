import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

export const supabase = createClient(url, anon);
export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

export async function apiCall(path: string, body?: Record<string, unknown>) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Please sign in to continue.");

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: body ? JSON.stringify(body) : "{}",
    });
  } catch {
    throw new Error(
      "Unable to reach the VaultKeep service right now. Please check your connection and try again shortly.",
    );
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status}).`);
  return json;
}

export async function apiUpload(path: string, body: ArrayBuffer, query: Record<string, string>) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Please sign in to continue.");

  const search = new URLSearchParams(query);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}?${search.toString()}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        Authorization: `Bearer ${token}`,
      },
      body,
    });
  } catch {
    throw new Error(
      "Unable to reach the VaultKeep service right now. Please check your connection and try again shortly.",
    );
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Upload request failed (${res.status}).`);
  return json;
}

export async function apiDownload(path: string, query: Record<string, string>) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Please sign in to continue.");

  const search = new URLSearchParams(query);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}?${search.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new Error(
      "Unable to reach the VaultKeep service right now. Please check your connection and try again shortly.",
    );
  }
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new Error(json.error || `Download request failed (${res.status}).`);
  }
  return res.arrayBuffer();
}
