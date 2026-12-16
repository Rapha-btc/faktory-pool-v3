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
