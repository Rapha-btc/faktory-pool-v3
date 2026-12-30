// stxer mainnet fork on the LIVE mia-pool-faktory-v3-3 (deployed, initialized and registered
// on fakfun-core-v3 by chavita.btc on 2026-12-30): a trader adds liquidity (core-v3 execute
// op 0x02 and pool add-liquidity), then buys and sells through core-v3, then removes.
// Each result checked against the pool quotes; adds never dilute the locked seed LP;
// reserves = balances.  Nothing is signed or broadcast.  Usage: node simulations/sim-mia-pool-live.mjs
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Cl, cvToString, deserializeCV } from '@stacks/transactions';
import { SimulationBuilder, getSimulationResult, submitSimulationSteps, getNonce, buildUnsignedContractCallHex } from 'stxer';

const ROOT = new URL('..', import.meta.url).pathname;
const NODE = process.env.STACKS_API_URL || 'https://api.hiro.so';
const D = 'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22';
const POOL = `${D}.mia-pool-faktory-v3-3`;
const CORE = `${D}.fakfun-core-v3`;
const MIA = 'SP1H1733V5MZ3SZ9XRW9FKYGEZT0JDGEB8Y634C7R.miamicoin-token-v2';
const SBTC = 'SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token';
const SAINT = 'SP000000000000000000002Q6VF78';
const TRADER = 'SP2C7BCAP2NH3EYWCCVHJ6K0DMZBXDFKQ56KR7QN2'; // large mainnet sBTC wallet

const report = { pool: POOL, status: 'running', checks: [], url: null };
const out = `${ROOT}simulations/results/mia-pool-live.json`;
const save = () => fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
const check = (label, actual, expected) => {
  const pass = typeof expected === 'function' ? !!expected(actual) : String(actual) === String(expected);
  report.checks.push({ label, actual: String(actual), expected: typeof expected === 'function' ? 'predicate' : String(expected), pass });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${label}: ${String(actual).slice(0, 220)}`); save();
  if (!pass) throw new Error(`${label}: got ${actual}`);
  return actual;
};
async function withRetry(fn) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      const st = e.status ?? e.response?.status; const msg = String(e.message || e);
      if (i >= 6 || !(st === 409 || st === 429 || /429|Too Many|busy|block info/i.test(msg))) throw e;
      await new Promise((ok) => setTimeout(ok, 4000 * (i + 1)));
    }
  }
}

let sid;
const nonces = new Map();
const next = async (who) => { if (!nonces.has(who)) nonces.set(who, Number(await withRetry(() => getNonce(sid, who)))); const n = nonces.get(who); nonces.set(who, n + 1); return n; };
const receipt = (step) => {
  const r = step.Transaction ?? step.Result?.Transaction;
  if (!r || !('Ok' in r)) return { engine: true, result: `ENGINE ${JSON.stringify(r).slice(0, 400)}` };
  const ok = r.Ok;
  return { result: ok.vm_error ? `VM ${ok.vm_error}` : cvToString(deserializeCV(ok.result)) };
};
const tx = async (label, who, contract, fn, args, expected) => {
  const hex = await buildUnsignedContractCallHex({ sender: who, contract, functionName: fn, functionArgs: args, fee: 0, nonce: await next(who) });
  const r = receipt((await withRetry(() => submitSimulationSteps(sid, { steps: [{ Transaction: hex }] }))).steps[0]);
  if (r.engine) nonces.delete(who);
  if (expected != null) check(label, r.result, expected);
  return r;
};
const ev = async (code) => {
  const res = await withRetry(() => submitSimulationSteps(sid, { steps: [{ Eval: [D, '', POOL, code] }] }));
  const r = res.steps[0].Eval ?? res.steps[0].Result?.Eval;
  if (r && 'Ok' in r) return cvToString(deserializeCV(r.Ok));
  throw new Error(`eval ${code}: ${JSON.stringify(res.steps[0]).slice(0, 400)}`);
};
const uint = (s) => BigInt(String(s).match(/u(\d+)/)[1]);
const field = (repr, k) => BigInt(repr.match(new RegExp(`\\(${k} u(\\d+)\\)`))[1]);
const bal = async (tok, who) => uint(await ev(`(unwrap-panic (contract-call? '${tok} get-balance '${who}))`));
const reserves = async () => ev(`(get-reserves-quote)`);
const quote = async (amt, buy) => ev(`(get-exchange-quote u${amt} ${buy})`);
const pool = Cl.contractPrincipal(D, 'mia-pool-faktory-v3-3');
const mia = Cl.contractPrincipal('SP1H1733V5MZ3SZ9XRW9FKYGEZT0JDGEB8Y634C7R', 'miamicoin-token-v2');

async function invariants(label) {
  const r = await reserves();
  check(`${label}: pool sBTC balance = sbtc reserve`, await bal(SBTC, POOL), field(r, 'sbtc'));
  check(`${label}: pool MIA balance = token reserve`, await bal(MIA, POOL), field(r, 'token'));
}
const lpBal = async (who) => uint(await ev(`(unwrap-panic (get-balance '${who}))`));
const ceilQ = async (lp) => ev(`(get-liquidity-quote-ceil u${lp})`);
const floorQ = async (lp) => ev(`(get-liquidity-quote-floor u${lp})`);
const op = (h) => Cl.some(Cl.bufferFromHex(h));
// value of the locked seed LP, in sats + MIA at the current reserves
const saintValue = async () => { const q = await floorQ(await lpBal(SAINT)); return { sbtc: field(q, 'sbtc'), token: field(q, 'token') }; };

async function main() {
  const src = await (await fetch(`${NODE}/v2/contracts/source/${D}/mia-pool-faktory-v3-3?proof=0`)).json();
  const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
  check('live mia-pool-faktory-v3-3 source = contracts/deploy/faktory-pool-v3.clar',
    sha(src.source), sha(fs.readFileSync(`${ROOT}contracts/deploy/faktory-pool-v3.clar`, 'utf8')));

  sid = await withRetry(() => SimulationBuilder.new({ stacksNodeAPI: NODE }).withSender(D).addVarRead(POOL, 'pool-opened').run());
  report.url = `https://stxer.xyz/simulations/mainnet/${sid}`; console.log(report.url); save();
  check('pool opened on mainnet', await ev('(var-get pool-opened)'), 'true');
  check('registered on fakfun-core-v3', await ev(`(is-some (contract-call? '${CORE} get-pool-by-contract '${POOL}))`), 'true');
  console.log(`  live reserves ${await reserves()}`);
  await invariants('live');

  // 1. trader gets MIA by buying through core-v3
  const qb = await quote(200_000n, true);
  const m0 = await bal(MIA, TRADER);
  await tx('trader buys 200,000 sats of MIA via core-v3 execute (min-out = quote)', TRADER, CORE, 'execute',
    [pool, mia, Cl.uint(200_000), Cl.uint(field(qb, 'user-out')), Cl.uint(0), op('00')], (v) => v.startsWith('(ok'));
  check('trader got exactly the quoted MIA', (await bal(MIA, TRADER)) - m0, field(qb, 'user-out'));
  await invariants('after buy');

  // 2. add liquidity through core-v3 (op 0x02: amount = LP, limit-a = max sats, limit-b = max MIA)
  const saint0 = await saintValue();
  const lpAdd = 20_000n;
  const qa = await ceilQ(lpAdd);
  console.log(`  ${lpAdd} LP costs ${qa}`);
  check('add with max sats below the quote fails (slippage)', (await tx('x', TRADER, CORE, 'execute',
    [pool, mia, Cl.uint(lpAdd), Cl.uint(field(qa, 'sbtc') - 1n), Cl.uint(field(qa, 'token')), op('02')])).result, '(err u407)');
  const s0 = await bal(SBTC, TRADER), m1 = await bal(MIA, TRADER);
  await tx(`trader adds ${lpAdd} LP via core-v3 execute (max = ceil quote)`, TRADER, CORE, 'execute',
    [pool, mia, Cl.uint(lpAdd), Cl.uint(field(qa, 'sbtc')), Cl.uint(field(qa, 'token')), op('02')], (v) => v.startsWith('(ok'));
  check('add paid exactly the quoted sats', s0 - (await bal(SBTC, TRADER)), field(qa, 'sbtc'));
  check('add paid exactly the quoted MIA', m1 - (await bal(MIA, TRADER)), field(qa, 'token'));
  check('trader holds the LP', await lpBal(TRADER), lpAdd);
  await invariants('after core add');

  // 3. add liquidity on the pool directly
  const qd = await ceilQ(5_000n);
  await tx('trader adds 5,000 LP on the pool directly', TRADER, POOL, 'add-liquidity',
    [mia, Cl.uint(5_000), Cl.uint(field(qd, 'sbtc')), Cl.uint(field(qd, 'token'))], (v) => v.startsWith('(ok'));
  check('trader LP = 25,000', await lpBal(TRADER), 25_000n);
  // 20 tiny adds (the old rounding attack): each costs the ceil quote, so the seed LP never loses
  for (let i = 0; i < 20; i++) {
    const q = await ceilQ(1n);
    await tx(`tiny add ${i + 1}/20 (1 LP)`, TRADER, POOL, 'add-liquidity', [mia, Cl.uint(1), Cl.uint(field(q, 'sbtc')), Cl.uint(field(q, 'token'))]);
  }
  const saint1 = await saintValue();
  check('locked seed LP lost no sats to the adds', saint1.sbtc, (v) => v >= saint0.sbtc);
  check('locked seed LP lost no MIA to the adds', saint1.token, (v) => v >= saint0.token);
  await invariants('after direct adds');

  // 4. buy + sell through core-v3 with the extra liquidity
  const qb2 = await quote(50_000n, true);
  const m2 = await bal(MIA, TRADER);
  await tx('trader buys 50,000 sats of MIA via core-v3', TRADER, CORE, 'execute',
    [pool, mia, Cl.uint(50_000), Cl.uint(field(qb2, 'user-out')), Cl.uint(0), op('00')], (v) => v.startsWith('(ok'));
  const got = check('buy got exactly the quote', (await bal(MIA, TRADER)) - m2, field(qb2, 'user-out'));
  const qs = await quote(got, false);
  check('sell with min-out above the quote fails (slippage)', (await tx('x', TRADER, CORE, 'execute',
    [pool, mia, Cl.uint(got), Cl.uint(field(qs, 'user-out') + 1n), Cl.uint(0), op('01')])).result, '(err u407)');
  const s1 = await bal(SBTC, TRADER);
  await tx('trader sells it back via core-v3', TRADER, CORE, 'execute',
    [pool, mia, Cl.uint(got), Cl.uint(field(qs, 'user-out')), Cl.uint(0), op('01')], (v) => v.startsWith('(ok'));
  check('sell got exactly the quote', (await bal(SBTC, TRADER)) - s1, field(qs, 'user-out'));
  await invariants('after core trades');

  // 5. remove all trader LP through core-v3 (op 0x03: limit-a = min sats, limit-b = min MIA)
  const lpAll = await lpBal(TRADER);
  const qr = await floorQ(lpAll);
  const s2 = await bal(SBTC, TRADER), m3 = await bal(MIA, TRADER);
  await tx(`trader removes all ${lpAll} LP via core-v3 (min = floor quote)`, TRADER, CORE, 'execute',
    [pool, mia, Cl.uint(lpAll), Cl.uint(field(qr, 'sbtc')), Cl.uint(field(qr, 'token')), op('03')], (v) => v.startsWith('(ok'));
  check('remove paid exactly the quoted sats', (await bal(SBTC, TRADER)) - s2, field(qr, 'sbtc'));
  check('remove paid exactly the quoted MIA', (await bal(MIA, TRADER)) - m3, field(qr, 'token'));
  check('trader LP = 0', await lpBal(TRADER), 0n);
  const saint2 = await saintValue();
  check('locked seed LP still whole after the remove (sats)', saint2.sbtc, (v) => v >= saint0.sbtc);
  await invariants('end');
  report.status = 'pass'; save();
  console.log(`PASS ${report.checks.length}/${report.checks.length} ${report.url}`);
}

main().catch((e) => { report.status = 'fail'; report.error = String(e.message || e); save(); console.error('FAIL', e.message || e, report.url); process.exit(1); });
