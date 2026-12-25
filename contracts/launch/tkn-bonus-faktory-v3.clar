
      ;; 
      ;; Simple contract to lock meme creator bonus for 9 months (v3, Clarity 7)
      ;; core-v3 logs are best effort: an unregistered bonus still deposits and pays

      (use-trait faktory-token 'SP3XXMS38VTAWTVPE5682XSBFXPTH7XCPEBTX8AN2.faktory-trait-v1.sip-010-trait)

      (define-constant ERR-NOT-AUTHORIZED (err u305))
      (define-constant ERR-INVALID-TOKEN (err u404))
      (define-constant ERR-ALREADY-CLAIMED (err u401))
      (define-constant ERR-LOCK-PERIOD (err u400))

      ;; no params: the dex sets these once, from its own deployment (init-bonus)
      (define-constant DEPLOYER tx-sender)
      (define-data-var dex-dao (optional principal) none)
      (define-data-var token-dao principal 'SP000000000000000000002Q6VF78)
      (define-data-var token-name (string-ascii 128) "")
      (define-data-var originator principal current-contract)

      (define-constant LOCK_PERIOD u38880)
;; agent payout address: moves only by propose (current address) + confirm
;; (next address), like the pool's admin and fee address
(define-data-var faktory principal 'SMH8FRN30ERW1SX26NJTJCKTDR3H27NRJ6W75WQE)
(define-data-var next-faktory (optional principal) none)
(define-constant ERR-NOT-PROPOSED (err u406))

      (define-data-var agent-claim-status bool false)
      (define-data-var originator-claim-status bool false)
      (define-data-var deposit-height uint u0)
      (define-data-var agent-amount uint u0)
      (define-data-var originator-amount uint u0)

      ;; called once by the dex itself, from its deployment (tx-sender = deployer,
      ;; contract-caller = the dex): nobody types the dex address
      (define-public (init-bonus (token principal) (name (string-ascii 128)) (creator principal))
        (begin
          (asserts! (is-eq tx-sender DEPLOYER) ERR-NOT-AUTHORIZED)
          (asserts! (not (is-eq contract-caller tx-sender)) ERR-NOT-AUTHORIZED)
          (asserts! (is-none (var-get dex-dao)) ERR-NOT-AUTHORIZED)
          (var-set dex-dao (some contract-caller))
          (var-set token-dao token)
          (var-set token-name name)
          (var-set originator creator)
          (print { type: "init-bonus", dex: contract-caller, token: token, token-name: name, originator: creator })
          (ok true)
        )
      )

      ;; Function to deposit rewards (called by DEX contract)
      (define-public (deposit-bonus (new-agent-amount uint) (new-originator-amount uint))
        (begin
          (asserts! (is-eq (some contract-caller) (var-get dex-dao)) ERR-NOT-AUTHORIZED)
          (var-set deposit-height burn-block-height)
          (var-set agent-amount new-agent-amount)
          (var-set originator-amount new-originator-amount)
          (match (contract-call? .fakfun-core-v3 log-bonus-deposit new-agent-amount new-originator-amount) ok-log true err-log true)
          (ok true)
        )
      )

      ;; Function for agent to claim their rewards after lock period
      (define-public (claim-agent-bonus (ft <faktory-token>))
        (let ((amount (var-get agent-amount)))
          (asserts! (is-eq (contract-of ft) (var-get token-dao)) ERR-INVALID-TOKEN)
          (asserts! (not (var-get agent-claim-status)) ERR-ALREADY-CLAIMED)
          (asserts! (>= burn-block-height (+ (var-get deposit-height) LOCK_PERIOD)) ERR-LOCK-PERIOD)
          (try! (as-contract? ((with-ft (var-get token-dao) (var-get token-name) amount))
            (try! (contract-call? ft transfer amount current-contract (var-get faktory) none))))
          (var-set agent-claim-status true)
          (match (contract-call? .fakfun-core-v3 log-bonus-claim-agent (var-get faktory) amount) ok-log true err-log true)
          (ok true)
        )
      )

      ;; Function for originator to claim their rewards after lock period
      (define-public (claim-originator-bonus (ft <faktory-token>))
        (let ((amount (var-get originator-amount)))
          (asserts! (is-eq (contract-of ft) (var-get token-dao)) ERR-INVALID-TOKEN)
          (asserts! (not (var-get originator-claim-status)) ERR-ALREADY-CLAIMED)
          (asserts! (>= burn-block-height (+ (var-get deposit-height) LOCK_PERIOD)) ERR-LOCK-PERIOD)
          (try! (as-contract? ((with-ft (var-get token-dao) (var-get token-name) amount))
            (try! (contract-call? ft transfer amount current-contract (var-get originator) none))))
          (var-set originator-claim-status true)
          (match (contract-call? .fakfun-core-v3 log-bonus-claim-originator (var-get originator) amount) ok-log true err-log true)
          (ok true)
        )
      )

      ;; Read-only function to check if rewards are claimable for agent
      (define-read-only (get-agent-status)
        (let
          (
            (claimed (var-get agent-claim-status))
            (deposit-h (var-get deposit-height))
            (amount (var-get agent-amount))
            (unlock-height (+ deposit-h LOCK_PERIOD))
            (claimable (and (> amount u0) (>= burn-block-height unlock-height) (not claimed)))
          )
          {
            deposit-amount: amount,
            deposit-block: deposit-h,
            unlock-block: unlock-height,
            blocks-remaining: (if (>= burn-block-height unlock-height)
                                 u0
                                 (- unlock-height burn-block-height)),
            claimed: claimed,
            claimable: claimable
          }
        )
      )

      ;; Read-only function to check if rewards are claimable for originator
      (define-read-only (get-originator-status)
        (let
          (
            (claimed (var-get originator-claim-status))
            (deposit-h (var-get deposit-height))
            (amount (var-get originator-amount))
            (unlock-height (+ deposit-h LOCK_PERIOD))
            (claimable (and (> amount u0) (>= burn-block-height unlock-height) (not claimed)))
          )
          {
            deposit-amount: amount,
            deposit-block: deposit-h,
            unlock-block: unlock-height,
            blocks-remaining: (if (>= burn-block-height unlock-height)
                                 u0
                                 (- unlock-height burn-block-height)),
            claimed: claimed,
            claimable: claimable
          }
        )
      )

      (define-read-only (get-info)
        {
          lock-period: LOCK_PERIOD,
          agent-address: (var-get faktory),
          originator-address: (var-get originator),
          dex: (var-get dex-dao),
          token: (var-get token-dao),
          deposit-height: (var-get deposit-height)
        }
      )

;; --- moving the agent payout address ---------------------------------------
;; The current address (as contract-caller, so a multisig can do it) proposes
;; `next`; proposing again replaces it, proposing itself cancels it. Nothing
;; changes until `next` confirms.
(define-public (propose-faktory (next principal))
  (begin
    (asserts! (is-eq contract-caller (var-get faktory)) ERR-NOT-AUTHORIZED)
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

(define-read-only (get-faktory)
  {
    faktory: (var-get faktory),
    next-faktory: (var-get next-faktory),
  }
)
