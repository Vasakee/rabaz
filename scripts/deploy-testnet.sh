#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONTRACT_DIR="$ROOT_DIR/contracts/rabaz-core"
WASM_PATH="$CONTRACT_DIR/target/wasm32v1-none/release/rabaz_core.wasm"

echo "==> 1. Building Protocol 30 Soroban contract (rabaz-core)..."
(cd "$CONTRACT_DIR" && stellar contract build)

echo "==> 2. Ensuring funded Testnet identities..."
for ID in rabaz-admin rabaz-agent rabaz-tunde rabaz-maya rabaz-savings; do
  if ! stellar keys address "$ID" >/dev/null 2>&1; then
    stellar keys generate "$ID" --network testnet --fund
  fi
done

ADMIN_ADDR="$(stellar keys address rabaz-admin)"
AGENT_ADDR="$(stellar keys address rabaz-agent)"
TUNDE_ADDR="$(stellar keys address rabaz-tunde)"
MAYA_ADDR="$(stellar keys address rabaz-maya)"
SAVINGS_ADDR="$(stellar keys address rabaz-savings)"

echo "==> 3. Deploying rabaz-core to Stellar Testnet..."
CONTRACT_ID="$(stellar contract deploy \
  --wasm "$WASM_PATH" \
  --source rabaz-admin \
  --network testnet)"
echo "Deployed RABAZ_CONTRACT_ID=$CONTRACT_ID"

echo "==> 4. Initializing rabaz-core..."
stellar contract invoke \
  --id "$CONTRACT_ID" \
  --source rabaz-admin \
  --network testnet \
  -- initialize --admin "$ADMIN_ADDR"

XLM_SAC="$(stellar contract id asset --asset native --network testnet)"

echo "==> 5. Setting default AI Agent SpendGuard policy on-chain..."
stellar contract invoke \
  --id "$CONTRACT_ID" \
  --source rabaz-admin \
  --network testnet \
  -- set_agent_policy \
  --owner "$ADMIN_ADDR" \
  --agent "$AGENT_ADDR" \
  --max_per_tx 50000000 \
  --daily_limit 200000000 \
  --allowed_recipients "[\"$TUNDE_ADDR\",\"$MAYA_ADDR\",\"$SAVINGS_ADDR\"]"

ENV_FILE="$ROOT_DIR/app/.env.local"
cat > "$ENV_FILE" <<EOF
RABAZ_CONTRACT_ID=$CONTRACT_ID
RABAZ_XLM_SAC=$XLM_SAC
RABAZ_ADMIN_ADDR=$ADMIN_ADDR
RABAZ_AGENT_ADDR=$AGENT_ADDR
RABAZ_TUNDE_ADDR=$TUNDE_ADDR
RABAZ_MAYA_ADDR=$MAYA_ADDR
RABAZ_SAVINGS_ADDR=$SAVINGS_ADDR
EOF

echo ""
echo "=========================================="
echo "rabaz-core deployed to Stellar Testnet!"
echo "Wrote $ENV_FILE"
echo "CONTRACT_ID=$CONTRACT_ID"
echo "=========================================="
