# Next: every param in the token (byte-identical dex and pre)

**Status: done** (see README-launch-v3.md). Kept as the design note.

Goal: the token is the only contract of a launch with params (its ticker is in
`define-fungible-token`, so it can never be byte-identical). Pre, bonus, pool and dex
become the same bytes for every launch, and core-v3 checks all four code hashes.

Today pool and bonus are already byte-identical: the dex sets itself on them from its
boot. The dex and the pre still carry params.

## Why the dex has params today

A Clarity `contract-call?` needs either a literal contract or a trait argument; it
cannot call a principal stored in a data-var. The dex calls its launch contracts with
literals:

| dex call | where |
|---|---|
| `.tkn-pre-faktory-v3 create-fees-receipt` | `buy`, `sell` |
| `.tkn-pre-faktory-v3 toggle-bonded` | graduating `buy` |
| `.tkn-pre-faktory-v3 is-market-open` | `open-market` |
| `.tkn-faktory-pool-v3 initialize-pool` | graduating `buy` |
| `.tkn-bonus-faktory-v3 deposit-bonus` | graduating `buy` |
| `with-ft .tkn-faktory-pool-v3 "lp-sbtc-token"` | graduating `buy` (an expression would do) |

Plus the constants `DEX-TOKEN`, `TOKEN_NAME`, `ORIGINATOR`, the LP name/symbol and the
pool URI.

## What it takes

1. **New dex trait** (`faktory-dex-trait-v3`): `buy` and `sell` take the pre, pool and
   bonus as trait arguments next to the token, e.g.
   `(buy (<token> <pre> <pool> <bonus> uint))`; the dex checks each `contract-of`
   against what it stored at init. `open-market` takes the pre.
2. **Dex init instead of constants**: `init-dex` stores token, token name, originator,
   pre, pool, bonus, LP name/symbol, pool URI, once, under the same guard as
   `set-dex` (tx-sender = deployer, caller = a contract, not done yet). The dex boot
   steps (set-dex, init-bonus, register on core) move into `init-dex`.
3. **Pre init**: `TOKEN-DAO`, `DEX-DAO`, `TOKEN_NAME` become data-vars set once by the
   dex (`init-pre`), like `init-bonus`.
4. **Token deployed last**: order becomes pre, bonus, pool, dex (all identical), then
   the token. Its boot mints 80% to the dex and 20% to the pre, then calls
   `init-dex` with every launch param. The token is then the only contract the
   backend renders.
5. **core-v3**: `place-order` (and `process`, `process-claim` if the pre trait changes)
   pass the extra traits; `register-canonical-dex` checks the dex and pre hashes too
   (`dex-hash`, `pre-hash` next to `pool-hash`, `bonus-hash`).
6. **Callers**: smart routers, the frontend and the backend call `buy` / `sell` with
   the extra trait arguments.

## Cost

The dex trait change touches core-v3, every router, the frontend and the backend. The
gain: one rendered contract per launch (the token), and core can prove every other
contract of the launch is the canonical code.
