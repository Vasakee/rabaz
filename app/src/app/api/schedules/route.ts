import { NextResponse } from "next/server";
import { StrKey } from "@stellar/stellar-sdk";
import { getActiveSigner, type ScheduledPayment } from "@/lib/auth";
import {
  dispatchNigerianBankPayout,
  isPaystackConfigured,
  NIGERIAN_BANKS,
  resolveNigerianAccount,
} from "@/lib/banks";
import { dbAll, dbOne, dbRun } from "@/lib/db";
import { getLiveRates, usdToStroopsLive } from "@/lib/rates";
import {
  executeSplitOnChain,
  explorerTxUrl,
  isOnChainConfigured,
} from "@/lib/stellar";
import { getStore, nextReceiptId, saveReceipt } from "@/lib/store";

export const dynamic = "force-dynamic";

function cadenceSeconds(cadence: "once" | "daily" | "weekly" | "monthly"): number {
  if (cadence === "daily") return 86_400;
  if (cadence === "weekly") return 86_400 * 7;
  if (cadence === "monthly") return 86_400 * 30;
  return 0;
}

function rowToSchedule(r: Record<string, unknown>): ScheduledPayment {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    title: String(r.title),
    destinationType: String(r.destination_type) as "bank" | "wallet",
    bankCode: r.bank_code ? String(r.bank_code) : undefined,
    bankName: r.bank_name ? String(r.bank_name) : undefined,
    accountNumber: r.account_number ? String(r.account_number) : undefined,
    accountName: r.account_name ? String(r.account_name) : undefined,
    walletAddress: r.wallet_address ? String(r.wallet_address) : undefined,
    amountUsd: Number(r.amount_usd),
    amountNgn: Number(r.amount_ngn),
    cadence: String(r.cadence) as ScheduledPayment["cadence"],
    nextRunAt: Number(r.next_run_at),
    lastRunAt: r.last_run_at ? Number(r.last_run_at) : undefined,
    runCount: Number(r.run_count),
    requireApproval: Boolean(r.require_approval),
    status: String(r.status) as ScheduledPayment["status"],
    active: Boolean(r.active),
    lastExplorerUrl: r.last_explorer_url ? String(r.last_explorer_url) : undefined,
  };
}

export async function GET() {
  const signer = await getActiveSigner();
  const now = Math.floor(Date.now() / 1000);

  await dbRun(
    `UPDATE rabaz_schedules SET status = 'awaiting_approval'
     WHERE user_id = $1 AND active = $2 AND status = 'scheduled' AND next_run_at <= $3`,
    [signer.userId, true, now]
  );

  const rows = await dbAll(
    "SELECT * FROM rabaz_schedules WHERE user_id = $1 ORDER BY next_run_at ASC",
    [signer.userId]
  );

  return NextResponse.json({
    schedules: rows.map(rowToSchedule),
    serverNow: now,
  });
}

export async function POST(req: Request) {
  const [signer, rates] = await Promise.all([getActiveSigner(), getLiveRates()]);

  const body = (await req.json()) as {
    title?: string;
    destinationType: "bank" | "wallet";
    bankCode?: string;
    accountNumber?: string;
    walletAddress?: string;
    amountUsd?: number;
    amountNgn?: number;
    cadence?: "once" | "daily" | "weekly" | "monthly";
    scheduledAt?: number;
    requireApproval?: boolean;
  };

  const cadence = body.cadence || "once";
  const requireApproval = body.requireApproval !== false;
  const amountUsd = body.amountNgn
    ? Math.max(0.5, Number((Number(body.amountNgn) / rates.ngnPerUsd).toFixed(2)))
    : Math.max(0.5, Number(body.amountUsd || 5));
  const amountNgn = body.amountNgn
    ? Math.round(Number(body.amountNgn))
    : Math.round(amountUsd * rates.ngnPerUsd);

  let bankName: string | undefined;
  let accountName: string | undefined;

  if (body.destinationType === "bank") {
    const bank = NIGERIAN_BANKS.find((b) => b.code === body.bankCode);
    if (
      !bank ||
      !body.accountNumber ||
      body.accountNumber.replace(/\D/g, "").length !== 10
    ) {
      return NextResponse.json(
        { error: "Select a Nigerian bank and a valid 10-digit NUBAN account." },
        { status: 400 }
      );
    }
    const resolved = await resolveNigerianAccount(bank.code, body.accountNumber);
    if (!resolved.ok) {
      return NextResponse.json({ error: resolved.error }, { status: 400 });
    }
    bankName = bank.shortName;
    accountName = resolved.accountName;
  } else {
    const addr = (body.walletAddress || "").trim();
    if (!StrKey.isValidEd25519PublicKey(addr)) {
      return NextResponse.json(
        { error: "Invalid Stellar G... wallet address." },
        { status: 400 }
      );
    }
  }

  const now = Math.floor(Date.now() / 1000);
  const nextRunAt =
    body.scheduledAt && body.scheduledAt > now
      ? Math.floor(body.scheduledAt)
      : now + (cadenceSeconds(cadence) || 15);

  const countRow = await dbOne("SELECT COUNT(*) as c FROM rabaz_schedules");
  const id = `SCH-${101 + Number(countRow?.c || 0)}`;
  const title =
    (body.title || "").trim() ||
    (body.destinationType === "bank"
      ? `Scheduled ${bankName} transfer`
      : "Scheduled Stellar transfer");

  await dbRun(
    `INSERT INTO rabaz_schedules (id, user_id, title, destination_type, bank_code, bank_name, account_number, account_name, wallet_address, amount_usd, amount_ngn, cadence, next_run_at, run_count, require_approval, status, active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 0, $14, 'scheduled', $15)`,
    [
      id,
      signer.userId,
      title,
      body.destinationType,
      body.bankCode ?? null,
      bankName ?? null,
      body.accountNumber?.replace(/\D/g, "") ?? null,
      accountName ?? null,
      body.walletAddress?.trim() ?? null,
      amountUsd,
      amountNgn,
      cadence,
      nextRunAt,
      requireApproval,
      true,
    ]
  );

  const row = await dbOne("SELECT * FROM rabaz_schedules WHERE id = $1", [id]);
  return NextResponse.json({
    ok: true,
    schedule: row ? rowToSchedule(row) : null,
  });
}

export async function PATCH(req: Request) {
  const [signer, rates] = await Promise.all([getActiveSigner(), getLiveRates()]);
  const body = (await req.json()) as {
    id: string;
    action: "toggle" | "execute" | "approve" | "decline" | "trigger_now";
  };

  const row = await dbOne(
    "SELECT * FROM rabaz_schedules WHERE id = $1 AND user_id = $2",
    [body.id, signer.userId]
  );
  if (!row) {
    return NextResponse.json({ error: "Schedule not found." }, { status: 404 });
  }
  const sched = rowToSchedule(row);
  const now = Math.floor(Date.now() / 1000);

  if (body.action === "toggle") {
    const nextActive = !sched.active;
    const nextStatus = nextActive ? "scheduled" : "paused";
    await dbRun(
      "UPDATE rabaz_schedules SET active = $1, status = $2 WHERE id = $3",
      [nextActive, nextStatus, sched.id]
    );
    return NextResponse.json({
      ok: true,
      schedule: { ...sched, active: nextActive, status: nextStatus },
    });
  }

  if (body.action === "trigger_now") {
    await dbRun(
      "UPDATE rabaz_schedules SET next_run_at = $1, status = 'awaiting_approval', active = $2 WHERE id = $3",
      [now, true, sched.id]
    );
    return NextResponse.json({
      ok: true,
      schedule: {
        ...sched,
        nextRunAt: now,
        status: "awaiting_approval",
        active: true,
      },
    });
  }

  if (body.action === "decline") {
    if (sched.cadence === "once") {
      await dbRun(
        "UPDATE rabaz_schedules SET status = 'declined', active = $1 WHERE id = $2",
        [false, sched.id]
      );
      return NextResponse.json({
        ok: true,
        schedule: { ...sched, status: "declined", active: false },
      });
    }
    const next = now + cadenceSeconds(sched.cadence);
    await dbRun(
      "UPDATE rabaz_schedules SET next_run_at = $1, status = 'scheduled' WHERE id = $2",
      [next, sched.id]
    );
    return NextResponse.json({
      ok: true,
      schedule: { ...sched, nextRunAt: next, status: "scheduled" },
    });
  }

  if (!isOnChainConfigured()) {
    return NextResponse.json(
      { error: "RABAZ_CONTRACT_ID is not configured." },
      { status: 503 }
    );
  }
  if (sched.destinationType === "bank" && !isPaystackConfigured()) {
    return NextResponse.json(
      { error: "PAYSTACK_SECRET_KEY is required to execute bank schedules." },
      { status: 503 }
    );
  }

  const started = Date.now();
  const store = getStore();
  const amountStroops = usdToStroopsLive(sched.amountUsd, rates.xlmUsd);
  const offRampAddr =
    store.contacts.find((c) => c.id === "tunde")?.address || store.adminAddress;
  const recipientAddr =
    sched.destinationType === "wallet" && sched.walletAddress
      ? sched.walletAddress
      : offRampAddr;

  const res = await executeSplitOnChain({
    payerAddress: signer.address,
    signerSecret: signer.secret,
    totalAmountStroops: amountStroops,
    splits: [{ recipient: recipientAddr, bps: 10_000 }],
    memo: `Approved ${sched.id}: ${sched.title}`.slice(0, 80),
  });
  if (!res.ok) {
    return NextResponse.json(
      { error: res.error || "On-chain scheduled execution failed" },
      { status: 500 }
    );
  }

  let nipRef: string | undefined;
  if (sched.destinationType === "bank" && sched.bankCode && sched.accountNumber) {
    const payout = await dispatchNigerianBankPayout({
      bankCode: sched.bankCode,
      accountNumber: sched.accountNumber,
      accountName: sched.accountName || "Beneficiary",
      amountNgn: sched.amountNgn,
      narration: `rabaz schedule ${sched.id}`,
    });
    if (!payout.ok) {
      return NextResponse.json(
        { error: payout.error || "Paystack transfer failed" },
        { status: 502 }
      );
    }
    nipRef = `PAYSTACK:${payout.nipReference}`;
  }

  const explorerUrl = res.txHash ? explorerTxUrl(res.txHash) : undefined;
  const nextStatus = sched.cadence === "once" ? "completed" : "scheduled";
  const nextActive = sched.cadence !== "once";
  const nextRunAt =
    sched.cadence === "once"
      ? sched.nextRunAt
      : now + cadenceSeconds(sched.cadence);

  await dbRun(
    `UPDATE rabaz_schedules
     SET last_run_at = $1, run_count = run_count + 1, last_explorer_url = $2, status = $3, active = $4, next_run_at = $5
     WHERE id = $6`,
    [now, explorerUrl ?? null, nextStatus, nextActive, nextRunAt, sched.id]
  );

  const receipt = {
    id: await nextReceiptId(),
    onChainId: res.onChainId,
    kind: "split" as const,
    title: `Agent Scheduled (${sched.cadence}): ${sched.title}`,
    amountUsd: sched.amountUsd,
    amountNgn: sched.amountNgn,
    amountStroops,
    splits: [
      {
        name:
          sched.destinationType === "bank"
            ? `${sched.bankName} · ${sched.accountName}`
            : `${recipientAddr.slice(0, 6)}…${recipientAddr.slice(-4)}`,
        pct: 100,
        amountUsd: sched.amountUsd,
      },
    ],
    settlementMs: Math.max(430, Date.now() - started),
    timestamp: now,
    onChain: true,
    txHash: res.txHash,
    explorerUrl,
    mppVoucherSig: nipRef,
  };
  await saveReceipt(receipt);

  const updated = await dbOne("SELECT * FROM rabaz_schedules WHERE id = $1", [
    sched.id,
  ]);
  return NextResponse.json({
    ok: true,
    schedule: updated ? rowToSchedule(updated) : sched,
    receipt,
  });
}

export async function DELETE(req: Request) {
  const signer = await getActiveSigner();
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  await dbRun(
    "DELETE FROM rabaz_schedules WHERE id = $1 AND user_id = $2",
    [id, signer.userId]
  );
  return NextResponse.json({ ok: true });
}
