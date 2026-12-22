#![cfg(test)]

use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::{Client as TokenClient, StellarAssetClient},
    Address, Env, String, Vec,
};

fn setup() -> (
    Env,
    RabazCoreContractClient<'static>,
    Address,
    TokenClient<'static>,
    StellarAssetClient<'static>,
    Address,
) {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
        li.timestamp = 1_765_900_000;
    });

    let contract_id = env.register(RabazCoreContract, ());
    let client = RabazCoreContractClient::new(&env, &contract_id);
    let admin = Address::generate(&env);
    client.initialize(&admin);

    let token_admin = Address::generate(&env);
    let token_id = env
        .register_stellar_asset_contract_v2(token_admin)
        .address();
    let token_client = TokenClient::new(&env, &token_id);
    let token_sac = StellarAssetClient::new(&env, &token_id);

    (env, client, token_id, token_client, token_sac, admin)
}

#[test]
fn test_double_initialize_rejected() {
    let (_, client, _, _, _, admin) = setup();
    let res = client.try_initialize(&admin);
    assert_eq!(res, Err(Ok(RabazError::AlreadyInitialized)));
}

#[test]
fn test_atomic_multi_split_payment() {
    let (env, client, token_id, token, sac, _) = setup();
    let payer = Address::generate(&env);
    let tunde = Address::generate(&env);
    let savings = Address::generate(&env);

    sac.mint(&payer, &1_000_000);

    let mut splits = Vec::new(&env);
    splits.push_back(SplitShare {
        recipient: tunde.clone(),
        bps: 8_000, // 80%
    });
    splits.push_back(SplitShare {
        recipient: savings.clone(),
        bps: 2_000, // 20%
    });

    let receipt = client.execute_split_payment(
        &payer,
        &token_id,
        &500_000,
        &splits,
        &String::from_str(&env, "Voice pay: $50 to Tunde + 20% savings"),
    );

    assert_eq!(receipt.id, 1);
    assert_eq!(token.balance(&payer), 500_000);
    assert_eq!(token.balance(&tunde), 400_000);
    assert_eq!(token.balance(&savings), 100_000);
    assert_eq!(client.get_receipt(&1).total_amount, 500_000);
}

#[test]
fn test_split_rejects_invalid_bps_and_zero_amount() {
    let (env, client, token_id, _, sac, _) = setup();
    let payer = Address::generate(&env);
    let r1 = Address::generate(&env);
    sac.mint(&payer, &1_000_000);

    // Empty splits rejected
    let empty: Vec<SplitShare> = Vec::new(&env);
    assert_eq!(
        client.try_execute_split_payment(
            &payer,
            &token_id,
            &100_000,
            &empty,
            &String::from_str(&env, "empty")
        ),
        Err(Ok(RabazError::InvalidSplits))
    );

    // Splits not summing to 10_000 rejected
    let mut bad_sum = Vec::new(&env);
    bad_sum.push_back(SplitShare {
        recipient: r1.clone(),
        bps: 9_000,
    });
    assert_eq!(
        client.try_execute_split_payment(
            &payer,
            &token_id,
            &100_000,
            &bad_sum,
            &String::from_str(&env, "bad sum")
        ),
        Err(Ok(RabazError::InvalidSplits))
    );

    // Zero / negative amount rejected
    let mut good = Vec::new(&env);
    good.push_back(SplitShare {
        recipient: r1,
        bps: 10_000,
    });
    assert_eq!(
        client.try_execute_split_payment(
            &payer,
            &token_id,
            &0,
            &good,
            &String::from_str(&env, "zero")
        ),
        Err(Ok(RabazError::InvalidAmount))
    );
}

#[test]
fn test_split_distributes_rounding_remainder_completely() {
    let (env, client, token_id, token, sac, _) = setup();
    let payer = Address::generate(&env);
    let a = Address::generate(&env);
    let b = Address::generate(&env);
    let c = Address::generate(&env);
    sac.mint(&payer, &100);

    let mut splits = Vec::new(&env);
    splits.push_back(SplitShare { recipient: a.clone(), bps: 3_333 });
    splits.push_back(SplitShare { recipient: b.clone(), bps: 3_333 });
    splits.push_back(SplitShare { recipient: c.clone(), bps: 3_334 });

    client.execute_split_payment(
        &payer,
        &token_id,
        &100,
        &splits,
        &String::from_str(&env, "3-way rounding"),
    );

    assert_eq!(token.balance(&payer), 0);
    assert_eq!(token.balance(&a) + token.balance(&b) + token.balance(&c), 100);
}

#[test]
fn test_escrow_create_and_release_with_split() {
    let (env, client, token_id, token, sac, _) = setup();
    let client_addr = Address::generate(&env);
    let maya = Address::generate(&env);
    let tax_vault = Address::generate(&env);

    sac.mint(&client_addr, &2_000_000);

    let escrow = client.create_escrow(
        &client_addr,
        &maya,
        &token_id,
        &1_000_000,
        &tax_vault,
        &1_000, // 10% auto-tax/savings split on release
        &String::from_str(&env, "Landing page design sprint"),
        &(1_765_900_000 + 86_400),
    );

    assert_eq!(escrow.id, 1);
    assert_eq!(escrow.status, EscrowStatus::Open);
    assert_eq!(token.balance(&client_addr), 1_000_000);

    let receipt = client.release_escrow(&1);
    assert_eq!(receipt.total_amount, 1_000_000);
    assert_eq!(token.balance(&maya), 900_000);
    assert_eq!(token.balance(&tax_vault), 100_000);
    assert_eq!(client.get_escrow(&1).status, EscrowStatus::Released);

    // Double release must fail cleanly
    assert_eq!(client.try_release_escrow(&1), Err(Ok(RabazError::EscrowNotOpen)));
}

#[test]
fn test_escrow_rejects_invalid_amount_and_split_bps() {
    let (env, client, token_id, _, sac, _) = setup();
    let payer = Address::generate(&env);
    let recipient = Address::generate(&env);
    sac.mint(&payer, &1_000_000);

    assert_eq!(
        client.try_create_escrow(
            &payer,
            &recipient,
            &token_id,
            &0,
            &recipient,
            &0,
            &String::from_str(&env, "zero"),
            &(1_765_900_000 + 3600),
        ),
        Err(Ok(RabazError::InvalidAmount))
    );

    assert_eq!(
        client.try_create_escrow(
            &payer,
            &recipient,
            &token_id,
            &500_000,
            &recipient,
            &10_000, // split_bps must be < 10_000
            &String::from_str(&env, "100% split"),
            &(1_765_900_000 + 3600),
        ),
        Err(Ok(RabazError::InvalidSplits))
    );
}

#[test]
fn test_escrow_refund_after_deadline() {
    let (env, client, token_id, token, sac, _) = setup();
    let payer = Address::generate(&env);
    let vendor = Address::generate(&env);

    sac.mint(&payer, &500_000);
    let deadline = 1_765_900_000 + 3_600;

    client.create_escrow(
        &payer,
        &vendor,
        &token_id,
        &500_000,
        &vendor,
        &0,
        &String::from_str(&env, "Unfulfilled deliverable"),
        &deadline,
    );

    // Too early -> rejected
    assert_eq!(
        client.try_refund_escrow(&1),
        Err(Ok(RabazError::DeadlineNotReached))
    );

    // After deadline -> refunded in full
    env.ledger().with_mut(|li| {
        li.timestamp = deadline + 1;
    });
    client.refund_escrow(&1);
    assert_eq!(token.balance(&payer), 500_000);
    assert_eq!(client.get_escrow(&1).status, EscrowStatus::Refunded);

    // Double refund rejected
    assert_eq!(
        client.try_refund_escrow(&1),
        Err(Ok(RabazError::EscrowNotOpen))
    );
}

#[test]
fn test_escrow_and_receipt_not_found() {
    let (_, client, _, _, _, _) = setup();
    assert_eq!(client.try_get_escrow(&999), Err(Ok(RabazError::EscrowNotFound)));
    assert_eq!(client.try_get_receipt(&999), Err(Ok(RabazError::ReceiptNotFound)));
    assert_eq!(client.get_stats(), (0, 0));
}

#[test]
fn test_agent_spend_guard_and_kill_switch() {
    let (env, client, token_id, token, sac, _) = setup();
    let owner = Address::generate(&env);
    let agent = Address::generate(&env);
    let approved_supplier = Address::generate(&env);
    let rogue_addr = Address::generate(&env);

    sac.mint(&agent, &1_000_000);

    let mut allowlist = Vec::new(&env);
    allowlist.push_back(approved_supplier.clone());

    client.set_agent_policy(&owner, &agent, &200_000, &300_000, &allowlist);

    // Rogue recipient rejected
    assert_eq!(
        client.try_agent_pay(
            &agent,
            &rogue_addr,
            &token_id,
            &50_000,
            &String::from_str(&env, "Unauthorized")
        ),
        Err(Ok(RabazError::RecipientNotAllowed))
    );

    // Over per-tx cap rejected
    assert_eq!(
        client.try_agent_pay(
            &agent,
            &approved_supplier,
            &token_id,
            &250_000,
            &String::from_str(&env, "Too big")
        ),
        Err(Ok(RabazError::TxLimitExceeded))
    );

    // Valid payment succeeds
    client.agent_pay(
        &agent,
        &approved_supplier,
        &token_id,
        &180_000,
        &String::from_str(&env, "Supplier invoice #42"),
    );
    assert_eq!(token.balance(&approved_supplier), 180_000);

    // Next payment of 150_000 exceeds 300_000 daily cap
    assert_eq!(
        client.try_agent_pay(
            &agent,
            &approved_supplier,
            &token_id,
            &150_000,
            &String::from_str(&env, "Over daily")
        ),
        Err(Ok(RabazError::DailyLimitExceeded))
    );

    // Kill-switch blocks even tiny valid payments
    client.set_agent_frozen(&agent, &true);
    assert_eq!(
        client.try_agent_pay(
            &agent,
            &approved_supplier,
            &token_id,
            &10_000,
            &String::from_str(&env, "Frozen attempt")
        ),
        Err(Ok(RabazError::AgentFrozen))
    );

    // After 24h + unfreeze -> works again!
    client.set_agent_frozen(&agent, &false);
    env.ledger().with_mut(|li| {
        li.timestamp += DAILY_WINDOW_SECS + 1;
    });
    client.agent_pay(
        &agent,
        &approved_supplier,
        &token_id,
        &150_000,
        &String::from_str(&env, "Next day invoice"),
    );
    assert_eq!(token.balance(&approved_supplier), 330_000);
}

#[test]
fn test_agent_policy_rejects_invalid_limits_and_unauthorized_overwrite() {
    let (env, client, _, _, _, _) = setup();
    let owner = Address::generate(&env);
    let attacker = Address::generate(&env);
    let agent = Address::generate(&env);
    let empty: Vec<Address> = Vec::new(&env);

    // max_per_tx > daily_limit rejected
    assert_eq!(
        client.try_set_agent_policy(&owner, &agent, &500_000, &100_000, &empty),
        Err(Ok(RabazError::InvalidAmount))
    );

    // Valid policy set by owner
    client.set_agent_policy(&owner, &agent, &100_000, &500_000, &empty);

    // Different caller cannot overwrite owner's policy
    assert_eq!(
        client.try_set_agent_policy(&attacker, &agent, &500_000, &500_000, &empty),
        Err(Ok(RabazError::Unauthorized))
    );
}
