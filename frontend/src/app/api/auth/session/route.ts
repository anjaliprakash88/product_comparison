import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, USER_COOKIE_NAME } from "@/lib/server/django";

export async function GET() {
  const cookieStore = await cookies();
  const auth = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  const username = cookieStore.get(USER_COOKIE_NAME)?.value || null;

  return NextResponse.json({
    authenticated: Boolean(auth),
    username: auth ? username : null,
  });
}

