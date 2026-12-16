import { NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, USER_COOKIE_NAME } from "@/lib/server/django";

export async function POST() {
  const response = NextResponse.json({ authenticated: false });
  response.cookies.set(AUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  response.cookies.set(USER_COOKIE_NAME, "", {
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}

