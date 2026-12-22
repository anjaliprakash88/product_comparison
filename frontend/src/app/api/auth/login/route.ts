import { NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  USER_COOKIE_NAME,
  encodeBasicAuth,
  getDjangoBaseUrl,
} from "@/lib/server/django";

export async function POST(request: Request) {
  let body: { username?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { detail: "Invalid JSON payload." },
      { status: 400 }
    );
  }

  const username = (body.username || "").trim();
  const password = body.password || "";

  if (!username || !password) {
    return NextResponse.json(
      { detail: "Username and password are required." },
      { status: 400 }
    );
  }

  const token = encodeBasicAuth(username, password);
  const djangoBase = getDjangoBaseUrl();

  try {
    const verifyRes = await fetch(`${djangoBase}/api/categories/?page_size=1`, {
      method: "GET",
      headers: {
        Authorization: `Basic ${token}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });

    if (verifyRes.status === 401 || verifyRes.status === 403) {
      return NextResponse.json(
        { detail: "Invalid Django username or password." },
        { status: 401 }
      );
    }

    if (!verifyRes.ok) {
      return NextResponse.json(
        {
          detail: `Django backend at ${djangoBase}/api/categories/ returned status ${verifyRes.status}. Check DJANGO_API_URL in your environment variables.`,
        },
        { status: verifyRes.status === 404 ? 502 : verifyRes.status }
      );
    }
  } catch {
    return NextResponse.json(
      {
        detail: `Cannot reach Django backend at ${djangoBase}. Make sure \`python manage.py runserver\` is running.`,
      },
      { status: 502 }
    );
  }

  const response = NextResponse.json({
    authenticated: true,
    username,
  });

  const cookieOptions = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7, // 7 days
  };

  response.cookies.set(AUTH_COOKIE_NAME, token, cookieOptions);
  response.cookies.set(USER_COOKIE_NAME, username, {
    ...cookieOptions,
    httpOnly: false,
  });

  return response;
}

