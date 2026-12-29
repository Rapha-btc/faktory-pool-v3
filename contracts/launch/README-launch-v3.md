# Launch v3

One fak.fun launch on Clarity 7, graduating into a faktory-pool-v3 pool, plus
`fakfun-core-v3`. `reference/` holds the live set (rendered with ticker TKN) and the
on-chain `fakfun-core-v2`, for diffing.

The token is the only contract with params (lines marked `;; param`). Pre, bonus, pool
and dex are the same bytes for every launch, and core-v3 checks all four code hashes.

| v3 file | from | what changed |
|---|---|---|
| `faktory-dex-trait-v3.clar` | `faktory-dex-trait-v2` | `buy` takes token, pre, pool, bonus; `sell` takes token, pre. `pre-trait` = what core and the dex call on the pre; `pool-trait` = core's pool functions (`buy`, `sell`, `add-liquidity`, `remove-liquidity`, `get-reserves`) plus `set-dex` and `initialize-pool` |
| `fakfun-core-v3.clar` | `fakfun-core-v2` | admin by propose + confirm; uses the trait v3 `pool-trait` and `pre-trait`; `execute` takes token + 2 limits and prints them; `place-order` passes pre, pool, bonus to the dex; `register-canonical-launch` checks the dex, pre, bonus and pool code hashes (`set-dex-hash`, `set-pre-hash`, `set-bonus-hash`, `set-pool-hash`), calls `init-dex` with them, then `register-dex` + `register-pool` |
| `tkn-faktory-v3.clar` | `tkn-faktory` | Clarity 7; deployed last: mints to the dex and pre, calls `register-canonical-launch` (one list of dex, pre, bonus, pool) |
| `tkn-pre-faktory-v3.clar` | `tkn-pre-faktory` | no params: token, token name and dex set once by the dex (`init-pre`); `as-contract?` with exact allowances; `faktory1` / `faktory2` move by propose + confirm |
| `tkn-bonus-faktory-v3.clar` | `tkn-bonus-faktory` | no params: dex, token, token name and originator set once by the dex (`init-bonus`); `faktory` moves by propose + confirm; core logs best effort |
| `tkn-faktory-pool-v3.clar` | `faktory-pool-v3` | no params: `initialize-pool` callable only by the dex, which sets itself once (`set-dex`); LP name / symbol are constants (`sBTC-TOKEN lp-token` / `sBTC-TOKEN`); no 1-unit asset probe |
| `tkn-faktory-dex-v3.clar` | `tkn-faktory-dex` | no params: `init-dex` (called by core `register-canonical-launch` only) stores token, token name, pre, pool, bonus and sets the dex on them (`set-dex`, `init-pre`, `init-bonus`); `buy` / `sell` / `open-market` check the trait arguments against them; `as-contract?` graduation; `fee-receiver` / `g-receiver` / `faktory` move by propose + confirm |

The generic pool (`contracts/faktory-pool-v3.clar`, e.g. MIA) is opened by its admin
with `initialize-pool-direct`; its `set-dex` and `initialize-pool` do nothing and exist
only so it matches the trait v3 `pool-trait` core-v3 takes.

## Token boot (at deployment, tx-sender = admin SPV9K21)

1. mint 80% to the dex, 20% to the pre
2. `register-canonical-launch` on core: checks the 4 code hashes, calls `init-dex` on the
   dex with that same pre, pool and bonus (the dex then calls `set-dex` on the pool,
   `init-pre` on the pre and `init-bonus` on the bonus, each stores the dex as its
   caller), then `register-dex` and `register-pool`

`unwrap-panic` everywhere: any failure aborts the token deployment, so no launch
exists half set. The backend no longer sends `register-dex` / `register-pool`.

## Deploy order

Once: `faktory-dex-trait-v3`, `fakfun-core-v3`, then admin `set-dex-hash`,
`set-pre-hash`, `set-bonus-hash`, `set-pool-hash` (canonical deployed bytes).
Per launch: pre, bonus, pool, dex (identical), then the token. All references are
`.name`, so the deployer is SPV9K21.

## Status

- `clarinet check`: types pass; the local run stops at the token boot because no hash
  is set (passes with the hash check forced true). The repo-level check needs
  `faktory-dex-trait-v3` deployed (the pools `impl-trait` it)
- stxer mainnet fork, full launch on this version: 95/95 pass,
  https://stxer.xyz/simulations/mainnet/5df973c1d4daeb0cb23614b1898bcae9 (deploy in
  order with the 4 hashes, token boot, no init replay, non-admin / non-canonical
  registration refused, fake pre / pool refused, 20 seats, curve buy + sell,
  graduation, pool trades via core `execute` and a wallet, claim, fee airdrop; plus
  the bounty my2hram9 fixes: no seat before the token boot, register-canonical-launch
  wires the dex, gated core refuses an `as-contract?` wrapper, a contract the admin
  calls cannot act as admin, graduation from 2 sats under target with the `get-in`
  quote, duplicate bonus refused, `sell` returns the net)
- BE generators for the v3 set not written yet; routers, frontend and backend must
  call `buy` / `sell` / `place-order` with the extra trait arguments
