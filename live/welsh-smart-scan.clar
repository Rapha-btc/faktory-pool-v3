(define-constant TOTAL u100)
(define-constant BPS u10000)
(define-constant ONE8 u100000000)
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
      (v0 (unwrap-panic (contract-call?
        'SP20X3DC5R091J8B6YPQT638J8NR1W83KN6TN5BJY.univ2-pool-v1_0_0-0070
        get-pool
      )))
      (fk (unwrap-panic (contract-call?
        'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.welshcorgicoin-faktory-pool-v2
        quote u0 (some 0x04)
      )))
      (tp (unwrap-panic (contract-call?
        'SM1793C4R5PZ4NS4VQ4WMP7SKKYVH8JZEWSZ9HCCR.xyk-pool-welsh-stx-v-1-1
        get-pool
      )))
      (a1 (unwrap-panic (contract-call? 'SP102V8P0F7JX67ARQ77WEA3D3CFB5XW39REDT0AM.amm-pool-v2-01
        get-pool-details
        'SP102V8P0F7JX67ARQ77WEA3D3CFB5XW39REDT0AM.token-wstx-v2
        'SP102V8P0F7JX67ARQ77WEA3D3CFB5XW39REDT0AM.token-alex u100000000
      )))
      (a2 (unwrap-panic (contract-call? 'SP102V8P0F7JX67ARQ77WEA3D3CFB5XW39REDT0AM.amm-pool-v2-01
        get-pool-details 'SP102V8P0F7JX67ARQ77WEA3D3CFB5XW39REDT0AM.token-alex
        'SP102V8P0F7JX67ARQ77WEA3D3CFB5XW39REDT0AM.token-wcorgi u100000000
      )))
    )
    {
      b1x: (get x-balance b1),
      b1y: (get y-balance b1),
      b1xpf: (get x-protocol-fee b1),
      b1xprf: (get x-provider-fee b1),
      b1ypf: (get y-protocol-fee b1),
      b1yprf: (get y-provider-fee b1),
      v0r0: (get reserve0 v0),
      v0r1: (get reserve1 v0),
      fa: (get dx fk),
      fb: (get dy fk),
      tx: (get x-balance tp),
      ty: (get y-balance tp),
      typf: (get y-protocol-fee tp),
      typrf: (get y-provider-fee tp),
      a1x: (get balance-x a1),
      a1y: (get balance-y a1),
      a1fee: (get fee-rate-x a1),
      a1maxin: (get max-in-ratio a1),
      a1maxout: (get max-out-ratio a1),
      a2x: (get balance-x a2),
      a2y: (get balance-y a2),
      a2fee: (get fee-rate-x a2),
      a2maxin: (get max-in-ratio a2),
      a2maxout: (get max-out-ratio a2),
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

(define-read-only (fak-out
    (fa uint)
    (fb uint)
    (sbtc uint)
  )
  (let (
      (eff (- sbtc (/ (* sbtc u1000) u1000000)))
      (dx (/ (* eff u997000) u1000000))
    )
    (/ (* dx fb) (+ fa dx))
  )
)

(define-read-only (alex-swap
    (bx uint)
    (by uint)
    (fee-rate uint)
    (max-in uint)
    (max-out uint)
    (dx uint)
  )
  (let (
      (product (* dx fee-rate))
      (fee (if (is-eq product u0)
        u0
        (+ u1 (/ (- product u1) ONE8))
      ))
      (dxn (if (<= dx fee)
        u0
        (- dx fee)
      ))
      (n (/ (* dxn by) ONE8))
      (dy (if (is-eq n u0)
        u0
        (/ (* n ONE8) (+ bx dxn))
      ))
    )
    (if (or
        (is-eq dx u0)
        (>= dxn (/ (* bx max-in) ONE8))
        (>= dy (/ (* by max-out) ONE8))
      )
      u0
      dy
    )
  )
)

(define-read-only (alex-swap2
    (bx uint)
    (by uint)
    (fee-rate uint)
    (max-in uint)
    (max-out uint)
    (dx uint)
  )
  (if (is-eq dx u0)
    u0
    (alex-swap bx by fee-rate max-in max-out dx)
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
      v0r0: uint,
      v0r1: uint,
      fa: uint,
      fb: uint,
      tx: uint,
      ty: uint,
      typf: uint,
      typrf: uint,
      a1x: uint,
      a1y: uint,
      a1fee: uint,
      a1maxin: uint,
      a1maxout: uint,
      a2x: uint,
      a2y: uint,
      a2fee: uint,
      a2maxin: uint,
      a2maxout: uint,
    })
    (stx-amount uint)
    (alex-ratio uint)
    (flag bool)
  )
  (let (
      (alex-amount (/ (* stx-amount alex-ratio) TOTAL))
      (dex-amount (- stx-amount alex-amount))
      (token-from-alex (if (> alex-amount u0)
        (if flag
          (xyk-y-to-x (get tx s) (get ty s) (get typf s) (get typrf s)
            alex-amount
          )
          (/
            (alex-swap2 (get a2x s) (get a2y s) (get a2fee s) (get a2maxin s)
              (get a2maxout s)
              (alex-swap (get a1x s) (get a1y s) (get a1fee s) (get a1maxin s)
                (get a1maxout s) (* alex-amount u100)
              ))
            u100
          )
        )
        u0
      ))
      (sbtc-from-dex (if flag
        (xyk-y-to-x (get b1x s) (get b1y s) (get b1ypf s) (get b1yprf s)
          dex-amount
        )
        (univ2-out (get v0r0 s) (get v0r1 s) u997 u1000 dex-amount)
      ))
    )
    (+ token-from-alex (fak-out (get fa s) (get fb s) sbtc-from-dex))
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
      v0r0: uint,
      v0r1: uint,
      fa: uint,
      fb: uint,
      tx: uint,
      ty: uint,
      typf: uint,
      typrf: uint,
      a1x: uint,
      a1y: uint,
      a1fee: uint,
      a1maxin: uint,
      a1maxout: uint,
      a2x: uint,
      a2y: uint,
      a2fee: uint,
      a2maxin: uint,
      a2maxout: uint,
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
      (token-from-dex (if (> stx-from-dex u0)
        (if flag
          (xyk-y-to-x (get tx s) (get ty s) (get typf s) (get typrf s)
            stx-from-dex
          )
          (/
            (alex-swap2 (get a2x s) (get a2y s) (get a2fee s) (get a2maxin s)
              (get a2maxout s)
              (alex-swap (get a1x s) (get a1y s) (get a1fee s) (get a1maxin s)
                (get a1maxout s) (* stx-from-dex u100)
              ))
            u100
          )
        )
        u0
      ))
    )
    (+ (fak-out (get fa s) (get fb s) fak-amount) token-from-dex)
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
      v0r0: uint,
      v0r1: uint,
      fa: uint,
      fb: uint,
      tx: uint,
      ty: uint,
      typf: uint,
      typrf: uint,
      a1x: uint,
      a1y: uint,
      a1fee: uint,
      a1maxin: uint,
      a1maxout: uint,
      a2x: uint,
      a2y: uint,
      a2fee: uint,
      a2maxin: uint,
      a2maxout: uint,
    })
    (flag bool)
  )
  (let (
      (dex-liq (if flag
        (get ty s)
        (if (> (get a1y s) u0)
          (/ (* (get a2x s) (get a1x s)) (get a1y s) u100)
          u0
        )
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
      v0r0: uint,
      v0r1: uint,
      fa: uint,
      fb: uint,
      tx: uint,
      ty: uint,
      typf: uint,
      typrf: uint,
      a1x: uint,
      a1y: uint,
      a1fee: uint,
      a1maxin: uint,
      a1maxout: uint,
      a2x: uint,
      a2y: uint,
      a2fee: uint,
      a2maxin: uint,
      a2maxout: uint,
    })
    (flag bool)
  )
  (let (
      (dex-liq (if flag
        (get ty s)
        (if (> (get a1y s) u0)
          (/ (* (get a2x s) (get a1x s)) (get a1y s) u100)
          u0
        )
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
        v0r0: uint,
        v0r1: uint,
        fa: uint,
        fb: uint,
        tx: uint,
        ty: uint,
        typf: uint,
        typrf: uint,
        a1x: uint,
        a1y: uint,
        a1fee: uint,
        a1maxin: uint,
        a1maxout: uint,
        a2x: uint,
        a2y: uint,
        a2fee: uint,
        a2maxin: uint,
        a2maxout: uint,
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
        v0r0: uint,
        v0r1: uint,
        fa: uint,
        fb: uint,
        tx: uint,
        ty: uint,
        typf: uint,
        typrf: uint,
        a1x: uint,
        a1y: uint,
        a1fee: uint,
        a1maxin: uint,
        a1maxout: uint,
        a2x: uint,
        a2y: uint,
        a2fee: uint,
        a2maxin: uint,
        a2maxout: uint,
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
      (bit-rr (router-stx-ratio s true))
      (vel-rr (router-stx-ratio s false))
      (bit-r (stx-step bit-rr bit))
      (vel-r (stx-step vel-rr vel))
      (best (if (>= (get best-out bit-r) (get best-out vel-r))
        bit-r
        vel-r
      ))
      (flag (get flag best))
      (router-ratio (if flag
        bit-rr
        vel-rr
      ))
    )
    {
      stx-amount: stx-amount,
      flag: flag,
      alex-ratio: (get best-ratio best),
      total-token-out: (get best-out best),
      bit-ratio: (get best-ratio bit-r),
      bit-out: (get best-out bit-r),
      vel-ratio: (get best-ratio vel-r),
      vel-out: (get best-out vel-r),
      router-ratio: router-ratio,
      router-out: (stx-out s stx-amount router-ratio flag),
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
      (bit-rr (router-sbtc-ratio s true))
      (vel-rr (router-sbtc-ratio s false))
      (bit-r (sbtc-step bit-rr bit))
      (vel-r (sbtc-step vel-rr vel))
      (best (if (>= (get best-out bit-r) (get best-out vel-r))
        bit-r
        vel-r
      ))
      (flag (get flag best))
      (router-ratio (if flag
        bit-rr
        vel-rr
      ))
    )
    {
      sbtc-amount: sbtc-amount,
      flag: flag,
      fak-ratio: (get best-ratio best),
      total-token-out: (get best-out best),
      bit-ratio: (get best-ratio bit-r),
      bit-out: (get best-out bit-r),
      vel-ratio: (get best-ratio vel-r),
      vel-out: (get best-out vel-r),
      router-ratio: router-ratio,
      router-out: (sbtc-out s sbtc-amount router-ratio flag),
    }
  )
)