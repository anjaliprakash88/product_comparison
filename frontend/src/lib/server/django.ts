export const AUTH_COOKIE_NAME = "pc_auth";
export const USER_COOKIE_NAME = "pc_user";

export function getDjangoBaseUrl(): string {
  const raw = (process.env.DJANGO_API_URL || "http://127.0.0.1:8000").trim();
  return raw.replace(/\/+$/, "").replace(/\/api$/i, "");
}

export function encodeBasicAuth(username: string, password: string): string {
  return Buffer.from(`${username}:${password}`, "utf-8").toString("base64");
}

