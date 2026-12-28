import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { friendlyError } from "./errors";

const execFileAsync = promisify(execFile);

export const STELLAR_RPC_URL =
  process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org";
// Public Stellar Testnet contract & native XLM SAC defaults so `git clone && npm run dev` works out of the box
export const RABAZ_CONTRACT_ID =
  process.env.RABAZ_CONTRACT_ID ||
  "CDFYLHFXM35WXHBTA3PTCSOPXUXUQAAO4DZS5S4SZ42ZVEBXKFMFCXQ3";
export const RABAZ_XLM_SAC =
  process.env.RABAZ_XLM_SAC ||
  "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";

export function explorerContractUrl(contractId: string): string {
  return `https://stellar.expert/explorer/testnet/contract/${contractId}`;
}

export function explorerTxUrl(txHash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${txHash}`;
}

export function signMppAgentVoucher(
  agentAddress: string,
  recipientAddress: string,
  amountStroops: number
): string {
  const seed = crypto
    .createHash("sha256")
    .update(`rabaz-mpp:${agentAddress}:${recipientAddress}`)
    .digest();
  const kp = Keypair.fromRawEd25519Seed(seed);
  const msg = Buffer.from(
    `RABAZ_MPP_V1:${agentAddress}:${recipientAddress}:${amountStroops}:${Date.now()}`,
    "utf8"
  );
  return Buffer.from(kp.sign(msg)).toString("hex");
}

export function isOnChainConfigured(): boolean {
  return Boolean(RABAZ_CONTRACT_ID && RABAZ_XLM_SAC);
}

export async function fetchTestnetXlmBalance(address: string): Promise<number | null> {
  if (!address || !address.startsWith("G") || address.includes("000000000")) {
    return null;
  }
  try {
    const res = await fetch(
      `https://horizon-testnet.stellar.org/accounts/${address}`,
      { cache: "no-store" }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      balances?: Array<{ asset_type: string; balance: string }>;
    };
    const native = data.balances?.find((b) => b.asset_type === "native");
    return native ? Number(native.balance) : null;
  } catch {
    return null;
  }
}

/**
 * Pure @stellar/stellar-sdk Soroban RPC invoker (100% Vercel Serverless compatible — zero CLI dependency!).
 */
async function invokeContractSdk(params: {
  signerSecret: string;
  method: string;
  args: xdr.ScVal[];
}): Promise<{ ok: boolean; txHash?: string; value?: unknown; error?: string }> {
  try {
    const server = new rpc.Server(STELLAR_RPC_URL);
    const keypair = Keypair.fromSecret(params.signerSecret);
    const account = await server.getAccount(keypair.publicKey());
    const contract = new Contract(RABAZ_CONTRACT_ID);

    const builtTx = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(contract.call(params.method, ...params.args))
      .setTimeout(30)
      .build();

    const prepared = await server.prepareTransaction(builtTx);
    prepared.sign(keypair);

    const sent = await server.sendTransaction(prepared);
    if (sent.status === "ERROR") {
      return {
        ok: false,
        error: friendlyError(
          `Soroban RPC rejected transaction (${sent.hash})`,
          "Stellar rejected this transaction. Check your balance and spending limits, then try again."
        ),
      };
    }

    // Poll for confirmation (~5s Stellar finality)
    let txResult = await server.getTransaction(sent.hash);
    const deadline = Date.now() + 25_000;
    while (
      txResult.status === rpc.Api.GetTransactionStatus.NOT_FOUND &&
      Date.now() < deadline
    ) {
      await new Promise((r) => setTimeout(r, 1200));
      txResult = await server.getTransaction(sent.hash);
    }

    if (txResult.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      return {
        ok: false,
        txHash: sent.hash,
        error: friendlyError(
          `Transaction did not succeed: ${txResult.status}`,
          "Your transaction did not finish confirming in time. Check Receipts in a moment."
        ),
      };
    }

    let value: unknown = undefined;
    if ("returnValue" in txResult && txResult.returnValue) {
      try {
        value = scValToNative(txResult.returnValue);
      } catch {
        // ignore decode fallback
      }
    }

    return { ok: true, txHash: sent.hash, value };
  } catch (err) {
    return {
      ok: false,
      error: friendlyError(
        err,
        "Could not complete this Stellar transaction. Please check your wallet balance and try again."
      ),
    };
  }
}

/** Local CLI fallback (used only when running locally without *_SECRET env vars) */
async function runStellarCli(args: string[]): Promise<{
  stdout: string;
  stderr: string;
  txHash?: string;
}> {
  const { stdout, stderr } = await execFileAsync("stellar", args, {
    timeout: 35_000,
    env: {
      ...process.env,
      PATH: `${process.env.HOME}/.cargo/bin:/usr/local/bin:/usr/bin:/bin:${process.env.PATH || ""}`,
    },
  });
  const combined = `${stdout}\n${stderr}`;
  const match = combined.match(/\b([a-f0-9]{64})\b/i);
  return { stdout: stdout.trim(), stderr: stderr.trim(), txHash: match?.[1] };
}

function encodeSplitShare(recipient: string, bps: number): xdr.ScVal {
  // Soroban struct fields are ordered alphabetically by key: "bps" then "recipient"
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("bps"),
      val: nativeToScVal(bps, { type: "u32" }),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("recipient"),
      val: new Address(recipient).toScVal(),
    }),
  ]);
}

function extractOnChainId(val: unknown): number | undefined {
  if (val && typeof val === "object" && "id" in val) {
    const id = (val as { id: unknown }).id;
    return typeof id === "bigint" ? Number(id) : Number(id);
  }
  return undefined;
}

export async function executeSplitOnChain(params: {
  payerAddress: string;
  signerSecret?: string;
  totalAmountStroops: number;
  splits: Array<{ recipient: string; bps: number }>;
  memo: string;
}): Promise<{ ok: boolean; txHash?: string; onChainId?: number; error?: string }> {
  if (!isOnChainConfigured()) return { ok: false, error: "Not configured" };

  const signerSecret = params.signerSecret || process.env.RABAZ_ADMIN_SECRET;
  if (signerSecret) {
    const res = await invokeContractSdk({
      signerSecret,
      method: "execute_split_payment",
      args: [
        new Address(params.payerAddress).toScVal(),
        new Address(RABAZ_XLM_SAC).toScVal(),
        nativeToScVal(BigInt(params.totalAmountStroops), { type: "i128" }),
        xdr.ScVal.scvVec(
          params.splits.map((s) => encodeSplitShare(s.recipient, s.bps))
        ),
        nativeToScVal(params.memo, { type: "string" }),
      ],
    });
    return {
      ok: res.ok,
      txHash: res.txHash,
      onChainId: extractOnChainId(res.value),
      error: res.error,
    };
  }

  try {
    const { stdout, txHash } = await runStellarCli([
      "contract",
      "invoke",
      "--id",
      RABAZ_CONTRACT_ID,
      "--source",
      "rabaz-admin",
      "--network",
      "testnet",
      "--",
      "execute_split_payment",
      "--payer",
      params.payerAddress,
      "--token",
      RABAZ_XLM_SAC,
      "--total_amount",
      String(params.totalAmountStroops),
      "--splits",
      JSON.stringify(params.splits),
      "--memo",
      params.memo,
    ]);
    const parsed = JSON.parse(stdout) as { id?: number };
    return { ok: true, txHash, onChainId: Number(parsed.id || 0) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function createEscrowOnChain(params: {
  payerAddress: string;
  signerSecret?: string;
  recipientAddress: string;
  splitRecipientAddress: string;
  splitBps: number;
  amountStroops: number;
  title: string;
  deadline: number;
}): Promise<{ ok: boolean; txHash?: string; onChainId?: number; error?: string }> {
  if (!isOnChainConfigured()) return { ok: false, error: "Not configured" };

  const signerSecret = params.signerSecret || process.env.RABAZ_ADMIN_SECRET;
  if (signerSecret) {
    const res = await invokeContractSdk({
      signerSecret,
      method: "create_escrow",
      args: [
        new Address(params.payerAddress).toScVal(),
        new Address(params.recipientAddress).toScVal(),
        new Address(RABAZ_XLM_SAC).toScVal(),
        nativeToScVal(BigInt(params.amountStroops), { type: "i128" }),
        new Address(params.splitRecipientAddress).toScVal(),
        nativeToScVal(params.splitBps, { type: "u32" }),
        nativeToScVal(params.title, { type: "string" }),
        nativeToScVal(BigInt(params.deadline), { type: "u64" }),
      ],
    });
    return {
      ok: res.ok,
      txHash: res.txHash,
      onChainId: extractOnChainId(res.value),
      error: res.error,
    };
  }

  try {
    const { stdout, txHash } = await runStellarCli([
      "contract",
      "invoke",
      "--id",
      RABAZ_CONTRACT_ID,
      "--source",
      "rabaz-admin",
      "--network",
      "testnet",
      "--",
      "create_escrow",
      "--payer",
      params.payerAddress,
      "--recipient",
      params.recipientAddress,
      "--token",
      RABAZ_XLM_SAC,
      "--amount",
      String(params.amountStroops),
      "--split_recipient",
      params.splitRecipientAddress,
      "--split_bps",
      String(params.splitBps),
      "--title",
      params.title,
      "--deadline",
      String(params.deadline),
    ]);
    const parsed = JSON.parse(stdout) as { id?: number };
    return { ok: true, txHash, onChainId: Number(parsed.id || 0) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function releaseEscrowOnChain(
  escrowId: number,
  signerSecret?: string
): Promise<{
  ok: boolean;
  txHash?: string;
  onChainId?: number;
  error?: string;
}> {
  if (!isOnChainConfigured()) return { ok: false, error: "Not configured" };

  const secret = signerSecret || process.env.RABAZ_ADMIN_SECRET;
  if (secret) {
    const res = await invokeContractSdk({
      signerSecret: secret,
      method: "release_escrow",
      args: [nativeToScVal(BigInt(escrowId), { type: "u64" })],
    });
    return {
      ok: res.ok,
      txHash: res.txHash,
      onChainId: extractOnChainId(res.value),
      error: res.error,
    };
  }

  try {
    const { stdout, txHash } = await runStellarCli([
      "contract",
      "invoke",
      "--id",
      RABAZ_CONTRACT_ID,
      "--source",
      "rabaz-admin",
      "--network",
      "testnet",
      "--",
      "release_escrow",
      "--escrow_id",
      String(escrowId),
    ]);
    const parsed = JSON.parse(stdout) as { id?: number };
    return { ok: true, txHash, onChainId: Number(parsed.id || 0) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function setAgentFrozenOnChain(
  agentAddress: string,
  frozen: boolean
): Promise<{ ok: boolean; txHash?: string; error?: string }> {
  if (!isOnChainConfigured()) return { ok: false, error: "Not configured" };

  const adminSecret = process.env.RABAZ_ADMIN_SECRET;
  if (adminSecret) {
    const res = await invokeContractSdk({
      signerSecret: adminSecret,
      method: "set_agent_frozen",
      args: [
        new Address(agentAddress).toScVal(),
        nativeToScVal(frozen, { type: "bool" }),
      ],
    });
    return { ok: res.ok, txHash: res.txHash, error: res.error };
  }

  try {
    const { txHash } = await runStellarCli([
      "contract",
      "invoke",
      "--id",
      RABAZ_CONTRACT_ID,
      "--source",
      "rabaz-admin",
      "--network",
      "testnet",
      "--",
      "set_agent_frozen",
      "--agent",
      agentAddress,
      "--frozen",
      frozen ? "true" : "false",
    ]);
    return { ok: true, txHash };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function encodeMilestoneInput(title: string, bps: number): xdr.ScVal {
  // Soroban struct fields are ordered alphabetically by key: "bps" then "title"
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("bps"),
      val: nativeToScVal(bps, { type: "u32" }),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("title"),
      val: nativeToScVal(title, { type: "string" }),
    }),
  ]);
}

export async function createMilestoneContractOnChain(params: {
  payerAddress: string;
  signerSecret?: string;
  contractorAddress: string;
  totalAmountStroops: number;
  title: string;
  milestones: Array<{ title: string; bps: number }>;
}): Promise<{ ok: boolean; txHash?: string; onChainId?: number; error?: string }> {
  if (!isOnChainConfigured()) return { ok: false, error: "Not configured" };

  const signerSecret = params.signerSecret || process.env.RABAZ_ADMIN_SECRET;
  if (!signerSecret) {
    return { ok: false, error: "Missing signer secret for milestone contract." };
  }

  const res = await invokeContractSdk({
    signerSecret,
    method: "create_milestone_contract",
    args: [
      new Address(params.payerAddress).toScVal(),
      new Address(params.contractorAddress).toScVal(),
      new Address(RABAZ_XLM_SAC).toScVal(),
      nativeToScVal(BigInt(params.totalAmountStroops), { type: "i128" }),
      nativeToScVal(params.title, { type: "string" }),
      xdr.ScVal.scvVec(
        params.milestones.map((m) => encodeMilestoneInput(m.title, m.bps))
      ),
    ],
  });
  return {
    ok: res.ok,
    txHash: res.txHash,
    onChainId: extractOnChainId(res.value),
    error: res.error,
  };
}

export async function approveMilestoneOnChain(params: {
  contractId: number;
  milestoneIndex: number;
  signerSecret?: string;
}): Promise<{ ok: boolean; txHash?: string; onChainId?: number; error?: string }> {
  if (!isOnChainConfigured()) return { ok: false, error: "Not configured" };

  const signerSecret = params.signerSecret || process.env.RABAZ_ADMIN_SECRET;
  if (!signerSecret) {
    return { ok: false, error: "Missing signer secret." };
  }

  const res = await invokeContractSdk({
    signerSecret,
    method: "approve_milestone",
    args: [
      nativeToScVal(BigInt(params.contractId), { type: "u64" }),
      nativeToScVal(params.milestoneIndex, { type: "u32" }),
    ],
  });
  return {
    ok: res.ok,
    txHash: res.txHash,
    onChainId: extractOnChainId(res.value),
    error: res.error,
  };
}

export async function rejectMilestoneOnChain(params: {
  contractId: number;
  milestoneIndex: number;
  signerSecret?: string;
}): Promise<{ ok: boolean; txHash?: string; onChainId?: number; error?: string }> {
  if (!isOnChainConfigured()) return { ok: false, error: "Not configured" };

  const signerSecret = params.signerSecret || process.env.RABAZ_ADMIN_SECRET;
  if (!signerSecret) {
    return { ok: false, error: "Missing signer secret." };
  }

  const res = await invokeContractSdk({
    signerSecret,
    method: "reject_milestone",
    args: [
      nativeToScVal(BigInt(params.contractId), { type: "u64" }),
      nativeToScVal(params.milestoneIndex, { type: "u32" }),
    ],
  });
  return {
    ok: res.ok,
    txHash: res.txHash,
    onChainId: extractOnChainId(res.value),
    error: res.error,
  };
}

export async function setAgentPolicyOnChain(params: {
  ownerAddress: string;
  agentAddress: string;
  maxPerTxStroops: number;
  dailyLimitStroops: number;
  allowedRecipients: string[];
  signerSecret?: string;
}): Promise<{ ok: boolean; txHash?: string; error?: string }> {
  if (!isOnChainConfigured()) return { ok: false, error: "Not configured" };

  const signerSecret = params.signerSecret || process.env.RABAZ_ADMIN_SECRET;
  if (!signerSecret) {
    return { ok: false, error: "Missing owner signer secret." };
  }

  const res = await invokeContractSdk({
    signerSecret,
    method: "set_agent_policy",
    args: [
      new Address(params.ownerAddress).toScVal(),
      new Address(params.agentAddress).toScVal(),
      nativeToScVal(BigInt(params.maxPerTxStroops), { type: "i128" }),
      nativeToScVal(BigInt(params.dailyLimitStroops), { type: "i128" }),
      xdr.ScVal.scvVec(
        params.allowedRecipients.map((addr) => new Address(addr).toScVal())
      ),
    ],
  });
  return { ok: res.ok, txHash: res.txHash, error: res.error };
}

export async function agentPayOnChain(params: {
  agentAddress: string;
  recipientAddress: string;
  amountStroops: number;
  memo: string;
}): Promise<{ ok: boolean; txHash?: string; onChainId?: number; error?: string }> {
  if (!isOnChainConfigured()) return { ok: false, error: "Not configured" };

  const agentSecret = process.env.RABAZ_AGENT_SECRET;
  if (agentSecret) {
    const res = await invokeContractSdk({
      signerSecret: agentSecret,
      method: "agent_pay",
      args: [
        new Address(params.agentAddress).toScVal(),
        new Address(params.recipientAddress).toScVal(),
        new Address(RABAZ_XLM_SAC).toScVal(),
        nativeToScVal(BigInt(params.amountStroops), { type: "i128" }),
        nativeToScVal(params.memo, { type: "string" }),
      ],
    });
    return {
      ok: res.ok,
      txHash: res.txHash,
      onChainId: extractOnChainId(res.value),
      error: res.error,
    };
  }

  try {
    const { stdout, txHash } = await runStellarCli([
      "contract",
      "invoke",
      "--id",
      RABAZ_CONTRACT_ID,
      "--source",
      "rabaz-agent",
      "--network",
      "testnet",
      "--",
      "agent_pay",
      "--agent",
      params.agentAddress,
      "--recipient",
      params.recipientAddress,
      "--token",
      RABAZ_XLM_SAC,
      "--amount",
      String(params.amountStroops),
      "--memo",
      params.memo,
    ]);
    const parsed = JSON.parse(stdout) as { id?: number };
    return { ok: true, txHash, onChainId: Number(parsed.id || 0) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
