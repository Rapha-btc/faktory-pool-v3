
    ;; fak.fun DEX @version 3.0 (Clarity 7)
    ;; Graduation seeds tkn-faktory-pool-v3 (a faktory-pool-v3 fork only the
    ;; dex set on it can open).

    (impl-trait 'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.faktory-dex-trait-v3.dex-trait)
    (use-trait token-trait 'SP3XXMS38VTAWTVPE5682XSBFXPTH7XCPEBTX8AN2.faktory-trait-v1.sip-010-trait) 
    (use-trait pre-trait 'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.faktory-dex-trait-v3.pre-trait)
    (use-trait pool-trait 'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.faktory-dex-trait-v3.pool-trait)
    (use-trait bonus-trait 'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.faktory-dex-trait-v3.bonus-trait)
    
    (define-constant ERR-MARKET-CLOSED (err u1001))
    (define-constant ERR-STX-NON-POSITIVE (err u1002))
    (define-constant ERR-STX-BALANCE-TOO-LOW (err u1003))
    (define-constant ERR-FT-NON-POSITIVE (err u1004))
    (define-constant ERR-FETCHING-BUY-INFO (err u1005)) 
    (define-constant ERR-FETCHING-SELL-INFO (err u1006)) 
    (define-constant ERR-AMOUNT-TOO-HIGH (err u1007))
    (define-constant ERR-AMOUNT-TOO-LOW (err u1008)) 
    (define-constant ERR-TOKEN-NOT-AUTH (err u401))
    (define-constant ERR-WRONG-LAUNCH (err u1010))
    
  
;; Fee addresses: each moves only by propose (current address) + confirm (next
;; address), like the pool's admin and fee address
(define-data-var fee-receiver principal 'SMHAVPYZ8BVD0BHBBQGY5AQVVGNQY4TNHAKGPYP)
(define-data-var next-fee-receiver (optional principal) none)
(define-data-var g-receiver principal 'SM3NY5HXXRNCHS1B65R78CYAC1TQ6DEMN3C0DN74S)
(define-data-var next-g-receiver (optional principal) none)
(define-data-var faktory principal 'SMH8FRN30ERW1SX26NJTJCKTDR3H27NRJ6W75WQE)
(define-data-var next-faktory (optional principal) none)
(define-constant ERR-NOT-PROPOSED (err u1009))
    ;; the launch's pre, pool and bonus: set once by init-dex (no params)
    (define-constant DEPLOYER tx-sender)
    (define-constant SAINT 'SP000000000000000000002Q6VF78)
    (define-data-var token-contract principal SAINT)
    (define-data-var token-name (string-ascii 128) "")
    (define-data-var pre-contract principal SAINT)
    (define-data-var pool-contract principal SAINT)
    (define-data-var bonus-contract principal SAINT)

    ;; called once by core register-canonical-launch, from the token's deployment
    ;; (tx-sender = deployer, contract-caller = core, token = core's caller), with
    ;; the same pre, pool and bonus core hash-checked. The dex then sets itself on
    ;; its pool, pre and bonus (each stores its caller, this dex)
    (define-public (init-dex (token principal) (name (string-ascii 128)) (originator principal)
                             (pre <pre-trait>) (pool <pool-trait>) (bonus <bonus-trait>))
      (begin
        (asserts! (is-eq tx-sender DEPLOYER) ERR-TOKEN-NOT-AUTH)
        (asserts! (is-eq contract-caller .fakfun-core-v3) ERR-TOKEN-NOT-AUTH)
        (asserts! (not (is-eq token tx-sender)) ERR-TOKEN-NOT-AUTH)
        (asserts! (is-eq (var-get pre-contract) SAINT) ERR-TOKEN-NOT-AUTH)
        (asserts! (not (is-eq (contract-of pre) SAINT)) ERR-WRONG-LAUNCH)
        (var-set token-contract token)
        (var-set token-name name)
        (var-set pre-contract (contract-of pre))
        (var-set pool-contract (contract-of pool))
        (var-set bonus-contract (contract-of bonus))
        (try! (contract-call? pool set-dex))
        (try! (contract-call? pre init-pre token name))
        (try! (contract-call? bonus init-bonus token name originator))
        (print { type: "init-dex", token: token, token-name: name, originator: originator,
                 pre: (contract-of pre), pool: (contract-of pool), bonus: (contract-of bonus) })
        (ok true)))
    (define-constant SBTC 'SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token)
    (define-constant SBTC_NAME "sbtc-token")
  
    ;; token constants
    (define-constant TARGET_STX u21000000)
    (define-constant FAK_STX u4000000) ;; this will be 4M satoshis
    (define-constant GRAD-FEE u400000)
    (define-constant DEX-AMOUNT u1000000) 
    
    ;; data vars
    (define-data-var open bool false)
    (define-data-var bonded bool false)
    (define-data-var fak-ustx uint u0)
    (define-data-var ft-balance uint u0)
    (define-data-var stx-balance uint u0)
    (define-data-var premium uint u20)
    
    (define-public (buy (ft <token-trait>) (pre <pre-trait>) (pool <pool-trait>) (bonus <bonus-trait>) (ubtc uint))
      (begin
        (asserts! (is-eq (var-get pre-contract) (contract-of pre)) ERR-WRONG-LAUNCH)
        (asserts! (is-eq (var-get pool-contract) (contract-of pool)) ERR-WRONG-LAUNCH)
        (asserts! (is-eq (var-get bonus-contract) (contract-of bonus)) ERR-WRONG-LAUNCH)
        (and (not (var-get open)) (try! (open-market pre)))
        (asserts! (is-eq (var-get token-contract) (contract-of ft)) ERR-TOKEN-NOT-AUTH)
        (asserts! (var-get open) ERR-MARKET-CLOSED)
        (asserts! (>= ubtc u4) ERR-STX-NON-POSITIVE)
        (let (
              (in-info (unwrap! (get-in ubtc) ERR-FETCHING-BUY-INFO))
              (total-stx (get total-stx in-info))
              (total-stk (get total-stk in-info))
              (total-ft (get ft-balance in-info))
              (k (get k in-info))
              (fee (get fee in-info))
              (pre-fee (/ (* fee u40) u100))
              (stx-in (get stx-in in-info))
              (new-stk (get new-stk in-info))
              (new-ft (get new-ft in-info))
              (tokens-out (get tokens-out in-info))
              (new-stx (get new-stx in-info))
              (ft-receiver tx-sender)
              (stx-max (/ (* (get stx-to-grad in-info) u115) u100))
              )
          (asserts! (<= ubtc stx-max) ERR-AMOUNT-TOO-HIGH)
          (try! (contract-call? SBTC 
                      transfer (- fee pre-fee) tx-sender (var-get fee-receiver) none))
          (try! (contract-call? SBTC 
                      transfer pre-fee tx-sender (contract-of pre) none))
          (try! (contract-call? pre create-fees-receipt pre-fee))
          (try! (contract-call? SBTC 
                      transfer stx-in tx-sender current-contract none))
          (try! (as-contract? ((with-ft (var-get token-contract) (var-get token-name) tokens-out))
            (try! (contract-call? ft transfer tokens-out current-contract ft-receiver none))))
          (if (>= new-stx TARGET_STX)
              (let ((premium-amount (/ (* new-ft (var-get premium)) u100))
                    (amm-amount (- new-ft premium-amount))
                    (agent-amount (/ (* premium-amount u60) u100))
                    (originator-amount (- premium-amount agent-amount))
                    (amm-ustx (- new-stx GRAD-FEE)))
                ;; one allowance for everything graduation sends: the bonus and the
                ;; pool's tokens, the pool's sBTC and the graduation fee, and the
                ;; seed LP the pool mints to this dex then locks at SAINT
                (try! (as-contract? ((with-ft (var-get token-contract) (var-get token-name) (+ premium-amount amm-amount))
                                     (with-ft SBTC SBTC_NAME (+ amm-ustx GRAD-FEE))
                                     (with-ft (contract-of pool) "lp-sbtc-token" amm-ustx))
                  (try! (contract-call? ft transfer premium-amount current-contract (contract-of bonus) none))
                  (try! (contract-call? pool initialize-pool ft (var-get token-name) amm-ustx (- amm-amount amm-ustx)))
                  (try! (contract-call? SBTC transfer GRAD-FEE current-contract (var-get g-receiver) none))))
                ;; deposit-bonus checks contract-caller = this dex: a plain call
                (try! (contract-call? bonus deposit-bonus agent-amount originator-amount))
                (var-set open false)
                (var-set bonded true)
                (var-set stx-balance u0)
                (var-set ft-balance u0)
                (try! (contract-call? pre toggle-bonded))
                (print {type: "buy", ft: (contract-of ft), tokens-out: tokens-out, ustx: ubtc, premium-amount: premium-amount, amm-amount: amm-amount,
                        amm-ustx: amm-ustx,
                        stx-balance: u0, ft-balance: u0,
                        fee: fee, grad-fee: GRAD-FEE, maker: tx-sender,
                        open: false})
                (ok tokens-out))
              (begin
                  (var-set stx-balance new-stx)
                  (var-set ft-balance new-ft)
                  (print {type: "buy", ft: (contract-of ft), tokens-out: tokens-out, ustx: ubtc, maker: tx-sender,
                          stx-balance: new-stx, ft-balance: new-ft,
                          fee: fee,
                          open: true})
              (ok tokens-out))))))
    
    (define-read-only (get-in (ubtc uint))
      (let ((total-stx (var-get stx-balance))
            (total-stk (+ total-stx (var-get fak-ustx)))
            (total-ft (var-get ft-balance))
            (k (* total-ft total-stk))
            (feek (/ (* ubtc u2) u100))
            (fee (if (>= feek u3) feek u3)) 
            (stx-in (if (> ubtc fee) (- ubtc fee) u0))
            (new-stk (+ total-stk stx-in))
            (new-ft (/ k new-stk))
            (tokens-out (- total-ft new-ft))
            (raw-to-grad (- TARGET_STX total-stx))
            (grad-103 (/ (* raw-to-grad u103) u100))
            ;; near target the 3-sat min fee needs more than 103%: raw + 3 lands on target
            (grad-min-fee (+ raw-to-grad u3))
            (stx-to-grad (if (> grad-103 grad-min-fee) grad-103 grad-min-fee)))
        (ok {total-stx: total-stx,
             total-stk: total-stk,
             ft-balance: total-ft,
             k: k,
             fee: fee,
             stx-in: stx-in,
             new-stk: new-stk,
             new-ft: new-ft,
             tokens-out: tokens-out,
             new-stx: (+ total-stx stx-in),
             stx-to-grad: stx-to-grad
             })))
    
    (define-public (sell (ft <token-trait>) (pre <pre-trait>) (amount uint))
      (begin
        (asserts! (is-eq (var-get pre-contract) (contract-of pre)) ERR-WRONG-LAUNCH)
        (asserts! (is-eq (var-get token-contract) (contract-of ft)) ERR-TOKEN-NOT-AUTH)
        (asserts! (var-get open) ERR-MARKET-CLOSED)
        (asserts! (> amount u0) ERR-FT-NON-POSITIVE)
        (let (
              (out-info (unwrap! (get-out amount) ERR-FETCHING-SELL-INFO))
              (total-stx (get total-stx out-info))
              (total-stk (get total-stk out-info))
              (total-ft (get ft-balance out-info))
              (k (get k out-info))
              (new-ft (get new-ft out-info))
              (new-stk (get new-stk out-info))
              (stx-out (get stx-out out-info))
              (fee (get fee out-info))
              (pre-fee (/ (* fee u40) u100))
              (stx-to-receiver (get stx-to-receiver out-info))
              (new-stx (get new-stx out-info))
              (stx-receiver tx-sender)
              )
          (asserts! (>= stx-out u4) ERR-AMOUNT-TOO-LOW)
          (asserts! (>= total-stx stx-out) ERR-STX-BALANCE-TOO-LOW)
          (try! (contract-call? ft transfer amount tx-sender current-contract none))
          (try! (as-contract? ((with-ft SBTC SBTC_NAME (+ stx-to-receiver fee)))
            (try! (contract-call? SBTC transfer stx-to-receiver current-contract stx-receiver none))
            (try! (contract-call? SBTC transfer (- fee pre-fee) current-contract (var-get fee-receiver) none))
            (try! (contract-call? SBTC transfer pre-fee current-contract (contract-of pre) none))))
          (try! (contract-call? pre create-fees-receipt pre-fee))
          (var-set stx-balance new-stx)
          (var-set ft-balance new-ft)
          (print {type: "sell", ft: (contract-of ft), amount: amount, stx-to-receiver: stx-to-receiver, maker: tx-sender,
                  stx-balance: new-stx, ft-balance: new-ft,
                  fee: fee,
                  open: true})
          (ok stx-to-receiver)))) ;; what the seller got, after fee
    
    (define-read-only (get-out (amount uint))
      (let ((total-stx (var-get stx-balance))
            (total-stk (+ total-stx (var-get fak-ustx)))
            (total-ft (var-get ft-balance))
            (k (* total-ft total-stk))
            (new-ft (+ total-ft amount))
            (new-stk (/ k new-ft))
            (stx-out (if (>= total-stk (+ new-stk u5)) (- (- total-stk new-stk) u1) u0))
            (feek (/ (* stx-out u2) u100))
            (fee (if (>= feek u3) feek u3)) 
            (stx-to-receiver (if (> stx-out fee) (- stx-out fee) u0)))
        (ok {
             total-stx: total-stx,
             total-stk: total-stk,
             ft-balance: total-ft,
             k: k,
             new-ft: new-ft,
             new-stk: new-stk,
             stx-out: stx-out,
             fee: fee,
             stx-to-receiver: stx-to-receiver,
             amount-in: amount,
             new-stx: (- total-stx stx-out)
             })))
    
    (define-read-only (get-open)
      (ok (var-get open)))

    (define-read-only (get-bonded)
      (ok (var-get bonded)))
  
    (define-public (open-market (pre <pre-trait>))
      (let ((is-prelaunch-allowing (unwrap-panic (contract-call? pre is-market-open))))
          (asserts! (is-eq (var-get pre-contract) (contract-of pre)) ERR-WRONG-LAUNCH)
          (asserts! (not (var-get bonded)) ERR-MARKET-CLOSED)
          (asserts! is-prelaunch-allowing ERR-MARKET-CLOSED)
          (var-set open true)
          (ok true)))
    
    ;; boot dex
      (begin
        (var-set stx-balance DEX-AMOUNT)
        (var-set fak-ustx FAK_STX)
        (var-set ft-balance u80000000000000000)
        ;; the token, deployed last, registers the launch on core, which calls init-dex
          (print { 
              type: "faktory-dex-trait-v2", 
              dexContract: current-contract,
              ammReceiver: 'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22
         })
        (ok true))

;; --- moving the fee addresses ----------------------------------------------
;; The current address (as contract-caller, so a multisig can do it) proposes
;; `next`; proposing again replaces it, proposing itself cancels it. Nothing
;; changes until `next` confirms.

(define-public (propose-fee-receiver (next principal))
  (begin
    (asserts! (is-eq contract-caller (var-get fee-receiver)) ERR-TOKEN-NOT-AUTH)
    (var-set next-fee-receiver (if (is-eq next contract-caller) none (some next)))
    (ok (print { type: "propose-fee-receiver", from: contract-caller, next: next }))
  )
)

(define-public (confirm-fee-receiver)
  (begin
    (asserts! (is-eq (some contract-caller) (var-get next-fee-receiver)) ERR-NOT-PROPOSED)
    (var-set fee-receiver contract-caller)
    (var-set next-fee-receiver none)
    (ok (print { type: "confirm-fee-receiver", fee-receiver: contract-caller }))
  )
)

(define-public (propose-g-receiver (next principal))
  (begin
    (asserts! (is-eq contract-caller (var-get g-receiver)) ERR-TOKEN-NOT-AUTH)
    (var-set next-g-receiver (if (is-eq next contract-caller) none (some next)))
    (ok (print { type: "propose-g-receiver", from: contract-caller, next: next }))
  )
)

(define-public (confirm-g-receiver)
  (begin
    (asserts! (is-eq (some contract-caller) (var-get next-g-receiver)) ERR-NOT-PROPOSED)
    (var-set g-receiver contract-caller)
    (var-set next-g-receiver none)
    (ok (print { type: "confirm-g-receiver", g-receiver: contract-caller }))
  )
)

(define-public (propose-faktory (next principal))
  (begin
    (asserts! (is-eq contract-caller (var-get faktory)) ERR-TOKEN-NOT-AUTH)
    (var-set next-faktory (if (is-eq next contract-caller) none (some next)))
    (ok (print { type: "propose-faktory", from: contract-caller, next: next }))
  )
)

(define-public (confirm-faktory)
  (begin
    (asserts! (is-eq (some contract-caller) (var-get next-faktory)) ERR-NOT-PROPOSED)
    (var-set faktory contract-caller)
    (var-set next-faktory none)
    (ok (print { type: "confirm-faktory", faktory: contract-caller }))
  )
)

(define-read-only (get-fee-addresses)
  {
    fee-receiver: (var-get fee-receiver),
    next-fee-receiver: (var-get next-fee-receiver),
    g-receiver: (var-get g-receiver),
    next-g-receiver: (var-get next-g-receiver),
    faktory: (var-get faktory),
    next-faktory: (var-get next-faktory),
  }
)
