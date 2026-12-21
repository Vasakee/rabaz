import crypto from "node:crypto";
import { cookies } from "next/headers";
import { Keypair } from "@stellar/stellar-sdk";
import { getDb } from "./db";

export const SESSION_COOKIE = "rabaz_session";
const SESSION_SECRET =
  process.env.RABAZ_SESSION_SECRET || "rabaz-testnet-session-secret-v1";

export interface UserAccount {
  id: string;
  fullName: string;
  email: string;
  stellarAddress: string;
  stellarSecret: string;
  createdAt: number;
}

export interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  stellarAddress: string;
  createdAt: number;
}

export interface ScheduledPayment {
  id: string;
  userId: string;
  title: string;
  destinationType: "bank" | "wallet";
  bankCode?: string;
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  walletAddress?: string;
  amountUsd: number;
  amountNgn: number;
  cadence: "once" | "daily" | "weekly" | "monthly";
  nextRunAt: number;
  lastRunAt?: number;
  runCount: number;
  requireApproval: boolean;
  status: "scheduled" | "awaiting_approval" | "completed" | "declined" | "paused";
  active: boolean;
  lastExplorerUrl?: string;
}

function deriveKey(): Buffer {
  return crypto.createHash("sha256").update(SESSION_SECRET).digest();
}

function sealSession(user: UserAccount): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", deriveKey(), iv);
  const payload = JSON.stringify({
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    stellarAddress: user.stellarAddress,
    stellarSecret: user.stellarSecret,
    createdAt: user.createdAt,
  });
  const encrypted = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

function unsealSession(token: string): UserAccount | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      deriveKey(),
      Buffer.from(ivB64, "base64url")
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64url")),
      decipher.final(),
    ]).toString("utf8");
    const parsed = JSON.parse(decrypted) as UserAccount;
    if (!parsed.id || !parsed.email || !parsed.stellarAddress) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function toPublicUser(u: UserAccount): PublicUser {
  return {
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    stellarAddress: u.stellarAddress,
    createdAt: u.createdAt,
  };
}

function rowToUser(row: Record<string, unknown>): UserAccount {
  return {
    id: String(row.id),
    fullName: String(row.full_name),
    email: String(row.email),
    stellarAddress: String(row.stellar_address),
    stellarSecret: String(row.stellar_secret),
    createdAt: Number(row.created_at),
  };
}

export function ensureDemoUser(): UserAccount {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM users WHERE id = ?")
    .get("usr_demo") as Record<string, unknown> | undefined;
  if (existing) return rowToUser(existing);

  const adminAddr =
    process.env.RABAZ_ADMIN_ADDR ||
    "GCAQM2TJT2R5B7ACV25NJMWGBARAYEH6QIMKMRSJUHOO34VVJ6BZXAGG";
  const adminSec = process.env.RABAZ_ADMIN_SECRET || "";
  const now = Math.floor(Date.now() / 1000);

  db.prepare(
    `INSERT INTO users (id, full_name, email, stellar_address, stellar_secret, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run("usr_demo", "Demo Account", "demo@rabaz.xyz", adminAddr, adminSec, now);

  return {
    id: "usr_demo",
    fullName: "Demo Account",
    email: "demo@rabaz.xyz",
    stellarAddress: adminAddr,
    stellarSecret: adminSec,
    createdAt: now,
  };
}

export async function getCurrentUserAccount(): Promise<UserAccount | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const sealed = unsealSession(token);
  if (!sealed) return null;

  // Ensure user also exists in this instance's SQLite DB if available
  try {
    const db = getDb();
    const existing = db
      .prepare("SELECT id FROM users WHERE id = ?")
      .get(sealed.id);
    if (!existing) {
      db.prepare(
        `INSERT OR IGNORE INTO users (id, full_name, email, stellar_address, stellar_secret, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        sealed.id,
        sealed.fullName,
        sealed.email,
        sealed.stellarAddress,
        sealed.stellarSecret,
        sealed.createdAt
      );
    }
  } catch {
    // stateless cookie remains authoritative even if /tmp is unavailable
  }

  return sealed;
}

export async function getCurrentUser(): Promise<PublicUser | null> {
  const acc = await getCurrentUserAccount();
  return acc ? toPublicUser(acc) : null;
}

/**
 * Returns the active Stellar Testnet signer:
 * - Signed-in user's own real Friendbot-funded Stellar Testnet wallet
 * - Or the default funded rabaz-admin Testnet wallet for unauthenticated visitors
 */
export async function getActiveSigner(): Promise<{
  address: string;
  secret: string;
  userId: string;
}> {
  const acc = await getCurrentUserAccount();
  if (acc && acc.stellarAddress && acc.stellarSecret) {
    return {
      address: acc.stellarAddress,
      secret: acc.stellarSecret,
      userId: acc.id,
    };
  }
  return {
    address:
      process.env.RABAZ_ADMIN_ADDR ||
      "GCAQM2TJT2R5B7ACV25NJMWGBARAYEH6QIMKMRSJUHOO34VVJ6BZXAGG",
    secret: process.env.RABAZ_ADMIN_SECRET || "",
    userId: acc?.id || "usr_demo",
  };
}

export async function setSessionCookie(user: UserAccount): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, sealSession(user), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

/**
 * Real 1-step email onboarding:
 * - Returning user -> signs straight into their persistent SQLite account + Stellar wallet
 * - New user -> generates a REAL Stellar Testnet Keypair.random() & funds it LIVE via Friendbot!
 */
export async function continueWithEmail(emailRaw: string): Promise<{
  ok: boolean;
  user?: UserAccount;
  isNew?: boolean;
  funded?: boolean;
  error?: string;
}> {
  const email = emailRaw.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM users WHERE email = ?")
    .get(email) as Record<string, unknown> | undefined;
  if (existing) {
    return { ok: true, user: rowToUser(existing), isNew: false, funded: true };
  }

  // Generate a brand-new real Stellar Testnet keypair and fund it live via Friendbot!
  const kp = Keypair.random();
  const stellarAddress = kp.publicKey();
  const stellarSecret = kp.secret();
  let funded = false;

  try {
    const fbRes = await fetch(
      `https://friendbot.stellar.org?addr=${encodeURIComponent(stellarAddress)}`,
      { cache: "no-store", signal: AbortSignal.timeout(12_000) }
    );
    funded = fbRes.ok;
  } catch {
    funded = false;
  }

  const id = `usr_${crypto.randomBytes(4).toString("hex")}`;
  const rawName = email.split("@")[0].replace(/[._-]+/g, " ").trim();
  const fullName = rawName
    ? rawName.replace(/\b\w/g, (c) => c.toUpperCase())
    : "Rabaz User";
  const now = Math.floor(Date.now() / 1000);

  db.prepare(
    `INSERT INTO users (id, full_name, email, stellar_address, stellar_secret, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, fullName, email, stellarAddress, stellarSecret, now);

  return {
    ok: true,
    isNew: true,
    funded,
    user: {
      id,
      fullName,
      email,
      stellarAddress,
      stellarSecret,
      createdAt: now,
    },
  };
}
