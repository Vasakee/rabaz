import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { neon } from "@neondatabase/serverless";

export function isPostgresEnabled(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

const g = globalThis as unknown as {
  __rabazSqlite?: DatabaseSync;
  __rabazNeon?: ReturnType<typeof neon>;
};

function getNeonClient() {
  if (!g.__rabazNeon) {
    g.__rabazNeon = neon(process.env.DATABASE_URL!);
  }
  return g.__rabazNeon;
}

function resolveSqlitePath(): string {
  if (process.env.VERCEL) return "/tmp/rabaz.sqlite";
  const localPath = path.join(process.cwd(), ".rabaz.sqlite");
  try {
    fs.accessSync(process.cwd(), fs.constants.W_OK);
    return localPath;
  } catch {
    return "/tmp/rabaz.sqlite";
  }
}

export function getSqliteDb(): DatabaseSync {
  if (!g.__rabazSqlite) {
    const db = new DatabaseSync(resolveSqlitePath());
    db.exec(`
      CREATE TABLE IF NOT EXISTS rabaz_users (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        stellar_address TEXT NOT NULL,
        stellar_secret TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS rabaz_schedules (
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

      CREATE TABLE IF NOT EXISTS rabaz_escrows (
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

      CREATE TABLE IF NOT EXISTS rabaz_invoices (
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

      CREATE TABLE IF NOT EXISTS rabaz_receipts (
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

      CREATE TABLE IF NOT EXISTS rabaz_milestone_contracts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        on_chain_id INTEGER,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        payer TEXT NOT NULL,
        contractor_name TEXT NOT NULL,
        contractor_address TEXT NOT NULL,
        total_usd REAL NOT NULL,
        total_ngn INTEGER NOT NULL,
        total_stroops TEXT NOT NULL,
        milestones_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        tx_hash TEXT,
        explorer_url TEXT
      );

      CREATE TABLE IF NOT EXISTS rabaz_agent_policies (
        agent_address TEXT PRIMARY KEY,
        owner_address TEXT NOT NULL,
        max_per_tx_usd REAL NOT NULL,
        daily_limit_usd REAL NOT NULL,
        spent_today_usd REAL NOT NULL DEFAULT 0,
        spent_today_stroops INTEGER NOT NULL DEFAULT 0,
        allowed_recipients_json TEXT NOT NULL,
        frozen INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        tx_hash TEXT
      );

      CREATE TABLE IF NOT EXISTS rabaz_agent_approvals (
        id TEXT PRIMARY KEY,
        agent_address TEXT NOT NULL,
        recipient_name TEXT NOT NULL,
        recipient_address TEXT NOT NULL,
        amount_usd REAL NOT NULL,
        amount_stroops INTEGER NOT NULL,
        purpose TEXT NOT NULL,
        risk_reason TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at INTEGER NOT NULL,
        tx_hash TEXT,
        explorer_url TEXT
      );

      CREATE TABLE IF NOT EXISTS rabaz_agent_rules (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        name TEXT NOT NULL,
        target_currency TEXT,
        target_rate REAL,
        min_idle_usd REAL,
        amount_usd REAL NOT NULL,
        recipient_id TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        run_count INTEGER NOT NULL DEFAULT 0,
        total_moved_usd REAL NOT NULL DEFAULT 0,
        last_checked_at INTEGER,
        last_outcome TEXT,
        last_tx_hash TEXT,
        last_explorer_url TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS rabaz_agent_logs (
        id TEXT PRIMARY KEY,
        rule_id TEXT,
        rule_name TEXT NOT NULL,
        phase TEXT NOT NULL,
        decision TEXT NOT NULL,
        reasoning TEXT NOT NULL,
        amount_usd REAL,
        tx_hash TEXT,
        explorer_url TEXT,
        created_at INTEGER NOT NULL
      );
    `);
    g.__rabazSqlite = db;
  }
  return g.__rabazSqlite;
}

/**
 * Converts Postgres $1, $2... placeholders to SQLite ? placeholders when running locally without DATABASE_URL.
 */
function toSqliteSql(pgSql: string): string {
  return pgSql
    .replace(/\$\d+/g, "?")
    .replace(/ON CONFLICT DO NOTHING/gi, "")
    .replace(/INSERT INTO/gi, (m) =>
      pgSql.toUpperCase().includes("ON CONFLICT DO NOTHING")
        ? "INSERT OR IGNORE INTO"
        : m
    );
}

function toSqliteParams(params: unknown[]): SQLInputValue[] {
  return params.map((p) => {
    if (p === undefined || p === null) return null;
    if (typeof p === "boolean") return p ? 1 : 0;
    if (typeof p === "number" || typeof p === "string") return p;
    return String(p);
  });
}

async function runNeonWithRetry(
  pgSql: string,
  params: unknown[]
): Promise<Array<Record<string, unknown>>> {
  const sql = getNeonClient();
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const rows = await sql.query(pgSql, params);
      return rows as Array<Record<string, unknown>>;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const transient =
        msg.includes("fetch failed") ||
        msg.includes("UND_ERR") ||
        msg.includes("timeout") ||
        msg.includes("closed");
      if (!transient || attempt === 1) break;
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  throw lastErr;
}

export async function dbAll(
  pgSql: string,
  params: unknown[] = []
): Promise<Array<Record<string, unknown>>> {
  if (isPostgresEnabled()) {
    try {
      return await runNeonWithRetry(pgSql, params);
    } catch (err) {
      if (process.env.VERCEL) throw err;
      // Offline / restrictive local network fallback to built-in SQLite
    }
  }
  const db = getSqliteDb();
  return db
    .prepare(toSqliteSql(pgSql))
    .all(...toSqliteParams(params)) as Array<Record<string, unknown>>;
}

export async function dbOne(
  pgSql: string,
  params: unknown[] = []
): Promise<Record<string, unknown> | null> {
  const rows = await dbAll(pgSql, params);
  return rows[0] ?? null;
}

export async function dbRun(
  pgSql: string,
  params: unknown[] = []
): Promise<void> {
  if (isPostgresEnabled()) {
    try {
      await runNeonWithRetry(pgSql, params);
      return;
    } catch (err) {
      if (process.env.VERCEL) throw err;
      // Offline / restrictive local network fallback to built-in SQLite
    }
  }
  const db = getSqliteDb();
  db.prepare(toSqliteSql(pgSql)).run(...toSqliteParams(params));
}
