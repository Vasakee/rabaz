# AGENTS.md — Running & Verifying rabaz

## Quick Commands
1. **Run Soroban contract tests:**
   ```bash
   cargo test --manifest-path contracts/rabaz-core/Cargo.toml
   ```
2. **Build Protocol 30 WASM:**
   ```bash
   cd contracts/rabaz-core && stellar contract build
   ```
3. **Start the Next.js app:**
   ```bash
   npm --prefix app install
   npm run dev
   ```
   App listens on `http://localhost:3001`.
