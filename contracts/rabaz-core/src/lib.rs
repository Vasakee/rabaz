#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, Env, String,
    Vec,
};

const BPS_DENOMINATOR: i128 = 10_000;
const DAILY_WINDOW_SECS: u64 = 86_400;

const INSTANCE_BUMP_AMOUNT: u32 = 518_400;
const INSTANCE_LIFETIME_THRESHOLD: u32 = 120_960;
const PERSISTENT_BUMP_AMOUNT: u32 = 518_400;
const PERSISTENT_LIFETIME_THRESHOLD: u32 = 120_960;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum RabazError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    InvalidAmount = 3,
    InvalidSplits = 4,
    EscrowNotFound = 5,
    EscrowNotOpen = 6,
    DeadlineNotReached = 7,
    PolicyNotFound = 8,
    AgentFrozen = 9,
    RecipientNotAllowed = 10,
    TxLimitExceeded = 11,
    DailyLimitExceeded = 12,
    Unauthorized = 13,
    ReceiptNotFound = 14,
    MilestoneContractNotFound = 15,
    InvalidMilestones = 16,
    MilestoneNotPending = 17,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SplitShare {
    pub recipient: Address,
    /// Basis points (10_000 = 100%).
    pub bps: u32,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum EscrowStatus {
    Open = 0,
    Released = 1,
    Refunded = 2,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Escrow {
    pub id: u64,
    pub payer: Address,
    pub recipient: Address,
    pub token: Address,
    pub amount: i128,
    /// Optional collaborator/savings split on release (0 = 100% to recipient).
    pub split_recipient: Address,
    pub split_bps: u32,
    pub title: String,
    pub deadline: u64,
    pub status: EscrowStatus,
    pub created_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentPolicy {
    pub owner: Address,
    pub agent: Address,
    pub max_per_tx: i128,
    pub daily_limit: i128,
    pub spent_in_window: i128,
    pub window_start: u64,
    /// Empty vector allows any recipient; non-empty restricts to allowlist.
    pub allowed_recipients: Vec<Address>,
    pub frozen: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PaymentReceipt {
    pub id: u64,
    /// "split", "escrow_release", "escrow_refund", or "agent_pay"
    pub kind: String,
    pub payer: Address,
    pub token: Address,
    pub total_amount: i128,
    pub memo: String,
    pub timestamp: u64,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum MilestoneStatus {
    Pending = 0,
    Paid = 1,
    Rejected = 2,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MilestoneInput {
    pub title: String,
    /// Basis points (all milestones in a contract must sum to 10_000 = 100%).
    pub bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MilestoneItem {
    pub title: String,
    pub bps: u32,
    pub amount: i128,
    pub status: MilestoneStatus,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MilestoneContract {
    pub id: u64,
    pub payer: Address,
    pub contractor: Address,
    pub token: Address,
    pub total_amount: i128,
    pub released_amount: i128,
    pub refunded_amount: i128,
    pub title: String,
    pub milestones: Vec<MilestoneItem>,
    pub created_at: u64,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Admin,
    NextEscrowId,
    NextReceiptId,
    NextMilestoneContractId,
    Escrow(u64),
    MilestoneContract(u64),
    Policy(Address),
    Receipt(u64),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SplitPaymentExecuted {
    #[topic]
    pub payer: Address,
    pub receipt_id: u64,
    pub total_amount: i128,
    pub split_count: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EscrowCreated {
    #[topic]
    pub escrow_id: u64,
    #[topic]
    pub payer: Address,
    pub recipient: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EscrowSettled {
    #[topic]
    pub escrow_id: u64,
    pub receipt_id: u64,
    pub released: bool,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentPaymentExecuted {
    #[topic]
    pub agent: Address,
    #[topic]
    pub recipient: Address,
    pub receipt_id: u64,
    pub amount: i128,
    pub remaining_daily: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentFreezeUpdated {
    #[topic]
    pub agent: Address,
    pub frozen: bool,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MilestoneContractCreated {
    #[topic]
    pub contract_id: u64,
    #[topic]
    pub payer: Address,
    pub contractor: Address,
    pub total_amount: i128,
    pub milestone_count: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MilestoneSettled {
    #[topic]
    pub contract_id: u64,
    pub milestone_index: u32,
    pub receipt_id: u64,
    pub approved: bool,
    pub amount: i128,
}

#[contract]
pub struct RabazCoreContract;

#[contractimpl]
impl RabazCoreContract {
    pub fn initialize(env: Env, admin: Address) -> Result<(), RabazError> {
        if env.storage().instance().has(&DataKey::Admin) {
            return Err(RabazError::AlreadyInitialized);
        }
        admin.require_auth();
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::NextEscrowId, &1u64);
        env.storage().instance().set(&DataKey::NextReceiptId, &1u64);
        env.storage()
            .instance()
            .set(&DataKey::NextMilestoneContractId, &1u64);
        bump_instance(&env);
        Ok(())
    }

    /// Execute an atomic multi-split payment in a single Stellar transaction.
    /// Splits must be non-empty and their `bps` must sum to exactly 10_000 (100%).
    pub fn execute_split_payment(
        env: Env,
        payer: Address,
        token: Address,
        total_amount: i128,
        splits: Vec<SplitShare>,
        memo: String,
    ) -> Result<PaymentReceipt, RabazError> {
        require_initialized(&env)?;
        if total_amount <= 0 {
            return Err(RabazError::InvalidAmount);
        }
        if splits.is_empty() {
            return Err(RabazError::InvalidSplits);
        }

        let mut total_bps: u32 = 0;
        for share in splits.iter() {
            if share.bps == 0 {
                return Err(RabazError::InvalidSplits);
            }
            total_bps = total_bps.checked_add(share.bps).ok_or(RabazError::InvalidSplits)?;
        }
        if total_bps != 10_000 {
            return Err(RabazError::InvalidSplits);
        }

        payer.require_auth();

        let token_client = token::Client::new(&env, &token);
        let len = splits.len();
        let mut distributed: i128 = 0;

        for (i, share) in splits.iter().enumerate() {
            let payout = if (i as u32) == len - 1 {
                // Give any rounding remainder to the final recipient so 100% of total_amount is distributed.
                total_amount - distributed
            } else {
                (total_amount * (share.bps as i128)) / BPS_DENOMINATOR
            };
            if payout > 0 {
                token_client.transfer(&payer, &share.recipient, &payout);
                distributed += payout;
            }
        }

        let receipt = store_receipt(
            &env,
            String::from_str(&env, "split"),
            payer.clone(),
            token,
            total_amount,
            memo,
        );

        SplitPaymentExecuted {
            payer,
            receipt_id: receipt.id,
            total_amount,
            split_count: len,
        }
        .publish(&env);

        Ok(receipt)
    }

    /// Lock tokens inside a conditional smart escrow with optional automatic split on release.
    pub fn create_escrow(
        env: Env,
        payer: Address,
        recipient: Address,
        token: Address,
        amount: i128,
        split_recipient: Address,
        split_bps: u32,
        title: String,
        deadline: u64,
    ) -> Result<Escrow, RabazError> {
        require_initialized(&env)?;
        if amount <= 0 {
            return Err(RabazError::InvalidAmount);
        }
        if split_bps >= 10_000 {
            return Err(RabazError::InvalidSplits);
        }

        payer.require_auth();

        let token_client = token::Client::new(&env, &token);
        token_client.transfer(&payer, &env.current_contract_address(), &amount);

        let id: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextEscrowId)
            .unwrap_or(1);
        env.storage()
            .instance()
            .set(&DataKey::NextEscrowId, &(id + 1));

        let escrow = Escrow {
            id,
            payer: payer.clone(),
            recipient: recipient.clone(),
            token,
            amount,
            split_recipient,
            split_bps,
            title,
            deadline,
            status: EscrowStatus::Open,
            created_at: env.ledger().timestamp(),
        };

        let key = DataKey::Escrow(id);
        env.storage().persistent().set(&key, &escrow);
        bump_persistent(&env, &key);
        bump_instance(&env);

        EscrowCreated {
            escrow_id: id,
            payer,
            recipient,
            amount,
        }
        .publish(&env);

        Ok(escrow)
    }

    /// Payer approves delivery and releases locked escrow funds (applying any configured split atomically).
    pub fn release_escrow(env: Env, escrow_id: u64) -> Result<PaymentReceipt, RabazError> {
        require_initialized(&env)?;
        let key = DataKey::Escrow(escrow_id);
        let mut escrow: Escrow = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(RabazError::EscrowNotFound)?;
        if escrow.status != EscrowStatus::Open {
            return Err(RabazError::EscrowNotOpen);
        }

        escrow.payer.require_auth();

        let token_client = token::Client::new(&env, &escrow.token);
        let contract_addr = env.current_contract_address();

        if escrow.split_bps > 0 {
            let split_amount = (escrow.amount * (escrow.split_bps as i128)) / BPS_DENOMINATOR;
            let main_amount = escrow.amount - split_amount;
            if main_amount > 0 {
                token_client.transfer(&contract_addr, &escrow.recipient, &main_amount);
            }
            if split_amount > 0 {
                token_client.transfer(&contract_addr, &escrow.split_recipient, &split_amount);
            }
        } else {
            token_client.transfer(&contract_addr, &escrow.recipient, &escrow.amount);
        }

        escrow.status = EscrowStatus::Released;
        env.storage().persistent().set(&key, &escrow);
        bump_persistent(&env, &key);

        let receipt = store_receipt(
            &env,
            String::from_str(&env, "escrow_release"),
            escrow.payer,
            escrow.token,
            escrow.amount,
            escrow.title,
        );

        EscrowSettled {
            escrow_id,
            receipt_id: receipt.id,
            released: true,
            amount: escrow.amount,
        }
        .publish(&env);

        Ok(receipt)
    }

    /// Refund an open escrow back to the payer once the deadline has passed.
    pub fn refund_escrow(env: Env, escrow_id: u64) -> Result<PaymentReceipt, RabazError> {
        require_initialized(&env)?;
        let key = DataKey::Escrow(escrow_id);
        let mut escrow: Escrow = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(RabazError::EscrowNotFound)?;
        if escrow.status != EscrowStatus::Open {
            return Err(RabazError::EscrowNotOpen);
        }
        if env.ledger().timestamp() < escrow.deadline {
            return Err(RabazError::DeadlineNotReached);
        }

        escrow.payer.require_auth();

        let token_client = token::Client::new(&env, &escrow.token);
        token_client.transfer(&env.current_contract_address(), &escrow.payer, &escrow.amount);

        escrow.status = EscrowStatus::Refunded;
        env.storage().persistent().set(&key, &escrow);
        bump_persistent(&env, &key);

        let receipt = store_receipt(
            &env,
            String::from_str(&env, "escrow_refund"),
            escrow.payer,
            escrow.token,
            escrow.amount,
            escrow.title,
        );

        EscrowSettled {
            escrow_id,
            receipt_id: receipt.id,
            released: false,
            amount: escrow.amount,
        }
        .publish(&env);

        Ok(receipt)
    }

    /// Configure on-chain SpendGuard limits for an autonomous AI agent.
    pub fn set_agent_policy(
        env: Env,
        owner: Address,
        agent: Address,
        max_per_tx: i128,
        daily_limit: i128,
        allowed_recipients: Vec<Address>,
    ) -> Result<AgentPolicy, RabazError> {
        require_initialized(&env)?;
        if max_per_tx <= 0 || daily_limit <= 0 || max_per_tx > daily_limit {
            return Err(RabazError::InvalidAmount);
        }
        owner.require_auth();

        let key = DataKey::Policy(agent.clone());
        let now = env.ledger().timestamp();
        let (spent_in_window, window_start, frozen) =
            if let Some(existing) = env.storage().persistent().get::<_, AgentPolicy>(&key) {
                if existing.owner != owner {
                    return Err(RabazError::Unauthorized);
                }
                (existing.spent_in_window, existing.window_start, existing.frozen)
            } else {
                (0, now, false)
            };

        let policy = AgentPolicy {
            owner,
            agent,
            max_per_tx,
            daily_limit,
            spent_in_window,
            window_start,
            allowed_recipients,
            frozen,
        };

        env.storage().persistent().set(&key, &policy);
        bump_persistent(&env, &key);
        bump_instance(&env);
        Ok(policy)
    }

    /// Instant kill-switch (callable from dashboard or Voice-to-Pay: "Freeze my AI agent").
    pub fn set_agent_frozen(
        env: Env,
        agent: Address,
        frozen: bool,
    ) -> Result<AgentPolicy, RabazError> {
        require_initialized(&env)?;
        let key = DataKey::Policy(agent.clone());
        let mut policy: AgentPolicy = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(RabazError::PolicyNotFound)?;
        policy.owner.require_auth();
        policy.frozen = frozen;
        env.storage().persistent().set(&key, &policy);
        bump_persistent(&env, &key);

        AgentFreezeUpdated { agent, frozen }.publish(&env);
        Ok(policy)
    }

    /// Guardrailed autonomous agent payment: enforces kill-switch, allowlist, per-tx cap,
    /// and rolling 24h daily limit on-chain before transferring tokens and anchoring a receipt.
    pub fn agent_pay(
        env: Env,
        agent: Address,
        recipient: Address,
        token: Address,
        amount: i128,
        memo: String,
    ) -> Result<PaymentReceipt, RabazError> {
        require_initialized(&env)?;
        if amount <= 0 {
            return Err(RabazError::InvalidAmount);
        }
        agent.require_auth();

        let key = DataKey::Policy(agent.clone());
        let mut policy: AgentPolicy = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(RabazError::PolicyNotFound)?;

        if policy.frozen {
            return Err(RabazError::AgentFrozen);
        }
        if !policy.allowed_recipients.is_empty() && !policy.allowed_recipients.contains(&recipient) {
            return Err(RabazError::RecipientNotAllowed);
        }
        if amount > policy.max_per_tx {
            return Err(RabazError::TxLimitExceeded);
        }

        roll_window_if_expired(&env, &mut policy);
        let new_spent = policy
            .spent_in_window
            .checked_add(amount)
            .ok_or(RabazError::DailyLimitExceeded)?;
        if new_spent > policy.daily_limit {
            return Err(RabazError::DailyLimitExceeded);
        }

        let token_client = token::Client::new(&env, &token);
        token_client.transfer(&agent, &recipient, &amount);

        policy.spent_in_window = new_spent;
        let remaining_daily = policy.daily_limit - new_spent;
        env.storage().persistent().set(&key, &policy);
        bump_persistent(&env, &key);

        let receipt = store_receipt(
            &env,
            String::from_str(&env, "agent_pay"),
            agent.clone(),
            token,
            amount,
            memo,
        );

        AgentPaymentExecuted {
            agent,
            recipient,
            receipt_id: receipt.id,
            amount,
            remaining_daily,
        }
        .publish(&env);

        Ok(receipt)
    }

    pub fn get_escrow(env: Env, escrow_id: u64) -> Result<Escrow, RabazError> {
        env.storage()
            .persistent()
            .get(&DataKey::Escrow(escrow_id))
            .ok_or(RabazError::EscrowNotFound)
    }

    pub fn get_agent_policy(env: Env, agent: Address) -> Result<AgentPolicy, RabazError> {
        let mut policy: AgentPolicy = env
            .storage()
            .persistent()
            .get(&DataKey::Policy(agent))
            .ok_or(RabazError::PolicyNotFound)?;
        roll_window_if_expired(&env, &mut policy);
        Ok(policy)
    }

    /// Lock full contract funds on-chain divided into percentage-based milestones summing to 10_000 bps (100%).
    pub fn create_milestone_contract(
        env: Env,
        payer: Address,
        contractor: Address,
        token: Address,
        total_amount: i128,
        title: String,
        milestones: Vec<MilestoneInput>,
    ) -> Result<MilestoneContract, RabazError> {
        require_initialized(&env)?;
        if total_amount <= 0 {
            return Err(RabazError::InvalidAmount);
        }
        let len = milestones.len();
        if len == 0 || len > 10 {
            return Err(RabazError::InvalidMilestones);
        }

        let mut total_bps: u32 = 0;
        for m in milestones.iter() {
            if m.bps == 0 {
                return Err(RabazError::InvalidMilestones);
            }
            total_bps = total_bps
                .checked_add(m.bps)
                .ok_or(RabazError::InvalidMilestones)?;
        }
        if total_bps != 10_000 {
            return Err(RabazError::InvalidMilestones);
        }

        payer.require_auth();

        let token_client = token::Client::new(&env, &token);
        token_client.transfer(&payer, &env.current_contract_address(), &total_amount);

        let mut items: Vec<MilestoneItem> = Vec::new(&env);
        let mut allocated: i128 = 0;
        for (i, m) in milestones.iter().enumerate() {
            let amt = if (i as u32) == len - 1 {
                total_amount - allocated
            } else {
                (total_amount * (m.bps as i128)) / BPS_DENOMINATOR
            };
            allocated += amt;
            items.push_back(MilestoneItem {
                title: m.title,
                bps: m.bps,
                amount: amt,
                status: MilestoneStatus::Pending,
            });
        }

        let id: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextMilestoneContractId)
            .unwrap_or(1);
        env.storage()
            .instance()
            .set(&DataKey::NextMilestoneContractId, &(id + 1));

        let mc = MilestoneContract {
            id,
            payer: payer.clone(),
            contractor: contractor.clone(),
            token,
            total_amount,
            released_amount: 0,
            refunded_amount: 0,
            title,
            milestones: items,
            created_at: env.ledger().timestamp(),
        };

        let key = DataKey::MilestoneContract(id);
        env.storage().persistent().set(&key, &mc);
        bump_persistent(&env, &key);
        bump_instance(&env);

        MilestoneContractCreated {
            contract_id: id,
            payer,
            contractor,
            total_amount,
            milestone_count: len,
        }
        .publish(&env);

        Ok(mc)
    }

    /// Payer verifies a milestone was met and releases that milestone's exact percentage to the contractor.
    pub fn approve_milestone(
        env: Env,
        contract_id: u64,
        milestone_index: u32,
    ) -> Result<PaymentReceipt, RabazError> {
        require_initialized(&env)?;
        let key = DataKey::MilestoneContract(contract_id);
        let mut mc: MilestoneContract = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(RabazError::MilestoneContractNotFound)?;

        if milestone_index >= mc.milestones.len() {
            return Err(RabazError::InvalidMilestones);
        }

        mc.payer.require_auth();

        let mut item = mc
            .milestones
            .get(milestone_index)
            .ok_or(RabazError::InvalidMilestones)?;
        if item.status != MilestoneStatus::Pending {
            return Err(RabazError::MilestoneNotPending);
        }

        let token_client = token::Client::new(&env, &mc.token);
        if item.amount > 0 {
            token_client.transfer(&env.current_contract_address(), &mc.contractor, &item.amount);
        }

        let paid_amount = item.amount;
        let memo = item.title.clone();
        item.status = MilestoneStatus::Paid;
        mc.milestones.set(milestone_index, item);
        mc.released_amount += paid_amount;

        env.storage().persistent().set(&key, &mc);
        bump_persistent(&env, &key);

        let receipt = store_receipt(
            &env,
            String::from_str(&env, "milestone_paid"),
            mc.payer,
            mc.token,
            paid_amount,
            memo,
        );

        MilestoneSettled {
            contract_id,
            milestone_index,
            receipt_id: receipt.id,
            approved: true,
            amount: paid_amount,
        }
        .publish(&env);

        Ok(receipt)
    }

    /// Payer marks a milestone as NOT met: contractor receives 0 and the milestone's locked funds are refunded to payer.
    pub fn reject_milestone(
        env: Env,
        contract_id: u64,
        milestone_index: u32,
    ) -> Result<PaymentReceipt, RabazError> {
        require_initialized(&env)?;
        let key = DataKey::MilestoneContract(contract_id);
        let mut mc: MilestoneContract = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(RabazError::MilestoneContractNotFound)?;

        if milestone_index >= mc.milestones.len() {
            return Err(RabazError::InvalidMilestones);
        }

        mc.payer.require_auth();

        let mut item = mc
            .milestones
            .get(milestone_index)
            .ok_or(RabazError::InvalidMilestones)?;
        if item.status != MilestoneStatus::Pending {
            return Err(RabazError::MilestoneNotPending);
        }

        let token_client = token::Client::new(&env, &mc.token);
        if item.amount > 0 {
            token_client.transfer(&env.current_contract_address(), &mc.payer, &item.amount);
        }

        let refunded_amount = item.amount;
        let memo = item.title.clone();
        item.status = MilestoneStatus::Rejected;
        mc.milestones.set(milestone_index, item);
        mc.refunded_amount += refunded_amount;

        env.storage().persistent().set(&key, &mc);
        bump_persistent(&env, &key);

        let receipt = store_receipt(
            &env,
            String::from_str(&env, "milestone_rejected"),
            mc.payer,
            mc.token,
            refunded_amount,
            memo,
        );

        MilestoneSettled {
            contract_id,
            milestone_index,
            receipt_id: receipt.id,
            approved: false,
            amount: refunded_amount,
        }
        .publish(&env);

        Ok(receipt)
    }

    pub fn get_milestone_contract(
        env: Env,
        contract_id: u64,
    ) -> Result<MilestoneContract, RabazError> {
        env.storage()
            .persistent()
            .get(&DataKey::MilestoneContract(contract_id))
            .ok_or(RabazError::MilestoneContractNotFound)
    }

    pub fn get_receipt(env: Env, receipt_id: u64) -> Result<PaymentReceipt, RabazError> {
        env.storage()
            .persistent()
            .get(&DataKey::Receipt(receipt_id))
            .ok_or(RabazError::ReceiptNotFound)
    }

    pub fn get_stats(env: Env) -> (u64, u64) {
        let next_escrow: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextEscrowId)
            .unwrap_or(1);
        let next_receipt: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextReceiptId)
            .unwrap_or(1);
        (next_escrow.saturating_sub(1), next_receipt.saturating_sub(1))
    }
}

fn require_initialized(env: &Env) -> Result<(), RabazError> {
    if !env.storage().instance().has(&DataKey::Admin) {
        return Err(RabazError::NotInitialized);
    }
    Ok(())
}

fn roll_window_if_expired(env: &Env, policy: &mut AgentPolicy) {
    let now = env.ledger().timestamp();
    if now.saturating_sub(policy.window_start) >= DAILY_WINDOW_SECS {
        policy.spent_in_window = 0;
        policy.window_start = now;
    }
}

fn store_receipt(
    env: &Env,
    kind: String,
    payer: Address,
    token: Address,
    total_amount: i128,
    memo: String,
) -> PaymentReceipt {
    let id: u64 = env
        .storage()
        .instance()
        .get(&DataKey::NextReceiptId)
        .unwrap_or(1);
    env.storage()
        .instance()
        .set(&DataKey::NextReceiptId, &(id + 1));

    let receipt = PaymentReceipt {
        id,
        kind,
        payer,
        token,
        total_amount,
        memo,
        timestamp: env.ledger().timestamp(),
    };
    let key = DataKey::Receipt(id);
    env.storage().persistent().set(&key, &receipt);
    bump_persistent(env, &key);
    bump_instance(env);
    receipt
}

fn bump_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_LIFETIME_THRESHOLD, INSTANCE_BUMP_AMOUNT);
}

fn bump_persistent(env: &Env, key: &DataKey) {
    env.storage()
        .persistent()
        .extend_ttl(key, PERSISTENT_LIFETIME_THRESHOLD, PERSISTENT_BUMP_AMOUNT);
}

#[cfg(test)]
mod test;
