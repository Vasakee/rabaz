import { NextResponse } from "next/server";
import { NIGERIAN_BANKS, resolveNigerianAccount } from "@/lib/banks";

export async function GET() {
  return NextResponse.json({ banks: NIGERIAN_BANKS });
}

export async function POST(req: Request) {
  const body = (await req.json()) as {
    bankCode?: string;
    accountNumber?: string;
  };
  const result = await resolveNigerianAccount(
    body.bankCode || "",
    body.accountNumber || ""
  );
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
