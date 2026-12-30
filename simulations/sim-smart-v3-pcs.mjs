// stxer mainnet fork on the LIVE mia / pepe / b smart-faktory-v3 (deployed 2026-12-30):
// a trader buys with sBTC and STX (every fak / alex ratio 0-50-100, both bridge flags, and the
// on-chain smart-buy-*) and sells for sBTC and STX (smart-sell-*), each under the EXACT Deny-mode
// post-condition lists fak.fun's PoolTradingPanel and jingswap's smart-swap.ts build.
// A missing post-condition aborts the tx, so a pass here = the FE config works on-chain.
// Nothing is signed or broadcast.  Usage: node simulations/sim-smart-v3-pcs.mjs [mia pepe b]
import fs from 'node:fs';
import { Cl, Pc, PostConditionMode, cvToString, deserializeCV } from '@stacks/transactions';
import { SimulationBuilder, submitSimulationSteps, getNonce, buildUnsignedContractCallHex } from 'stxer';

const ROOT = new URL('..', import.meta.url).pathname;
const NODE = process.env.STACKS_API_URL || 'https://api.hiro.so';
const D = 'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22';
const SBTC = 'SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token';
const TRADER = 'SP2C7BCAP2NH3EYWCCVHJ6K0DMZBXDFKQ56KR7QN2';
const STX_BUYER = 'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22'; // ~42 STX spendable; TRADER has none
const BITFLOW_POOL = 'SM1793C4R5PZ4NS4VQ4WMP7SKKYVH8JZEWSZ9HCCR.xyk-pool-sbtc-stx-v-1-1';
const VELAR_POOL = 'SP20X3DC5R091J8B6YPQT638J8NR1W83KN6TN5BJY.univ2-pool-v1_0_0-0070';
const ALEX_VAULT = 'SP102V8P0F7JX67ARQ77WEA3D3CFB5XW39REDT0AM.amm-vault-v2-01';
const BITFLOW_PEPE_POOL = 'SM1793C4R5PZ4NS4VQ4WMP7SKKYVH8JZEWSZ9HCCR.xyk-pool-pepe-stx-v-1-1';
const VELAR_CORE = 'SP1Y5YSTAHZ88XYK1VPDH24GY0HPX5J4JECTMY4A1.univ2-core';

// = SMART_TOKENS in faktory-dao frontend/src/components/PoolTradingPanel.tsx (v3 entries)
const TOKENS = {
  mia: { smart: 'mia-smart-faktory-v3', pool: `${D}.mia-pool-faktory-v3-3`, token: 'SP1H1733V5MZ3SZ9XRW9FKYGEZT0JDGEB8Y634C7R.miamicoin-token-v2', asset: 'miamicoin',
    dex: [{ p: ALEX_VAULT, token: true, ustx: true }] },
  pepe: { smart: 'pepe-smart-faktory-v3', pool: `${D}.pepe-faktory-pool-v3`, token: 'SP1Z92MPDQEWZXW36VX71Q25HKF5K2EPCJ304F275.tokensoft-token-v4k68639zxz', asset: 'tokensoft-token',
    dex: [{ p: BITFLOW_PEPE_POOL, token: true, ustx: true }, { p: VELAR_CORE, token: true, ustx: true }] },
  b: { smart: 'b-smart-faktory-v3', pool: `${D}.b-faktory-pool-v3`, token: `${D}.b-faktory`, asset: 'B',
    dex: [{ p: ALEX_VAULT, token: true, ustx: true }] },
};

const report = { status: 'running', checks: [], url: null };
const out = `${ROOT}simulations/results/smart-v3-pcs.json`;
const save = () => fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
const check = (label, actual, ok) => {
  const pass = !!ok(actual);
  report.checks.push({ label, actual: String(actual), pass });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${label}: ${String(actual).slice(0, 200)}`); save();
  return pass;
};
async function withRetry(fn) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      const msg = String(e.message || e);
      if (i >= 6 || !/409|429|Too Many|busy|block info/i.test(msg)) throw e;
      await new Promise((ok) => setTimeout(ok, 4000 * (i + 1)));
    }
  }
}
let sid; const nonces = new Map();
const next = async (who) => { if (!nonces.has(who)) nonces.set(who, Number(await withRetry(() => getNonce(sid, who)))); const n = nonces.get(who); nonces.set(who, n + 1); return n; };
const run = async (who, contract, fn, args, pcs) => {
  const hex = await buildUnsignedContractCallHex({ sender: who, contract, functionName: fn, functionArgs: args, fee: 0, nonce: await next(who),
    postConditionMode: pcs ? PostConditionMode.Deny : PostConditionMode.Allow, postConditions: pcs ?? [] });
  const st = (await withRetry(() => submitSimulationSteps(sid, { steps: [{ Transaction: hex }] }))).steps[0];
  const r = st.Transaction ?? st.Result?.Transaction;
  if (!r || !('Ok' in r)) { nonces.delete(who); return `ENGINE ${JSON.stringify(r).slice(0, 300)}`; }
  const ok = r.Ok;
  if (ok.post_condition_aborted) return `PC-ABORT ${ok.vm_error ?? ''} result=${cvToString(deserializeCV(ok.result))}`;
  return ok.vm_error ? `VM ${ok.vm_error}` : cvToString(deserializeCV(ok.result));
};
const ev = async (code, ctx) => {
  const res = await withRetry(() => submitSimulationSteps(sid, { steps: [{ Eval: [D, '', ctx, code] }] }));
  const r = res.steps[0].Eval ?? res.steps[0].Result?.Eval;
  if (r && 'Ok' in r) return cvToString(deserializeCV(r.Ok));
  throw new Error(`eval ${code}: ${JSON.stringify(res.steps[0]).slice(0, 300)}`);
};

// handleSmartBuySbtc's list, verbatim in shape
function buyPcs(c, amountSats, minTokensOut) {
  const smart = `${D}.${c.smart}`;
  const dexPcs = c.dex.flatMap((d) => [
    ...(d.token ? [Pc.principal(d.p).willSendGte(0).ft(c.token, c.asset)] : []),
    ...(d.ustx ? [Pc.principal(d.p).willSendGte(0).ustx()] : []),
  ]);
  return [
    Pc.principal(TRADER).willSendEq(amountSats).ft(SBTC, 'sbtc-token'),
    Pc.principal(smart).willSendGte(minTokensOut).ft(c.token, c.asset),
    Pc.principal(smart).willSendEq(amountSats).ft(SBTC, 'sbtc-token'),
    Pc.principal(c.pool).willSendGte(0).ft(c.token, c.asset),
    ...dexPcs,
    ...dexPcs, // FE lists bitflow + velar families; both identical for ALEX tokens
    Pc.principal(BITFLOW_POOL).willSendGte(0).ustx(),
    Pc.principal(VELAR_POOL).willSendGte(0).ustx(),
    Pc.principal(VELAR_POOL).willSendGte(0).ft(SBTC, 'sbtc-token'),
    Pc.principal(smart).willSendGte(0).ustx(),
  ];
}

function buyStxPcs(c, amountUstx, minTokensOut, who = STX_BUYER) {
  const smart = `${D}.${c.smart}`;
  const dexPcs = c.dex.flatMap((d) => [
    ...(d.token ? [Pc.principal(d.p).willSendGte(0).ft(c.token, c.asset)] : []),
    ...(d.ustx ? [Pc.principal(d.p).willSendGte(0).ustx()] : []),
  ]);
  return [
    Pc.principal(who).willSendEq(amountUstx).ustx(),
    Pc.principal(smart).willSendGte(minTokensOut).ft(c.token, c.asset),
    Pc.principal(smart).willSendEq(amountUstx).ustx(),
    Pc.principal(smart).willSendGte(0).ft(SBTC, 'sbtc-token'),
    Pc.principal(c.pool).willSendGte(0).ft(c.token, c.asset),
    ...dexPcs, ...dexPcs,
    Pc.principal(BITFLOW_POOL).willSendGte(0).ft(SBTC, 'sbtc-token'),
    Pc.principal(VELAR_POOL).willSendGte(0).ft(SBTC, 'sbtc-token'),
    Pc.principal(VELAR_POOL).willSendGte(0).ustx(),
  ];
}
// jingswap smart-swap.ts smart-sell-for-<side> list
function sellPcs(c, side, amountIn, minOut) {
  const smart = `${D}.${c.smart}`;
  const dexPcs = c.dex.flatMap((d) => [
    ...(d.token ? [Pc.principal(d.p).willSendGte(0).ft(c.token, c.asset)] : []),
    ...(d.ustx ? [Pc.principal(d.p).willSendGte(0).ustx()] : []),
  ]);
  return [
    Pc.principal(TRADER).willSendEq(amountIn).ft(c.token, c.asset),
    Pc.principal(smart).willSendGte(0).ft(c.token, c.asset),
    side === 'sbtc' ? Pc.principal(smart).willSendGte(0).ustx() : Pc.principal(smart).willSendGte(0).ft(SBTC, 'sbtc-token'),
    side === 'sbtc' ? Pc.principal(smart).willSendGte(minOut).ft(SBTC, 'sbtc-token') : Pc.principal(smart).willSendGte(minOut).ustx(),
    Pc.principal(c.pool).willSendGte(0).ft(SBTC, 'sbtc-token'),
    ...dexPcs,
    Pc.principal(BITFLOW_POOL).willSendGte(0).ustx(),
    Pc.principal(BITFLOW_POOL).willSendGte(0).ft(SBTC, 'sbtc-token'),
    Pc.principal(VELAR_POOL).willSendGte(0).ustx(),
    Pc.principal(VELAR_POOL).willSendGte(0).ft(SBTC, 'sbtc-token'),
  ];
}
const uint = (s) => BigInt(String(s).match(/u(\d+)/)[1]);

async function main() {
  const syms = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(TOKENS);
  sid = await withRetry(() => SimulationBuilder.new({ stacksNodeAPI: NODE }).withSender(D).addVarRead(`${D}.mia-pool-faktory-v3-3`, 'pool-opened').run());
  report.url = `https://stxer.xyz/simulations/mainnet/${sid}`; console.log(report.url); save();
  let fails = 0;
  for (const s of syms) {
    const c = TOKENS[s]; const smart = `${D}.${c.smart}`;
    for (const ratio of [0, 50, 100]) {
      for (const flag of [true, false]) {
        const amt = 20_000;
        const r = await run(TRADER, smart, 'buy-with-sbtc', [Cl.uint(amt), Cl.uint(1), Cl.uint(ratio), Cl.bool(flag)], buyPcs(c, amt, 1));
        if (!check(`${s} buy-with-sbtc 20k sats ratio ${ratio} flag ${flag} under the FE Deny PCs`, r, (v) => v.startsWith('(ok'))) fails++;
      }
    }
    const r2 = await run(TRADER, smart, 'smart-buy-with-sbtc', [Cl.uint(20_000), Cl.uint(1)], buyPcs(c, 20_000, 1));
    if (!check(`${s} smart-buy-with-sbtc 20k sats under the FE Deny PCs`, r2, (v) => v.startsWith('(ok'))) fails++;
    // STX buys (handleSmartBuyStx / jingswap list)
    for (const ratio of [0, 50, 100]) {
      for (const flag of [true, false]) {
        const amt = 1_000_000; // 1 STX (STX_BUYER: ~42 STX spendable, rest stacked)
        const r = await run(STX_BUYER, smart, 'buy-with-stx', [Cl.uint(amt), Cl.uint(1), Cl.uint(ratio), Cl.bool(flag)], buyStxPcs(c, amt, 1));
        if (!check(`${s} buy-with-stx 1 STX ratio ${ratio} flag ${flag} under the Deny PCs`, r, (v) => v.startsWith('(ok'))) fails++;
      }
    }
    const r3 = await run(STX_BUYER, smart, 'smart-buy-with-stx', [Cl.uint(1_000_000), Cl.uint(1)], buyStxPcs(c, 1_000_000, 1));
    if (!check(`${s} smart-buy-with-stx 1 STX under the Deny PCs`, r3, (v) => v.startsWith('(ok'))) fails++;
    // sells of what was bought, a quarter each
    const held = uint(await ev(`(unwrap-panic (contract-call? '${c.token} get-balance '${TRADER}))`, c.pool));
    for (const side of ['sbtc', 'stx', 'sbtc', 'stx']) {
      const amt = held / 5n;
      const r = await run(TRADER, smart, `smart-sell-for-${side}`, [Cl.uint(amt), Cl.uint(1)], sellPcs(c, side, amt, 1));
      if (!check(`${s} smart-sell-for-${side} ${amt} units under the Deny PCs`, r, (v) => v.startsWith('(ok'))) fails++;
    }
    console.log(`  pool reserves ${await ev('(get-reserves-quote)', c.pool)}`);
  }
  report.status = fails ? 'fail' : 'pass'; save();
  console.log(`${fails ? 'FAIL' : 'PASS'} ${report.checks.length - fails}/${report.checks.length} ${report.url}`);
}
main().catch((e) => { report.status = 'fail'; report.error = String(e.message || e); save(); console.error('FAIL', e.message || e, report.url); process.exit(1); });
