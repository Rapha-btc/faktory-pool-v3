(define-constant TOTAL u100)
(define-constant BPS u10000)
(define-constant PRECISION u1000000)
(define-constant LP-REBATE u3000)
(define-constant FAKTORY-FEE u1000)
(define-constant ALEX-FACTOR u100000000)
(define-constant RATIOS (list
  u0 u5 u10 u15 u20 u25 u30 u35 u40 u45 u50 u55 u60 u65 u70 u75 u80 u85 u90
  u95 u100
))

(define-read-only (snapshot)
  (let (
      (b1 (unwrap-panic (contract-call?
        'SM1793C4R5PZ4NS4VQ4WMP7SKKYVH8JZEWSZ9HCCR.xyk-pool-sbtc-stx-v-1-1
        get-pool
      )))
      (b2 (unwrap-panic (contract-call?
        'SM1793C4R5PZ4NS4VQ4WMP7SKKYVH8JZEWSZ9HCCR.xyk-pool-pepe-stx-v-1-1
        get-pool
      )))
      (v0 (unwrap-panic (contract-call?
        'SP20X3DC5R091J8B6YPQT638J8NR1W83KN6TN5BJY.univ2-pool-v1_0_0-0070
        get-pool
      )))
      (v11 (unwrap-panic (contract-call? 'SP1Y5YSTAHZ88XYK1VPDH24GY0HPX5J4JECTMY4A1.univ2-core
        get-pool u11
      )))
      (fk (contract-call?
        'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.pepe-faktory-pool-v3
        get-reserves-quote
      ))
    )
    {
      b1x: (get x-balance b1),
      b1y: (get y-balance b1),
      b1xpf: (get x-protocol-fee b1),
      b1xprf: (get x-provider-fee b1),
      b1ypf: (get y-protocol-fee b1),
      b1yprf: (get y-provider-fee b1),
      b2x: (get x-balance b2),
      b2y: (get y-balance b2),
      b2ypf: (get y-protocol-fee b2),
      b2yprf: (get y-provider-fee b2),
      v0r0: (get reserve0 v0),
      v0r1: (get reserve1 v0),
      v11r0: (get reserve0 v11),
      v11r1: (get reserve1 v11),
      v11num: (get num (get swap-fee v11)),
      v11den: (get den (get swap-fee v11)),
      fa: (get sbtc fk),
      fb: (get token fk),
    }
  )
)

(define-read-only (xyk-y-to-x
    (x uint)
    (y uint)
    (ypf uint)
    (yprf uint)
    (amt uint)
  )
  (let ((dy (- amt (+ (/ (* amt ypf) BPS) (/ (* amt yprf) BPS)))))
    (/ (* x dy) (+ y dy))
  )
)

(define-read-only (xyk-x-to-y
    (x uint)
    (y uint)
    (xpf uint)
    (xprf uint)
    (amt uint)
  )
  (let ((dx (- amt (+ (/ (* amt xpf) BPS) (/ (* amt xprf) BPS)))))
    (/ (* y dx) (+ x dx))
  )
)

(define-read-only (univ2-out
    (r-in uint)
    (r-out uint)
    (num uint)
    (den uint)
    (amt uint)
  )
  (let ((adj (/ (* amt num) den)))
    (/ (* r-out adj) (+ r-in adj))
  )
)

(define-read-only (fak-sbtc-to-pepe
    (fa uint)
    (fb uint)
    (sbtc uint)
  )
  (let (
      (eff (- sbtc (/ (+ (* sbtc FAKTORY-FEE) (- PRECISION u1)) PRECISION)))
      (dx (/ (* eff (- PRECISION LP-REBATE)) PRECISION))
    )
    (/ (* dx fb) (+ fa dx))
  )
)

(define-read-only (stx-out
    (s {
      b1x: uint,
      b1y: uint,
      b1xpf: uint,
      b1xprf: uint,
      b1ypf: uint,
      b1yprf: uint,
      b2x: uint,
      b2y: uint,
      b2ypf: uint,
      b2yprf: uint,
      v0r0: uint,
      v0r1: uint,
      v11r0: uint,
      v11r1: uint,
      v11num: uint,
      v11den: uint,
      fa: uint,
      fb: uint,
    })
    (stx-amount uint)
    (alex-ratio uint)
    (flag bool)
  )
  (let (
      (alex-amount (/ (* stx-amount alex-ratio) TOTAL))
      (dex-amount (- stx-amount alex-amount))
      (token-from-alex (if flag
        (xyk-y-to-x (get b2x s) (get b2y s) (get b2ypf s) (get b2yprf s)
          alex-amount
        )
        (univ2-out (get v11r0 s) (get v11r1 s) (get v11num s) (get v11den s)
          alex-amount
        )
      ))
      (sbtc-from-dex (if flag
        (xyk-y-to-x (get b1x s) (get b1y s) (get b1ypf s) (get b1yprf s)
          dex-amount
        )
        (univ2-out (get v0r0 s) (get v0r1 s) u997 u1000 dex-amount)
      ))
    )
    (+ token-from-alex (fak-sbtc-to-pepe (get fa s) (get fb s) sbtc-from-dex))
  )
)

(define-read-only (sbtc-out
    (s {
      b1x: uint,
      b1y: uint,
      b1xpf: uint,
      b1xprf: uint,
      b1ypf: uint,
      b1yprf: uint,
      b2x: uint,
      b2y: uint,
      b2ypf: uint,
      b2yprf: uint,
      v0r0: uint,
      v0r1: uint,
      v11r0: uint,
      v11r1: uint,
      v11num: uint,
      v11den: uint,
      fa: uint,
      fb: uint,
    })
    (sbtc-amount uint)
    (fak-ratio uint)
    (flag bool)
  )
  (let (
      (fak-amount (/ (* sbtc-amount fak-ratio) TOTAL))
      (dex-amount (- sbtc-amount fak-amount))
      (stx-from-dex (if flag
        (xyk-x-to-y (get b1x s) (get b1y s) (get b1xpf s) (get b1xprf s)
          dex-amount
        )
        (univ2-out (get v0r1 s) (get v0r0 s) u997 u1000 dex-amount)
      ))
      (token-from-dex (if flag
        (xyk-y-to-x (get b2x s) (get b2y s) (get b2ypf s) (get b2yprf s)
          stx-from-dex
        )
        (univ2-out (get v11r0 s) (get v11r1 s) (get v11num s) (get v11den s)
          stx-from-dex
        )
      ))
    )
    (+ (fak-sbtc-to-pepe (get fa s) (get fb s) fak-amount) token-from-dex)
  )
)

(define-read-only (router-stx-ratio
    (s {
      b1x: uint,
      b1y: uint,
      b1xpf: uint,
      b1xprf: uint,
      b1ypf: uint,
      b1yprf: uint,
      b2x: uint,
      b2y: uint,
      b2ypf: uint,
      b2yprf: uint,
      v0r0: uint,
      v0r1: uint,
      v11r0: uint,
      v11r1: uint,
      v11num: uint,
      v11den: uint,
      fa: uint,
      fb: uint,
    })
    (flag bool)
  )
  (let (
      (dex-liq (if flag
        (get b2y s)
        (get v11r0 s)
      ))
      (bx (if flag
        (get b1x s)
        (get v0r1 s)
      ))
      (by (if flag
        (get b1y s)
        (get v0r0 s)
      ))
      (fak-in-stx (if (> bx u0)
        (/ (* (get fa s) by) bx)
        u0
      ))
      (total (+ dex-liq fak-in-stx))
    )
    (if (> total u0)
      (/ (* dex-liq TOTAL) total)
      u0
    )
  )
)

(define-read-only (router-sbtc-ratio
    (s {
      b1x: uint,
      b1y: uint,
      b1xpf: uint,
      b1xprf: uint,
      b1ypf: uint,
      b1yprf: uint,
      b2x: uint,
      b2y: uint,
      b2ypf: uint,
      b2yprf: uint,
      v0r0: uint,
      v0r1: uint,
      v11r0: uint,
      v11r1: uint,
      v11num: uint,
      v11den: uint,
      fa: uint,
      fb: uint,
    })
    (flag bool)
  )
  (let (
      (dex-liq (if flag
        (get b2y s)
        (get v11r0 s)
      ))
      (bx (if flag
        (get b1x s)
        (get v0r1 s)
      ))
      (by (if flag
        (get b1y s)
        (get v0r0 s)
      ))
      (dex-in-sbtc (if (> by u0)
        (/ (* dex-liq bx) by)
        u0
      ))
      (total (+ (get fa s) dex-in-sbtc))
    )
    (if (> total u0)
      (/ (* (get fa s) TOTAL) total)
      u0
    )
  )
)

(define-private (stx-step
    (ratio uint)
    (acc {
      s: {
        b1x: uint,
        b1y: uint,
        b1xpf: uint,
        b1xprf: uint,
        b1ypf: uint,
        b1yprf: uint,
        b2x: uint,
        b2y: uint,
        b2ypf: uint,
        b2yprf: uint,
        v0r0: uint,
        v0r1: uint,
        v11r0: uint,
        v11r1: uint,
        v11num: uint,
        v11den: uint,
        fa: uint,
        fb: uint,
      },
      amount: uint,
      flag: bool,
      best-ratio: uint,
      best-out: uint,
    })
  )
  (let ((out (stx-out (get s acc) (get amount acc) ratio (get flag acc))))
    (if (> out (get best-out acc))
      (merge acc {
        best-ratio: ratio,
        best-out: out,
      })
      acc
    )
  )
)

(define-private (sbtc-step
    (ratio uint)
    (acc {
      s: {
        b1x: uint,
        b1y: uint,
        b1xpf: uint,
        b1xprf: uint,
        b1ypf: uint,
        b1yprf: uint,
        b2x: uint,
        b2y: uint,
        b2ypf: uint,
        b2yprf: uint,
        v0r0: uint,
        v0r1: uint,
        v11r0: uint,
        v11r1: uint,
        v11num: uint,
        v11den: uint,
        fa: uint,
        fb: uint,
      },
      amount: uint,
      flag: bool,
      best-ratio: uint,
      best-out: uint,
    })
  )
  (let ((out (sbtc-out (get s acc) (get amount acc) ratio (get flag acc))))
    (if (> out (get best-out acc))
      (merge acc {
        best-ratio: ratio,
        best-out: out,
      })
      acc
    )
  )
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

(define-read-only (stx-split-out
    (stx-amount uint)
    (alex-ratio uint)
    (flag bool)
  )
  (stx-out (snapshot) stx-amount alex-ratio flag)
)

(define-read-only (sbtc-split-out
    (sbtc-amount uint)
    (fak-ratio uint)
    (flag bool)
  )
  (sbtc-out (snapshot) sbtc-amount fak-ratio flag)
)

(define-read-only (best-stx-split (stx-amount uint))
  (let (
      (s (snapshot))
      (bit (fold stx-step RATIOS {
        s: s,
        amount: stx-amount,
        flag: true,
        best-ratio: u0,
        best-out: u0,
      }))
      (vel (fold stx-step RATIOS {
        s: s,
        amount: stx-amount,
        flag: false,
        best-ratio: u0,
        best-out: u0,
      }))
      (best (if (>= (get best-out bit) (get best-out vel))
        bit
        vel
      ))
      (flag (get flag best))
      (router-ratio (router-stx-ratio s flag))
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
      router-ratio: router-ratio,
      router-out: (stx-out s stx-amount router-ratio flag),
      alex-out: (alex-stx-out stx-amount),
    }
  )
)

(define-read-only (best-sbtc-split (sbtc-amount uint))
  (let (
      (s (snapshot))
      (bit (fold sbtc-step RATIOS {
        s: s,
        amount: sbtc-amount,
        flag: true,
        best-ratio: u0,
        best-out: u0,
      }))
      (vel (fold sbtc-step RATIOS {
        s: s,
        amount: sbtc-amount,
        flag: false,
        best-ratio: u0,
        best-out: u0,
      }))
      (best (if (>= (get best-out bit) (get best-out vel))
        bit
        vel
      ))
      (flag (get flag best))
      (router-ratio (router-sbtc-ratio s flag))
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
      router-ratio: router-ratio,
      router-out: (sbtc-out s sbtc-amount router-ratio flag),
    }
  )
)
