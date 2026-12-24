# Launch v3

One fak.fun launch on Clarity 7, graduating into a faktory-pool-v3 pool, plus
`fakfun-core-v3`. `reference/` holds the live set (rendered with ticker TKN) and the
on-chain `fakfun-core-v2`, for diffing. Lines marked `;; param` are filled per launch.

| v3 file | from | what changed |
|---|---|---|
| `fakfun-core-v3.clar` | `fakfun-core-v2` | admin by propose + confirm; pool trait = pool v3 shape (`buy`, `sell`, `add-liquidity`, `remove-liquidity`, `get-reserves`); `execute` takes token + 2 limits and prints them; `set-pool-hash` / `register-canonical-pool` and `set-bonus-hash` / `register-canonical-dex` list a launch only if its pool / bonus code hash is the canonical one |
| `tkn-faktory-v3.clar` | `tkn-faktory` | Clarity 7; mints to the v3 dex and pre |
| `tkn-pre-faktory-v3.clar` | `tkn-pre-faktory` | `as-contract?` with exact allowances; `faktory1` / `faktory2` move by propose + confirm |
| `tkn-bonus-faktory-v3.clar` | `tkn-bonus-faktory` | no params (byte-identical): dex, token, token name and originator set once by the dex (`init-bonus`); `faktory` moves by propose + confirm; core logs best effort |
| `tkn-faktory-pool-v3.clar` | `faktory-pool-v3` | no params (byte-identical): `initialize-pool` callable only by the dex, which sets itself once (`set-dex`); no 1-unit asset probe |
| `tkn-faktory-dex-v3.clar` | `tkn-faktory-dex` | `as-contract?` graduation opens the pool with the curve's sats and tokens; `fee-receiver` / `g-receiver` / `faktory` move by propose + confirm; boot sets itself on pool and bonus, registers the launch and lists the pool on core |

## Dex boot (at deployment, tx-sender = admin SPV9K21)

1. `set-dex` on its pool: the dex becomes the only caller that can open it
2. `init-bonus` on its bonus: token, token name, originator
3. `register-canonical-dex` on core: checks the bonus code hash, then `register-dex`
4. `register-canonical-pool` on core: checks the pool code hash, then `register-pool`

Any failure aborts the dex deployment, so no dex exists without its pool and bonus
set and listed. The backend no longer sends `register-dex` / `register-pool`.

## Deploy order

Once: `fakfun-core-v3`, then admin `set-pool-hash` and `set-bonus-hash` (canonical
deployed bytes). Per launch: pre, token, bonus, pool, dex (same order as today).
All references are `.name`, so the deployer is SPV9K21.

## Status

- `clarinet check`: types pass; the local run stops at the dex boot because no hash is set
- stxer launch test not rerun on this version (last 59/59 was before the dex boot)
- BE generators for the v3 set not written yet
- Smart routers still need `approve-caller` on each pool; core-v3 is pre-approved at init
