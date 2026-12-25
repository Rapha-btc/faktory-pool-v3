
;; 
;; tkn Powered By Faktory.fun v3.0 (Clarity 7) 

(impl-trait 'SP3XXMS38VTAWTVPE5682XSBFXPTH7XCPEBTX8AN2.faktory-trait-v1.sip-010-trait)
(impl-trait 'SP29CK9990DQGE9RGTT1VEQTTYH8KY4E3JE5XP4EC.aibtcdev-dao-traits-v1.token)

(define-constant ERR-NOT-AUTHORIZED u401)
(define-constant ERR-NOT-OWNER u402)

(define-fungible-token TKN MAX) ;; param
(define-constant MAX u100000000000000000)
(define-data-var contract-owner principal 'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22)
(define-data-var token-uri (optional (string-utf8 256)) (some u""))

;; SIP-10 Functions
(define-public (transfer (amount uint) (sender principal) (recipient principal) (memo (optional (buff 34))))
    (begin
       (asserts! (is-eq tx-sender sender) (err ERR-NOT-AUTHORIZED))
       (match (ft-transfer? TKN amount sender recipient) ;; param
          response (begin
            (print memo)
            (ok response))
          error (err error)
        )
    )
)

(define-public (set-token-uri (value (string-utf8 256)))
    (begin
        (asserts! (is-eq tx-sender (var-get contract-owner)) (err ERR-NOT-AUTHORIZED))
        (var-set token-uri (some value))
        (ok (print {
              notification: "token-metadata-update",
              payload: {
                contract-id: current-contract,
                token-class: "ft"
              }
            })
        )
    )
)

(define-read-only (get-balance (account principal))
  (ok (ft-get-balance TKN account)) ;; param
)

(define-read-only (get-name)
  (ok "Token") ;; param
)

(define-read-only (get-symbol)
  (ok "TKN") ;; param
)

(define-read-only (get-decimals)
  (ok u8)
)

(define-read-only (get-total-supply)
  (ok (ft-get-supply TKN)) ;; param
)

(define-read-only (get-token-uri)
    (ok (var-get token-uri))
)

(define-public (set-contract-owner (new-owner principal))
  (begin
    (asserts! (is-eq tx-sender (var-get contract-owner)) (err ERR-NOT-AUTHORIZED))
    (print {new-owner: new-owner})
    (ok (var-set contract-owner new-owner))
  )
)

;; ---------------------------------------------------------

(define-public (send-many (recipients (list 200 { to: principal, amount: uint, memo: (optional (buff 34)) })))
  (fold check-err (map send-token recipients) (ok true))
)

(define-private (check-err (result (response bool uint)) (prior (response bool uint)))
  (match prior ok-value result err-value (err err-value))
)

(define-private (send-token (recipient { to: principal, amount: uint, memo: (optional (buff 34)) }))
  (send-token-with-memo (get amount recipient) (get to recipient) (get memo recipient))
)

(define-private (send-token-with-memo (amount uint) (to principal) (memo (optional (buff 34))))
  (let ((transferOk (try! (transfer amount tx-sender to memo))))
    (ok transferOk)
  )
)

;; ---------------------------------------------------------

(begin 
    ;; ft distribution
    (try! (ft-mint? TKN (/ (* MAX u80) u100) .tkn-faktory-dex-v3)) ;; param
    (try! (ft-mint? TKN (/ (* MAX u20) u100) .tkn-pre-faktory-v3)) ;; param
    ;; the dex sets itself on its pool, pre and bonus
    (unwrap-panic (contract-call? .tkn-faktory-dex-v3 init-dex "TKN" ;; param
      'SP3XR4HHP86NWWHV18VG409S6V45VTMHRH3N39FBK ;; param
      .tkn-pre-faktory-v3 .tkn-faktory-pool-v3 .tkn-bonus-faktory-v3)) ;; param
    ;; register the launch (dex, pre, bonus) on core: core checks the bonus code hash
    (unwrap-panic (contract-call? .fakfun-core-v3 register-canonical-dex .tkn-faktory-dex-v3 ;; param
      .tkn-pre-faktory-v3 .tkn-bonus-faktory-v3 ;; param
      'SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token current-contract
      u21000000 u100000000000000000 (some u69000) (some u1000000000000000)
      stacks-block-height))
    ;; list the pool on core: core checks its code hash
    (unwrap-panic (contract-call? .fakfun-core-v3 register-canonical-pool .tkn-faktory-pool-v3 ;; param
      "sBTC-TOKEN lp-token" "sBTC-TOKEN"
      'SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token current-contract u30
      (some u"https://fak.fun/m/pools/SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.tkn-faktory-pool-v3"))) ;; param

    (print { 
        type: "faktory-trait-v1", 
        name: "Token", ;; param
        symbol: "TKN", ;; param
        token-uri: u"", 
        tokenContract: current-contract,
        supply: MAX, 
        decimals: u8, 
        targetStx: u21000000,
        tokenToDex: (/ (* MAX u80) u100),
        tokenToDeployer: (/ (* MAX u20) u100),
        stxToDex: u1000000,
        stxBuyFirstFee: u380000,
    })
)