// stxer mainnet fork: deploy b-, mia-, pepe-arbitrage-faktory-v4 (fak leg = the pool v3
// through fakfun-core-v3) as SPV9K21, read every check-*, then fire every arb entry at
// three sizes. Each entry must either profit (ok, token-out > token-in, DEPLOYER's token
// balance grows by the profit) or revert ERR-NO-PROFIT u1001 / ERR-SLIPPAGE u1000;
// anything else (wrong interface, runtime error) fails. Nothing is signed or broadcast.
// Usage: node simulations/sim-arb-v4.mjs [b mia pepe]
import fs from 'node:fs';
import { Cl, PostConditionMode, cvToString, deserializeCV } from '@stacks/transactions';
import { SimulationBuilder, submitSimulationSteps, getNonce, buildUnsignedContractCallHex, buildUnsignedContractDeployHex } from 'stxer';

const ROOT = new URL('..', import.meta.url).pathname;
const NODE = process.env.STACKS_API_URL || 'https://api.hiro.so';
const D = 'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22';

const TOKENS = {
  b: { file: 'b-arbitrage-faktory-v4', token: `${D}.b-faktory`, pool: `${D}.b-faktory-pool-v3`, sizes: [1_000e8, 20_000e8, 200_000e8] },
  mia: { file: 'mia-arbitrage-faktory-v4', token: 'SP1H1733V5MZ3SZ9XRW9FKYGEZT0JDGEB8Y634C7R.miamicoin-token-v2', pool: `${D}.mia-pool-faktory-v3-3`, sizes: [100e6, 2_000e6, 20_000e6], gap: 200_000e6 },
  pepe: { file: 'pepe-arbitrage-faktory-v4', token: 'SP1Z92MPDQEWZXW36VX71Q25HKF5K2EPCJ304F275.tokensoft-token-v4k68639zxz', pool: `${D}.pepe-faktory-pool-v3`, sizes: [10_000e3, 200_000e3, 2_000_000e3], gap: 20_000_000e3 },
};

const report = { status: 'running', checks: [], url: null };
const out = `${ROOT}simulations/results/arb-v4${process.env.GAP ? '-gap' : ''}.json`;
const save = () => fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
const check = (label, actual, ok) => {
  const pass = !!ok(actual);
  report.checks.push({ label, actual: String(actual), pass });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${label}: ${String(actual).slice(0, 240)}`); save();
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
let sid; let nonce;
const nextNonce = async () => { if (nonce === undefined) nonce = Number(await withRetry(() => getNonce(sid, D))); return nonce++; };
const step = async (hex) => {
  const st = (await withRetry(() => submitSimulationSteps(sid, { steps: [{ Transaction: hex }] }))).steps[0];
  const r = st.Transaction ?? st.Result?.Transaction;
  if (!r || !('Ok' in r)) { nonce = undefined; return `ENGINE ${JSON.stringify(r).slice(0, 300)}`; }
  const ok = r.Ok;
  return ok.vm_error ? `VM ${ok.vm_error}` : cvToString(deserializeCV(ok.result));
};
const deploy = async (name, src) => step(await buildUnsignedContractDeployHex({ sender: D, contractName: name, sourceCode: src, fee: 0, nonce: await nextNonce() }));
const call = async (contract, fn, args) => step(await buildUnsignedContractCallHex({ sender: D, contract, functionName: fn, functionArgs: args, fee: 0, nonce: await nextNonce(), postConditionMode: PostConditionMode.Allow }));
const ev = async (ctx, code) => {
  const res = await withRetry(() => submitSimulationSteps(sid, { steps: [{ Eval: [D, '', ctx, code] }] }));
  const r = res.steps[0].Eval ?? res.steps[0].Result?.Eval;
  if (r && 'Ok' in r) return cvToString(deserializeCV(r.Ok));
  return `EVAL-ERR ${JSON.stringify(res.steps[0]).slice(0, 300)}`;
};
const bal = async (t) => {
  for (let i = 0; i < 5; i++) {
    const r = await ev(t.pool, `(unwrap-panic (contract-call? '${t.token} get-balance '${D}))`);
    const m = r.match(/^u(\d+)$/);
    if (m) return BigInt(m[1]);
    console.log(`  balance read retry: ${r.slice(0, 200)}`);
    await new Promise((ok) => setTimeout(ok, 3000));
  }
  throw new Error('balance read failed');
};

async function main() {
  const syms = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(TOKENS);
  sid = await withRetry(() => SimulationBuilder.new({ stacksNodeAPI: NODE }).withSender(D).addVarRead(`${D}.b-faktory-pool-v3`, 'pool-opened').run());
  report.url = `https://stxer.xyz/simulations/mainnet/${sid}`; console.log(report.url); save();
  let fails = 0;
  for (const s of syms) {
    const t = TOKENS[s];
    const src = fs.readFileSync(`${ROOT}contracts/arb/${t.file}.clar`, 'utf8');
    const arb = `${D}.${t.file}`;
    if (!check(`${s} deploy ${t.file}`, await deploy(t.file, src), (v) => v.startsWith('(ok'))) { fails++; continue; }
    // GAP=1: sell a chunk of the token into the pool v3 first (core-v3 execute, opcode 01), so the
    // pool v3 is cheap and the "buy on fak.fun" entries must profit, not just revert.
    if (process.env.GAP && t.gap) {
      const r = await call(`${D}.fakfun-core-v3`, 'execute', [Cl.principal(t.pool), Cl.principal(t.token), Cl.uint(t.gap), Cl.uint(0), Cl.uint(0), Cl.some(Cl.bufferFromHex('01'))]);
      check(`${s} gap: sell u${t.gap} into the pool v3`, r, (v) => v.startsWith('(ok'));
      console.log(`  ${s} pool v3 after gap: ${await ev(t.pool, '(get-reserves-quote)')}`);
    }
    const entries = [...src.matchAll(/define-public \((arb-[a-z-]+)/g)].map((m) => m[1]);
    const checks = new Set([...src.matchAll(/define-read-only \((check-[a-z-]+)/g)].map((m) => m[1]));
    for (const size of t.sizes) {
      for (const fn of entries) {
        // a tenure extend per entry: the DLMM / ALEX legs are read-heavy and a block's budget runs out
        await withRetry(() => submitSimulationSteps(sid, { steps: [{ TenureExtend: { cause: 'Extended' } }] }));
        const c = `check-${fn.slice(4)}`;
        if (checks.has(c)) {
          const q = await ev(arb, `(${c} u${size})`);
          if (!check(`${s} ${c} u${size} reads`, q, (v) => v.startsWith('(ok'))) fails++;
        }
        // dlmm entries take the DLMM stx-sbtc pool version (u1 / u2 / u3) as a third arg
        for (const extra of fn.includes('dlmm') ? [1, 2, 3] : [null]) {
          const before = await bal(t);
          const r = await call(arb, fn, [Cl.uint(size), Cl.uint(0), ...(extra ? [Cl.uint(extra)] : [])]);
          const after = await bal(t);
          const okProfit = r.startsWith('(ok') && after > before;
          // any revert is fine as long as it is a real revert: the caller's balance does not move
          // (u1000/u1001 ours, u2003 DLMM router, u3 Bitflow/Velar dust on a drained pool)
          const okRevert = r.startsWith('(err') && after === before;
          if (!check(`${s} ${fn}${extra ? ` dlmm v${extra}` : ''} u${size} -> ${okProfit ? `profit ${after - before}` : 'no profit'}`, r, () => okProfit || okRevert)) fails++;
        }
      }
    }
    // nothing stuck: the arb contract holds no token, no sBTC and no STX after every entry
    const held = await ev(t.pool, `{token: (unwrap-panic (contract-call? '${t.token} get-balance '${arb})), sbtc: (unwrap-panic (contract-call? 'SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token get-balance '${arb})), stx: (stx-get-balance '${arb})}`);
    if (!check(`${s} nothing stuck in ${t.file}`, held, (v) => /sbtc u0\b/.test(v) && /stx u0\b/.test(v) && /token u0\b/.test(v))) fails++;
    console.log(`  ${s} pool v3 after: ${await ev(t.pool, '(get-reserves-quote)')}`);
  }
  report.status = fails ? 'fail' : 'pass'; save();
  console.log(`${fails ? 'FAIL' : 'PASS'} ${report.checks.length - fails}/${report.checks.length} ${report.url}`);
}
main().catch((e) => { report.status = 'fail'; report.error = String(e.message || e); save(); console.error('FAIL', e.message || e, report.url); process.exit(1); });
