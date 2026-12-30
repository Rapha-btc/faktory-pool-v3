# faktory-pool-v3

Generic sBTC/token constant-product pool (Clarity 7), one contract per token.

## Design notes

### No emergency pause, by design
The pool is permissionless: nobody, not even Faktory, can stop trading or freeze LP funds. A pause switch would be an
admin key over everyone's money. `set-gated` is not a pause: the gate only filters contracts calling the pool; wallets
calling directly always pass. (Bounty mxlb8jqz: mxlcbipv, mxlcd0vz, mxm064i2.)

### Only initialize with standard tokens
The pool trusts the token it is initialized with. A non-standard token (fee-on-transfer, one that moves less than asked
or lies about the transfer) can drain the pool's sBTC through `sell`. That risk belongs to the token, not the pool: only
init with fak.fun standard SIP-010 tokens. (Bounty mxlb8jqz: mxn8e1kn, mxnb96c9, mxld14ll F-2.)

A token whose `transfer` can change after launch (upgradeable or data-driven) passes the init check, then freezes the
pool once it starts moving a second asset: every exact `with-ft` leg aborts u128. The pool cannot catch that, so every
token is vetted by us: either whitelisted through faktory core v3, or each pool deployed and listed by hand.
(Bounty mxo6zext: mxouuug2 F-1.)

### A paused token freezes LP exits
`remove-liquidity` pays out both sides, so if the token itself can be paused, LPs cannot withdraw while it is paused.
A design choice of the token, not a pool bug; fak.fun tokens have no pause. (Bounty mxlb8jqz: mxlcbipv F2.)

### The quote gives `user-out` next to `amount-out`
`get-exchange-quote` gives the sBTC side before the 0.1% Faktory fee on both sides (`amount-in` on a buy, `amount-out`
on a sell) and returns `fee` next to it. It also returns `user-out`, what reaches the user: `amount-out` on a buy
(fee already taken on the way in), `amount-out - fee` on a sell. Front ends show `user-out` and set `min-sbtc-out` /
`min-token-out` from it. Execution and print events already report the net amount. (Bounty mxlb8jqz: mxld14ll,
Elegant Jay.)

### Inbound token pulls are wrapped in `restrict-assets?`
`sell`, `add-liquidity` and `initialize-pool` pull the token by calling the token's own `transfer`, which runs with the
user as tx-sender. Each pull is wrapped in `restrict-assets?` on the user with `with-ft` for the exact amount: nothing else
(sBTC, LP, other tokens) can leave the user during that call. sBTC pulls are not wrapped: sBTC is a fixed, known,
immutable contract. Side effect: a wrong `asset` name already aborts init at the seed `add-liquidity`. (Bounty mxlb8jqz:
mxleyh9d, Sober Dex.)

### Admin and fee address move by propose + confirm
The admin (init, token URI, approved callers, gate) and the fee address are data-vars, not constants, so a key can
move (post-quantum migration, a lost key). The current address proposes the next one (`propose-admin`,
`propose-fee-to`, as contract-caller, so a multisig or smart wallet can do it); proposing again replaces the proposal,
proposing itself cancels it. Nothing changes until the next address confirms (`confirm-admin`, `confirm-fee-to`), so a
typo cannot lock the pool. The admin starts as the deployer, the fee address as the Faktory multisig SMH8.
`get-roles` shows both and any pending proposal. Same pattern as the CCIP-028 dev-pay contract.

## Tests

- `npm test` (clarinet simnet): `tests/roles.test.ts`, the propose + confirm flow for both roles.
- Mainnet fork (stxer), in the private review repo: `simulations/verify-pool-template-v3.cjs`, 51/51 on 2026-12-23
  (https://stxer.xyz/simulations/mainnet/f393ed2415fe75c985016d7e97da3e52): ceil LP fix, donation, sandwich caps, and
  T4: admin and fee address moves, old admin locked out, the next buy's fee reaches the new fee address.

## Smart routers v3

`live/` holds the smart routers and scans live in prod today, read from chain (SPV9K21). `contracts/<sym>-smart-faktory-v3.clar`
and `contracts/<sym>-smart-scan-v3.clar` are their forks for this pool and `fakfun-core-v3`. Compare one with its live
version, e.g. `code --diff live/pepe-smart-faktory.clar contracts/pepe-smart-faktory-v3.clar`.

What each fork changes, nothing else:

- `fakfun-core-v2` becomes `fakfun-core-v3`, the pool becomes `<sym>-faktory-pool-v3` (MIA still names `mia-pool-faktory-v3-3`).
- `execute` passes the token and `u0 u0` limits; slippage stays on the router's own min-out (`ERR-SLIPPAGE u1000`).
- Quotes read `get-exchange-quote` / `user-out`, reserves read `get-reserves-quote` (`sbtc`, `token`).
- The old 0.1% deduction on sells is gone: this pool already returns the net amount.
- Scans round the faktory fee up, like the pool.
- rock: the live router called its pool directly; the fork goes through core-v3, the only caller this pool accepts.
- b: the live router is old Clarity (`as-contract`). The fork uses `as-contract?`, each call allowed only the exact
  sBTC, STX or B amount it moves.

FAKFUN has no smart router: the reissued token trades only in its own pool, so there is no other route.

### Deploy copies

`contracts/deploy/` holds the bytes that get deployed: the pool and every smart / scan v3, comments stripped and
`clarinet format`. `DEPLOY=1 node simulations/sim-smart-v3.mjs` runs the sims on them; 2026-12-30, 44/44 for all 8
tokens (MIA https://stxer.xyz/simulations/mainnet/b1e5e444055f62a1ebea7f06188df17b,
B https://stxer.xyz/simulations/mainnet/769d35cd9862c0bad061f2faf60cee93). The faktory-dao backend deploys the pool
from `faktory-pool-v3` in `DEPLOYABLE_CONTRACTS` (pass `deployName`).

### Mainnet fork sims (stxer)

`node simulations/sim-smart-v3.mjs [sym ...]` (default: all). Per token, one session, all from the real deployer,
unversioned deploys (Clarity 7), nothing signed or broadcast:

1. Deploy the pool, the smart v3 and the scan v3.
2. The deployer buys 150k sats of the token on the external DEX through the smart (fak-ratio 0), to get the market price.
3. `initialize-pool-direct` with a 100k-sat seed at that price, then core-v3 `register-pool` (a non-admin call fails).
4. Quotes: scan snapshot = pool reserves; scan `fak-out` and smart `simulate-*` = the pool quote, at three sizes.
5. Trades from a real sBTC wallet: buy and sell in sBTC at the exact quote (quote + 1 fails `u1000`), 50/50 splits,
   `smart-buy` / `smart-sell`, and every STX route. core-v3 prints the buy for the registered pool.
6. After all trades: pool balances cover reserves, the router keeps no sBTC or token dust.

Results in `simulations/results/smart-v3-<sym>.json`. 2026-12-30, 44/44 each:

| Token | Sim |
|---|---|
| MIA | https://stxer.xyz/simulations/mainnet/e391caf5ebcae1b3c66cdb32471909d1 |
| FlatEarth | https://stxer.xyz/simulations/mainnet/bed0bb0b6aaa76bf4d8e0430bcad6685 |
| LEO | https://stxer.xyz/simulations/mainnet/6b9f896271bad01d94abcee66a41018d |
| LWB | https://stxer.xyz/simulations/mainnet/98d6b4d161cecf69e95f8ca8c2172333 |
| PEPE | https://stxer.xyz/simulations/mainnet/53f507dadecded0e8943685bf4bbd4b5 |
| ROCK | https://stxer.xyz/simulations/mainnet/a94b38bfe6a529baf46f8096cd1ad7cd |
| WELSH | https://stxer.xyz/simulations/mainnet/cd3d25bf02cf007c6a0e3431786147a2 |
| B | https://stxer.xyz/simulations/mainnet/0395e46af76cefa89bfc84d672936c65 |
