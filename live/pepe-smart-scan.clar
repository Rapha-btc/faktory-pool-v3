(define-constant TOTAL u100)
(define-constant ALEX-FACTOR u100000000)
(define-constant RATIOS (list
  u0 u5 u10 u15 u20 u25 u30 u35 u40 u45 u50 u55 u60 u65 u70 u75 u80 u85 u90
  u95 u100
))

(define-read-only (stx-split-out
    (stx-amount uint)
    (alex-ratio uint)
    (flag bool)
  )
  (let (
      (alex-amount (/ (* stx-amount alex-ratio) TOTAL))
      (dex-amount (- stx-amount alex-amount))
      (token-from-alex (if (> alex-amount u0)
        (contract-call?
          'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.pepe-smart-faktory
          simulate-stx-to-token alex-amount flag
        )
        u0
      ))
      (sbtc-from-dex (if (> dex-amount u0)
        (if flag
          (contract-call?
            'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.pepe-smart-faktory
            simulate-stx-to-sbtc dex-amount
          )
          (contract-call?
            'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.pepe-smart-faktory
            simulate-stx-to-sbtc-velar dex-amount
          )
        )
        u0
      ))
      (token-from-dex (if (> sbtc-from-dex u0)
        (contract-call?
          'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.pepe-smart-faktory
          simulate-sbtc-to-token sbtc-from-dex
        )
        u0
      ))
    )
    (+ token-from-alex token-from-dex)
  )
)

(define-private (stx-step
    (ratio uint)
    (acc {
      amount: uint,
      flag: bool,
      best-ratio: uint,
      best-out: uint,
    })
  )
  (let ((out (stx-split-out (get amount acc) ratio (get flag acc))))
    (if (> out (get best-out acc))
      (merge acc {
        best-ratio: ratio,
        best-out: out,
      })
      acc
    )
  )
)

(define-read-only (best-stx-split-for
    (stx-amount uint)
    (flag bool)
  )
  (fold stx-step RATIOS {
    amount: stx-amount,
    flag: flag,
    best-ratio: u0,
    best-out: u0,
  })
)

(define-read-only (alex-stx-out (stx-amount uint))
  (match (contract-call? 'SP102V8P0F7JX67ARQ77WEA3D3CFB5XW39REDT0AM.amm-pool-v2-01
    get-helper-a 'SP102V8P0F7JX67ARQ77WEA3D3CFB5XW39REDT0AM.token-wstx-v2
    'SP102V8P0F7JX67ARQ77WEA3D3CFB5XW39REDT0AM.token-alex
    'SP102V8P0F7JX67ARQ77WEA3D3CFB5XW39REDT0AM.token-wpepe ALEX-FACTOR
    ALEX-FACTOR (* stx-amount u100)
  )
    out (/ out u100000)
    err-code u0
  )
)

(define-read-only (best-stx-split (stx-amount uint))
  (let (
      (bit (best-stx-split-for stx-amount true))
      (vel (best-stx-split-for stx-amount false))
      (best (if (>= (get best-out bit) (get best-out vel))
        bit
        vel
      ))
      (flag (get flag best))
      (router (unwrap-panic (contract-call?
        'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.pepe-smart-faktory
        estimate-stx-to-token stx-amount flag
      )))
    )
    {
      stx-amount: stx-amount,
      flag: flag,
      alex-ratio: (get best-ratio best),
      total-token-out: (get best-out best),
      bit-ratio: (get best-ratio bit),
      bit-out: (get best-out bit),
      vel-ratio: (get best-ratio vel),
      vel-out: (get best-out vel),
      router-ratio: (get optimal-alex-ratio router),
      router-out: (get total-token-out router),
      alex-out: (alex-stx-out stx-amount),
    }
  )
)

(define-read-only (sbtc-split-out
    (sbtc-amount uint)
    (fak-ratio uint)
    (flag bool)
  )
  (let (
      (fak-amount (/ (* sbtc-amount fak-ratio) TOTAL))
      (dex-amount (- sbtc-amount fak-amount))
      (token-from-fak (if (> fak-amount u0)
        (contract-call?
          'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.pepe-smart-faktory
          simulate-sbtc-to-token fak-amount
        )
        u0
      ))
      (stx-from-dex (if (> dex-amount u0)
        (if flag
          (contract-call?
            'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.pepe-smart-faktory
            simulate-sbtc-to-stx dex-amount
          )
          (contract-call?
            'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.pepe-smart-faktory
            simulate-sbtc-to-stx-velar dex-amount
          )
        )
        u0
      ))
      (token-from-dex (if (> stx-from-dex u0)
        (contract-call?
          'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.pepe-smart-faktory
          simulate-stx-to-token stx-from-dex flag
        )
        u0
      ))
    )
    (+ token-from-fak token-from-dex)
  )
)

(define-private (sbtc-step
    (ratio uint)
    (acc {
      amount: uint,
      flag: bool,
      best-ratio: uint,
      best-out: uint,
    })
  )
  (let ((out (sbtc-split-out (get amount acc) ratio (get flag acc))))
    (if (> out (get best-out acc))
      (merge acc {
        best-ratio: ratio,
        best-out: out,
      })
      acc
    )
  )
)

(define-read-only (best-sbtc-split-for
    (sbtc-amount uint)
    (flag bool)
  )
  (fold sbtc-step RATIOS {
    amount: sbtc-amount,
    flag: flag,
    best-ratio: u0,
    best-out: u0,
  })
)

(define-read-only (best-sbtc-split (sbtc-amount uint))
  (let (
      (bit (best-sbtc-split-for sbtc-amount true))
      (vel (best-sbtc-split-for sbtc-amount false))
      (best (if (>= (get best-out bit) (get best-out vel))
        bit
        vel
      ))
      (flag (get flag best))
      (router (unwrap-panic (contract-call?
        'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.pepe-smart-faktory
        estimate-sbtc-to-token sbtc-amount flag
      )))
    )
    {
      sbtc-amount: sbtc-amount,
      flag: flag,
      fak-ratio: (get best-ratio best),
      total-token-out: (get best-out best),
      bit-ratio: (get best-ratio bit),
      bit-out: (get best-out bit),
      vel-ratio: (get best-ratio vel),
      vel-out: (get best-out vel),
      router-ratio: (get optimal-fak-ratio router),
      router-out: (get total-token-out router),
    }
  )
)