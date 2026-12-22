import { NextResponse } from "next/server";
import {
  clearSessionCookie,
  continueWithEmail,
  ensureDemoUser,
  getCurrentUser,
  setSessionCookie,
  toPublicUser,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  return NextResponse.json({ user });
}

export async function POST(req: Request) {
  const body = (await req.json()) as {
    action: "email" | "demo";
    email?: string;
  };

  if (body.action === "demo") {
    const demo = await ensureDemoUser();
    await setSessionCookie(demo);
    return NextResponse.json({ ok: true, user: toPublicUser(demo) });
  }

  if (body.action === "email") {
    const res = await continueWithEmail(body.email || "");
    if (!res.ok || !res.user) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }
    await setSessionCookie(res.user);
    return NextResponse.json({
      ok: true,
      isNew: res.isNew,
      funded: res.funded,
      user: toPublicUser(res.user),
    });
  }

  return NextResponse.json({ error: "Unknown auth action" }, { status: 400 });
}

export async function DELETE() {
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
