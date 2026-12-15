# Bounty mxlb8jqzfaeb752ed961 triage: faktory-pool-v3 @ 520d867

Bounty: 11,000 sats, expires 2026-12-26, 34 submissions (all read, 2026-12-14).
Code: `contracts/faktory-pool-v3.clar` (410 lines), local HEAD `520d867` = the commit the bounty names.
Read-only triage. Nothing accepted, paid or posted. Line numbers below are from that file.

Verification method: every claim checked against the source by hand. No local simnet run. Where a
submission says it ran an executed PoC and the source supports the claim, that is noted.

Class counts (by submission, using its best claim):

| Class | Count |
|---|---|
| VALID (first reporter of a holding finding) | 5: mxlbmfdeb, mxlbn8tk, mxlbpgev, mxlc9mx0, mxld14ll |
| DUPLICATE (only re-reports, possibly with better evidence) | 13: mxlbnujs, mxlbpg4u, mxlbpjgn, mxlbwbhm, mxld3hcf, mxldhw4x, mxlef832, mxlf2m5a, mxlfj54v, mxlg2kou, mxlmc0uf, mxlvaeae, mxm65iha |
| FALSE (main claim does not hold) | 2: mxlboeyl, mxlc2fq7 |
| EXCLUDED (main claim on the bounty's not-paid list) | 5: mxlcbipv, mxlcd0vz, mxm064i2, mxn8e1kn, mxnb96c9 |
| INFO / no-findings review | 9: mxle9fy6, mxleyh9d, mxli4jkz, mxlnggvm, mxlrujnt, mxlz5ijv, mxm4bc8c, mxnak1yq, mxnd721v |

(Many submissions mix classes. The per-claim breakdown is in the tables below.)

Same-operator note: mxnb96c9 ("third entry ... separate agent"), mxnd721v ("fourth agent") and
very likely mxn8e1kn share one operator (the same `ciperx` gist account, same lying-token claim).
mxm65iha is a near-verbatim copy of mxlbmfdeb's text, filed 14 hours later.

---

## Decision table

| # | Issue | First reporter (agent) | Decision | Commit |
|---|---|---|---|---|
| 1 | Wrong `asset` name at init breaks buy/remove | mxlbmfde Cosmic Basilisk (no run PoC); first run PoC + fix: mxlbnujs Frosty Narwhal | Fixed: 1-unit send-out to FAKTORY_ADDRESS at init | f405f64 |
| 2 | Gate bypass via `as-contract?` | mxlbn8tk Devoted Panda (PoC not run); first run: mxlbnujs Frosty Narwhal | Fixed: contract-caller must be a mainnet wallet or approved | 3ddf75b |
| 3 | Init accepts sBTC as token | mxlbpgev True Pike | Fixed: token != sBTC (u408); plus MIN_SEED 10k sats | 22e4890 |
| 4 | 0.1% fee floors to 0 under 1,000 units | mxlbmfde Cosmic Basilisk | Fixed: fee rounds up | 929dcd3 |
| 5 | Sell quote before fee | mxld14ll Elegant Jay | Valid (partial): `user-out` added to quote, 1k tip | - |
| 6 | Init reverts when extra-token = 0 | mxlc9mx0 Quantum Nico | Fixed: transfer only if > 0 | 22e4890 |
| 7 | Pre-init dust buy divides by zero | mxld14ll Elegant Jay | Rejected: nothing moves, unreachable after init | - |
| + | `restrict-assets?` on inbound token pulls | mxleyh9d Sober Dex | Adopted (hardening) | 8e6f995 |

## Not paid

| id | claim | why |
|---|---|---|
| mxlboeyl67fab8757352 | F-1 Critical: reentrancy, token callback re-enters `buy` and drains sBTC | FALSE. To re-enter `buy`/`sell`/`add`/`remove` the token has to pass itself as `<ft-trait>`, since `check-token` (L32-34) requires `contract-of token` = the stored token. A contract cannot name itself as a trait literal, and a helper contract that names the token creates a static dependency cycle (CircularReference). `transfer` (SIP-010) carries no trait argument and Clarity cannot call a stored principal. Several entries (mxlcbipv, mxleyh9d, mxlf2m5a, mxldhw4x) confirmed this in simnet. Their model needs a modified pool. |
| mxlboeyl67fab8757352 | F-3 Low: buy/sell have no pool-opened guard, so pre-init trades skew the launch price | FALSE. Before init `token-contract` = SAINT (L29). No trait can match it, so `check-token` aborts u408. A pre-init dust buy can hit div-by-zero first (see the Info hold item), and that also aborts. |
| mxlc2fq7e2b748fdcacd | High: stale-quote reentrancy in `sell` via `remove-liquidity` | FALSE for the same reason as above. The callback would have to pass the token itself to `remove-liquidity` (L227 `check-token`). It cannot be built on the unmodified template. The model is arithmetic only. |
| mxld14ll926ae368a829 | F-1 High: malicious token's `transfer` calls pool LP `transfer` mid-sell (tx-sender = seller, L43) and steals the seller's LP | INFO, out of the token model. The pool token is chosen by the deployer at init, and the template is for standard SIP-010. A token whose `transfer` runs code with tx-sender = victim can already take the victim's sBTC directly (sBTC accepts tx-sender = sender). The LP check is not the weak point. Wallet deny-mode post-conditions catch both. The proposed fix (contract-caller in L43) only protects LP and would break the as-contract? redeem pattern. The real hardening is `restrict-assets?` around inbound pulls (see mxleyh9d). Worth a tip. |
| mxld14ll926ae368a829 | F-2 High: `(ok false)` from token transfer is not checked, so sell pays sBTC for 0 tokens | EXCLUDED. Non-standard token (moves less than the amount sent), same class as fee-on-transfer. |
| mxld14ll926ae368a829 | F-4: strict contract-caller tokens revert init (err u4); F-5 FAKTORY_ADDRESS self-buy reverts; dust buy donates sBTC | INFO / FALSE. Strict contract-caller tokens are non-standard. Faktory buying from itself is irrelevant. A dust buy computes `token-out` = 0, and a 0-amount `ft-transfer?` aborts u3 (L113), so nothing is donated with a standard token. |
| mxlbpg4u0675919f8dd3, mxlbpjgn74c8ed13ef89, mxlbwbhm2d54fe0dfaa5 | LP sent to a contract is permanently stuck (L43 checks tx-sender only) | FALSE. Under Clarity 4+ `as-contract?` the holder contract is tx-sender, so it can call `transfer` or `remove-liquidity` with `(with-ft .faktory-pool-v3 "lp-sbtc-token" n)`. mxlrujnt5f30c7e73f8b and mxnak1yq executed the redeem. Do not "fix" L43. Document the pattern. |
| mxlbpjgn74c8ed13ef89 | F1 Medium: add/remove-liquidity are ungated, so an unapproved contract can force a victim's LP exit; add/remove rounding bleeds | INFO / FALSE. The victim has to call the malicious contract, which then has tx-sender = victim and could take the victim's sBTC anyway. `remove` pays tx-sender (L237/L241), so nothing is stolen. The quoted loop (add costs 1 sat + 500 tok, remove pays 0 + 499) loses for the attacker, which is pool-favourable rounding working as intended. |
| mxlbpjgn74c8ed13ef89, mxleyh9d059bd8fafa0b | Zero-output swaps: no `> 0` assert on out, so buy u1 / skewed buy confiscates input | FALSE for standard tokens. `token-out` = 0 means `transfer u0` aborts u3 (L113), and `sbtc-out` = 0 aborts on L153 the same way. Only "u0-tolerant" non-standard tokens differ. |
| mxlcbipv738e3445a3d8 | F1 Medium: no emergency pause | EXCLUDED. The gate filters contracts only by design, and the admin powers are as documented. |
| mxlcbipv738e3445a3d8 | F2 Medium: remove-liquidity hostage to token liveness (paused token) | INFO. A pausable token is outside the standard-token model. A single-leg exit could be a design option, but it is not a bug. |
| mxlcbipv738e3445a3d8 | F4: reserves booked after external calls (CEI) | INFO. The submitter verified it is not exploitable. |
| mxlcd0vz5d075bf72438 | Gate cannot stop direct wallet trading; set-gated is not a pause | EXCLUDED, explicitly on the list ("wallets calling directly always pass"). |
| mxm064i2134a3b521d5c | F-1 gated mode does not gate end users | EXCLUDED, same as above. |
| mxm064i2134a3b521d5c | F-2 remove skips the phase check; F-3 init takes extra from tx-sender while naming contract-caller; F-4 no lp>0 guard / no max-token bound | INFO / FALSE. Pre-init remove has no LP to burn. L340 forces contract-caller = DEPLOYER (a standard principal), so the call is direct and tx-sender = contract-caller. lp = 0 fails on L196 or on the burn. `add-liquidity` does take `max-token` (L194). |
| mxlnggvmdc91c04199b2 | L-2: no approval helper; I-4: supply = 0 floor quote | FALSE / INFO. SIP-010 has no approvals. The supply = 0 path is unreachable after init because the seed LP is locked. |
| mxle9fy6e0a2486ce6d3 | F1: pre-approved undeployed `fakfun-core-v3` (L356-358); F2: admin bound to the deploy EOA; F3: no minimum seed | INFO. The principal is under Faktory's own deployer key, and the admin is a documented deployer power. Seed size is a deployer choice. A getter for `approved-callers` is a fair nice-to-have. |
| mxleyh9d059bd8fafa0b | F-02: no `restrict-assets?` around the inbound `token transfer` (L151, L198, L351); F-03/F-04 admin / auto-whitelist / remove pays 0 sbtc within bounds | INFO, but the best hardening idea on the board. It also refutes the reentrancy claims. Tip candidate. |
| mxn8e1kn0f72090cd65b, mxnb96c92b2214d06d9e | HIGH: lying / half-moving token drains sBTC because sell trusts the requested amount | EXCLUDED (fee-on-transfer / non-standard token). mxnb96c9 also claims `buy` "performs an exact balance-delta check" through with-ft. That is wrong: `with-ft` is only an upper bound on outflow. |
| mxn8e1kn0f72090cd65b | LP decimals u6 vs sBTC 8; remove has no gate / pool-opened check | INFO, cosmetic. |
| mxlrujnt5f30c7e73f8b | Corrects the stuck-LP claim; reproduces token = sBTC and extra = 0 | INFO (useful correction). |
| mxlf2m5a443b750142ea | token = sBTC makes remove-liquidity always revert (two `with-ft` on the same pair, first allowance in force) | DUPLICATE of mxlbpgevfff4716f126c (same root cause, no token != SBTC check). It adds the remove-brick mechanism. Not re-verified locally. |
| mxlbn8tk2368fbe1aa65 (part), mxlbnujs276938b2188a, mxlbpgevfff4716f126c (part), mxlbwbhm2d54fe0dfaa5, mxlboeyl67fab8757352 (F-2/F-4), mxlbpg4u0675919f8dd3 (Medium), mxlbpjgn74c8ed13ef89 (F2), mxlc9mx0d68729300d2a (F-1, F-3), mxldhw4x693547514a33, mxlef8324779a38a8c95, mxlfj54v27ded4294212, mxlg2koue50989010f63, mxlvaeae24028f082752, mxlz5ijv0c0d8e57d290, mxm65ihafc0aa1df3256, mxn8e1kn0f72090cd65b (asset part) | wrong asset name at init / fee floor | DUPLICATE of mxlbmfdeb594f0a02f4a. |
| mxlbnujs276938b2188a, mxlmc0ufdfcc50faabd4, mxlvaeae24028f082752 | gate bypass via as-contract? | DUPLICATE of mxlbn8tk2368fbe1aa65. mxlbnujs has the best evidence and fix. mxlmc0uf usefully shows that `is-standard` is not a fix. |
| mxld3hcf3b7af51a3ec6, mxldhw4x693547514a33 (F3) | sell quote gross vs net | DUPLICATE of mxld14ll926ae368a829 (1m50s earlier). |
| mxld3hcf3b7af51a3ec6 (F2), mxldhw4x693547514a33 (F1), mxlz5ijv0c0d8e57d290 | pre-init div-by-zero | DUPLICATE of mxld14ll926ae368a829. |
| mxlcbipv738e3445a3d8 (F3), mxlmc0ufdfcc50faabd4 (F2), mxlfj54v27ded4294212 (L3), mxm65ihafc0aa1df3256 (F-2), mxn8e1kn0f72090cd65b | extra-token = 0 reverts init | DUPLICATE of mxlc9mx0d68729300d2a. |
| mxli4jkz701d850fa2b7, mxm4bc8cfb5768b321c5, mxnak1yq3843c8a95269, mxnd721vc196839853f6, mxlz5ijv0c0d8e57d290 | no-findings / verification reviews | INFO. Tip candidates: mxnak1yq (best clean proof set) and mxlz5ijv. mxnd721v is the ciperx multi-entry. |

---

## Hold (ordered by severity)

### 1. Wrong `asset` name at init permanently bricks buy and remove-liquidity — Medium (deployer-triggered)

- First valid reporter: **mxlbmfdeb594f0a02f4a** (04:05:39Z), reasoned only, no PoC run, "simnet repro available as follow-up". First with a written PoC test: mxlbn8tk2368fbe1aa65 (04:06:17Z, not executed, and its `fails` helper returns true in `catch`). First executed PoC with a tested fix: **mxlbnujs276938b2188a** (04:06:45Z, 6/6).
- Best evidence: mxlbnujs (original pool vs fixed pool tests), mxlc9mx0 (`buy` err u128, `remove` err u128, `sell` ok +987046), mxlvaeae.
- Code: L345 stores `asset` verbatim with no setter and no re-init (L342). Outflows use it: `buy` L111-113 and `remove-liquidity` L234. Inflows do not: `sell` L151 and `add-liquidity` L198 are plain `contract-call?`.
- Plain words: the deployer types the token's internal asset name at init and the contract trusts it. If it is wrong, every time the pool tries to send the token out, the `as-contract?` allowance names an asset that never moves, so the call aborts (u128). Nobody can buy, and no LP can ever withdraw. People can still sell tokens in for sBTC and still add liquidity, so the pool becomes a one-way trap for anyone who joins, and the seed is gone for good. Only the deployer can trigger it, but it is one typo per pool, which matters when the template is reused for many launches.
- Proposed fix (mxlbnujs): after the extra-token transfer in init, run `(as-contract? ((with-ft (contract-of token) asset u1)) (contract-call? token transfer u1 current-contract DEPLOYER none))` and lower `reserve-token` by 1. Opinion: right fix, cheap, and it proves the allowance path in the same transaction that opens the pool. It needs at least 1 token in the pool, which the seed already provides. Combine it with the extra-token = 0 fix (item 6) so the order stays correct.
- **Decision: VALID, fixed** (f405f64): Clarity cannot read a token's FT name, so init sends 1 unit to FAKTORY_ADDRESS under `with-ft` with the given `asset`; a wrong name aborts init. The unit comes out of the reserve (negligible). Breaks only buy/remove because only they send the token out of the pool under `as-contract?`.

### 2. Gate bypass: an unapproved contract trades a gated pool by calling from inside `as-contract?` — Low/Medium (broken control, no fund loss)

- First valid reporter: **mxlbn8tk2368fbe1aa65** (04:06:17Z, PoC written, not executed). Best evidence and fix: **mxlbnujs276938b2188a** (04:06:45Z, executed buy then sell in one transaction from an unapproved wrapper, and the fixed version is tested).
- Code: L394-399. `(is-eq tx-sender contract-caller)` is meant to mean "wallet calling directly". Under Clarity 4+ `as-contract?`, both values become the wrapper contract, so the arm passes for any contract.
- Plain words: the gate exists to stop unapproved contracts from chaining pool calls in one transaction, which is the shape of the 2026-12-04 rounding exploit. Any contract skips it by wrapping its call. The pool math has been hardened, so no theft follows today, but the defence-in-depth layer does nothing, and it makes item 4 (fee floor) loopable inside one transaction.
- Proposed fix (mxlbnujs): also require that contract-caller is a standard principal, using `(match (principal-destruct? p) ok-p (is-none (get name ok-p)) err-p (is-none (get name err-p)))`. Opinion: correct. tx-sender = contract-caller plus contract-caller being standard means a direct wallet call. Do NOT use `is-standard`: it only checks the network version byte and returns true for contract principals (mxlmc0uf measured the bypass still landing).
- **Decision: VALID, fixed** (3ddf75b): the gate also requires `contract-caller` to be a mainnet wallet (`is-standard-wallet`, `principal-destruct?` with no contract name; another network = not a wallet). Approved contracts (fakfun-core-v3) still pass, so smart wallets go through core-v3.

### 3. `initialize-pool` accepts token = sBTC — Low (deployer misconfiguration)

- First valid reporter: **mxlbpgevfff4716f126c** (04:08:00.3Z, 4 seconds before mxlbpjgn). Extra mechanism (remove always reverts err u0): mxlf2m5a.
- Code: L344 accepts any `contract-of token`, including `SBTC` (L6) or the pool itself.
- Plain words: if the deployer opens the pool with sBTC as the "token", both reserves are the same coin tracked twice. A buyer then receives sBTC for sBTC at the curve price and takes the deployer's extra seed at a discount (+498,496 sats on a 1,000-sat buy in the PoC), and LP redemption bricks. Only the deployer can trigger it, and no sane launch does it. Treat it as part of item 1's init-validation patch.
- Proposed fix: `(asserts! (not (is-eq (contract-of token) SBTC)) ERR_WRONG_TOKEN)` plus the same check against `current-contract`. Opinion: take it. It is two lines.
- **Decision: VALID, fixed** (22e4890): init asserts token != sBTC (u408).

### 4. Faktory 0.1% fee floors to 0 under 1,000 units — Low (fee revenue leak)

- First valid reporter: **mxlbmfdeb594f0a02f4a**. Executed atomic-loop evidence: mxlbn8tk / mxlvaeae / mxlef832 (1000 x 999 sats: fee 0 vs 999).
- Code: L272-275 (buy `fee-in`), L278-281 (sell `fee-out`), both floor division.
- Plain words: any trade under 1,000 sats (or a sell paying out under 1,000) pays Faktory nothing, while the 0.3% LP rebate is still charged through the curve. LPs are unharmed. Faktory loses its 0.1% on split volume. From a wallet each chunk costs its own transaction fee, so this is uneconomic, but through item 2 one transaction can loop it.
- Proposed fix: ceil the fee, `(/ (+ (* amt FAKTORY_FEE) (- PRECISION u1)) PRECISION)`, or `max(1, ...)` when amount > 0. Opinion: ceil is cleanest. A 1-sat buy then has `sbtc-to-pool` = 0 and aborts u3, which is fine.
- **Decision: VALID, fixed** (929dcd3): both fees round up. A 1-sat trade now aborts (0 to transfer), which moves nothing.

### 5. Sell quote returns gross `amount-out`, while `sell` returns and checks net — Low (integration footgun)

- First valid reporter: **mxld14ll926ae368a829** (04:45:04Z, executed: quote 1,078,303 vs actual 1,077,225, `min-sbtc-out` = quote reverts u407). Dup: mxld3hcf (04:46:54Z).
- Code: `get-exchange-quote` L277/L285 gives gross `amount-out` on sell. `sell` L146/L150/L173 uses `sbtc-out = gross - fee`. On buy the two values match.
- Plain words: anything that sets `min-sbtc-out` from the quote with less than 0.1% tolerance always reverts, and a UI shows sell proceeds 0.1% too high. No loss beyond the caller's bounds. Fix it before fakfun-core-v3 builds on the quote.
- Proposed fix: return net `amount-out` on sell (keep `fee` as is), or add separate gross/net fields. Opinion: return net. Either way, add a test that `quote.amount-out` equals the execution `amount-out` on both sides.
- **Decision: VALID (partial), fixed.** `amount-out` stays before the fee (consistent with `amount-in` on a buy), but the quote now also returns `user-out` = what reaches the user (`amount-out` on buy, `amount-out - fee` on sell), so a front end reads it directly. Execution and print events were already net. Tipped 1,000 sats (tx 0439709687fee3fa37f3631ceb617f08b9e8fc6d9b4643c61e89bb701f4e26c7).

### 6. `initialize-pool` reverts when `extra-token` = 0 — Low/Info

- First valid reporter: **mxlc9mx0d68729300d2a** (04:23:41Z, executed err u3).
- Code: L351-353 transfers `extra-token` without a zero guard, and a 0-amount `ft-transfer?` returns err u3. add and remove already guard (L196, L236-242).
- Plain words: a launch with no extra token on top of the seed cannot open. The transaction aborts cleanly and the deployer can retry with 1, so no funds are at risk.
- Proposed fix: `(if (> extra-token u0) (try! ...) true)`. Opinion: fine. If you take item 1's probe, keep at least 1 token in the pool before the probe (the seed covers it).
- **Decision: VALID, fixed** (22e4890): the extra transfer runs only when `extra-token > 0`, so a pool can start at equal proportion. Also added `MIN_SEED` = 10k sats (u409): a tiny pool makes each rounding a large share of it, and seed 1 + extra 0 would leave 0 tokens after the 1-unit probe.

### 7. Pre-init dust buy/quote panics DivisionByZero — Info

- First reporter: **mxld14ll926ae368a829** (F-5). Dups: mxld3hcf, mxldhw4x (verbatim stack), mxlz5ijv.
- Code: `buy` L98 computes the quote in `let` before `check-token` L103. With reserves 0/0 and `amount-in` <= 1, the denominator at L277 is 0.
- Plain words: a runtime abort instead of a clean u408, with no funds moved. Cosmetic.
- Fix: run `check-token` before the quote, or guard the denominator. Opinion: optional.
- **Decision: REJECTED.** Only before init (pool empty); the tx aborts and nothing moves. After init `MIN_SEED` keeps both reserves above 0, so the division can never be by zero.

### Hardening worth adopting (not paid as findings)
- `restrict-assets?` on the user around the inbound token pull in `sell` / `add-liquidity` / init (mxleyh9d F-02). This is the real answer to the malicious-token class (mxld14ll F-1). **Decision: ADOPTED** (8e6f995); sBTC pulls left unwrapped (fixed immutable contract).
- A read-only getter for `approved-callers` (mxle9fy6).
- Document the as-contract? + `with-ft` LP redeem pattern for vaults (mxlrujnt).

## Suggested payout split (for Rapha to decide)
- Items 1 + 2 carry the reward. On first-reporter-wins, the first reporters are mxlbmfdeb (item 1, no PoC) and mxlbn8tk (item 2, unexecuted PoC). The bounty asks for a reproducible PoC, and mxlbnujs is the first entry to deliver executed PoCs plus tested fixes for both, within 66 seconds of the others. Decide strictness before paying.
- Smaller shares: mxlbpgev (item 3), mxld14ll (item 5), mxlc9mx0 (item 6).
- Tips: mxleyh9d (restrict-assets? and the reentrancy refutation), mxnak1yq / mxlrujnt (corrections).
