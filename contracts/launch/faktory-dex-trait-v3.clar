;; fak.fun dex trait v3: the dex gets its pre, pool and bonus as trait arguments
;; (a contract-call? cannot target a principal stored in a data-var), so the dex
;; has no params and is the same code for every launch.

(use-trait token-trait 'SP3XXMS38VTAWTVPE5682XSBFXPTH7XCPEBTX8AN2.faktory-trait-v1.sip-010-trait)
(use-trait ft-trait 'SP3FBR2AGK5H9QBDH3EEN6DF8EK8JY7RX8QJ5SVTE.sip-010-trait-ft-standard.sip-010-trait)

;; what the dex calls on the pre
(define-trait pre-trait
  (
    (create-fees-receipt (uint) (response bool uint))
    (toggle-bonded () (response bool uint))
    (is-market-open () (response bool uint))
    (init-pre (principal (string-ascii 128)) (response bool uint))
  )
)

;; what the dex calls on the pool (set-dex at init, initialize-pool at graduation)
(define-trait pool-trait
  (
    (set-dex () (response bool uint))
    (initialize-pool (<ft-trait> (string-ascii 128) uint uint) (response bool uint))
  )
)

;; what the dex calls on the bonus (init-bonus at init, deposit-bonus at graduation)
(define-trait bonus-trait
  (
    (init-bonus (principal (string-ascii 128) principal) (response bool uint))
    (deposit-bonus (uint uint) (response bool uint))
  )
)

(define-trait dex-trait
  (
    (buy (<token-trait> <pre-trait> <pool-trait> <bonus-trait> uint) (response uint uint))

    (sell (<token-trait> <pre-trait> uint) (response uint uint))

    (get-open () (response bool uint))
    (get-bonded () (response bool uint))

    (get-in (uint) (response {
        total-stx: uint,
        total-stk: uint,
        ft-balance: uint,
        k: uint,
        fee: uint,
        stx-in: uint,
        new-stk: uint,
        new-ft: uint,
        tokens-out: uint,
        new-stx: uint,
        stx-to-grad: uint
    } uint))

    (get-out (uint) (response {
        total-stx: uint,
        total-stk: uint,
        ft-balance: uint,
        k: uint,
        new-ft: uint,
        new-stk: uint,
        stx-out: uint,
        fee: uint,
        stx-to-receiver: uint,
        amount-in: uint,
        new-stx: uint,
    } uint))
  )
)
