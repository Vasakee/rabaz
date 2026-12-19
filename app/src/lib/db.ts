import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const g = globalThis as unknown as { __rabazDb?: DatabaseSync };

function resolveDbPath(): string {
  // Use /tmp on serverless read-only environments (e.g. Vercel), local app/.rabaz.sqlite otherwise
  if (process.env.VERCEL) {
    return "/tmp/rabaz.sqlite";
  }
  const localPath = path.join(process.cwd(), ".rabaz.sqlite");
  try {
    fs.accessSync(process.cwd(), fs.constants.W_OK);
    return localPath;
  } catch {
    return "/tmp/rabaz.sqlite";
  }
}

export function getDb(): DatabaseSync {
  if (!g.__rabazDb) {
    const db = new DatabaseSync(resolveDbPath());
    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        stellar_address TEXT NOT NULL,
        stellar_secret TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS schedules (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        destination_type TEXT NOT NULL,
        bank_code TEXT,
        bank_name TEXT,
        account_number TEXT,
        account_name TEXT,
        wallet_address TEXT,
        amount_usd REAL NOT NULL,
        amount_ngn INTEGER NOT NULL,
        cadence TEXT NOT NULL,
        next_run_at INTEGER NOT NULL,
        last_run_at INTEGER,
        run_count INTEGER NOT NULL DEFAULT 0,
        require_approval INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'scheduled',
        active INTEGER NOT NULL DEFAULT 1,
        last_explorer_url TEXT
      );

      CREATE TABLE IF NOT EXISTS escrows (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        on_chain_id INTEGER,
        title TEXT NOT NULL,
        payer TEXT NOT NULL,
        recipient_name TEXT NOT NULL,
        recipient_address TEXT NOT NULL,
        split_recipient_name TEXT,
        split_bps INTEGER NOT NULL DEFAULT 0,
        amount_usd REAL NOT NULL,
        amount_stroops INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'open',
        deadline INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        tx_hash TEXT,
        explorer_url TEXT,
        release_tx_hash TEXT,
        release_explorer_url TEXT
      );

      CREATE TABLE IF NOT EXISTS invoices (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        merchant_name TEXT NOT NULL,
        recipient_id TEXT NOT NULL,
        split_recipient_id TEXT,
        split_bps INTEGER NOT NULL DEFAULT 0,
        amount_usd REAL NOT NULL,
        amount_stroops INTEGER NOT NULL,
        escrow_protected INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'unpaid',
        created_at INTEGER NOT NULL,
        receipt_id TEXT
      );

      CREATE TABLE IF NOT EXISTS receipts (
        id TEXT PRIMARY KEY,
        on_chain_id INTEGER,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        amount_usd REAL NOT NULL,
        amount_ngn INTEGER NOT NULL,
        amount_stroops INTEGER NOT NULL,
        splits_json TEXT,
        settlement_ms INTEGER NOT NULL,
        timestamp INTEGER NOT NULL,
        on_chain INTEGER NOT NULL DEFAULT 0,
        tx_hash TEXT,
        explorer_url TEXT,
        mpp_voucher_sig TEXT
      );
    `);

    g.__rabazDb = db;
  }
  return g.__rabazDb;
}
