// stxer mainnet fork on the LIVE b-faktory-pool-v3 (deployed by chavita.btc = SPV9K21):
//   deployed bytes = contracts/deploy/faktory-pool-v3.clar
//   -> chavita initialize-pool-direct with the B holders vote amounts
//      (6,446,950 sats + 221,696,139 B, seed LP locked to SP000000000000000000002Q6VF78)
//   -> core-v3 register-pool -> buys and sells (core-v3 execute + pool direct) -> add liquidity
//      (core-v3 0x02, pool direct, 20 tiny adds) and remove it (0x03); each result checked against
//      the pool quotes, slippage guards, the locked seed LP never diluted, reserves = balances.
// Nothing is signed or broadcast.  Usage: node simulations/sim-b-pool-live.mjs
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Cl, cvToString, deserializeCV } from '@stacks/transactions';
import { SimulationBuilder, getSimulationResult, submitSimulationSteps, getNonce, buildUnsignedContractCallHex } from 'stxer';

const ROOT = new URL('..', import.meta.url).pathname;
const NODE = process.env.STACKS_API_URL || 'https://api.hiro.so';
const D = 'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22';
const POOL = `${D}.b-faktory-pool-v3`;
const CORE = `${D}.fakfun-core-v3`;
const B = `${D}.b-faktory`;
const SBTC = 'SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token';
const SAINT = 'SP000000000000000000002Q6VF78';
const TRADER = 'SP2C7BCAP2NH3EYWCCVHJ6K0DMZBXDFKQ56KR7QN2'; // large mainnet sBTC wallet
const SEED = 6_446_950n;
const TOTAL_B = 221_696_139n * 10n ** 8n;
const EXTRA = TOTAL_B - SEED;

const report = { pool: POOL, status: 'running', checks: [], url: null };
const out = `${ROOT}simulations/results/b-pool-live.json`;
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
const pool = Cl.contractPrincipal(D, 'b-faktory-pool-v3');
const bTok = Cl.contractPrincipal(D, 'b-faktory');

async function invariants(label) {
  const r = await reserves();
  check(`${label}: pool sBTC balance = sbtc reserve`, await bal(SBTC, POOL), field(r, 'sbtc'));
  check(`${label}: pool B balance = token reserve`, await bal(B, POOL), field(r, 'token'));
}

async function main() {
  // live bytes = the deploy copy
  const src = await (await fetch(`${NODE}/v2/contracts/source/${D}/b-faktory-pool-v3?proof=0`)).json();
  const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
  check('live b-faktory-pool-v3 source = contracts/deploy/faktory-pool-v3.clar',
    sha(src.source), sha(fs.readFileSync(`${ROOT}contracts/deploy/faktory-pool-v3.clar`, 'utf8')));

  sid = await withRetry(() => SimulationBuilder.new({ stacksNodeAPI: NODE }).withSender(D).addVarRead(POOL, 'pool-opened').run());
  report.url = `https://stxer.xyz/simulations/mainnet/${sid}`; console.log(report.url); save();
  check('pool not opened yet on mainnet', await ev('(var-get pool-opened)'), 'false');

  // 1. chavita has the vote amounts
  const satsBefore = check('chavita sBTC >= seed', await bal(SBTC, D), (v) => v >= SEED);
  const bBefore = check('chavita B >= 221,696,139 B', await bal(B, D), (v) => v >= TOTAL_B);

  // 2. init
  check('initialize-pool-direct by a non-admin fails', (await tx('x', TRADER, POOL, 'initialize-pool-direct',
    [bTok, Cl.stringAscii('B'), Cl.uint(SEED), Cl.uint(EXTRA), Cl.stringAscii('sBTC-B lp-token'), Cl.stringAscii('sBTC-B')])).result, '(err u403)');
  await tx('chavita initialize-pool-direct (6,446,950 sats + 221,696,139 B)', D, POOL, 'initialize-pool-direct',
    [bTok, Cl.stringAscii('B'), Cl.uint(SEED), Cl.uint(EXTRA), Cl.stringAscii('sBTC-B lp-token'), Cl.stringAscii('sBTC-B')], '(ok true)');
  const r0 = await reserves();
  check('reserves: sbtc = 6,446,950', field(r0, 'sbtc'), SEED);
  check('reserves: token = 221,696,139 B - 1 unit (asset proof to fee-to)', field(r0, 'token'), TOTAL_B - 1n);
  check('lp-supply = seed', field(r0, 'lp-supply'), SEED);
  check('all LP locked at SP000000000000000000002Q6VF78', uint(await ev(`(unwrap-panic (get-balance '${SAINT}))`)), SEED);
  check('chavita holds no LP', uint(await ev(`(unwrap-panic (get-balance '${D}))`)), 0n);
  check('chavita paid exactly the seed sats', satsBefore - (await bal(SBTC, D)), SEED);
  check('chavita paid exactly 221,696,139 B', bBefore - (await bal(B, D)), TOTAL_B);
  report.priceSatsPerB = Number(SEED) / Number(TOTAL_B / 10n ** 8n);
  console.log(`  price ${report.priceSatsPerB.toFixed(8)} sats/B`);
  check('second init fails', (await tx('x', D, POOL, 'initialize-pool-direct',
    [bTok, Cl.stringAscii('B'), Cl.uint(SEED), Cl.uint(0), Cl.stringAscii('x'), Cl.stringAscii('x')])).result, '(err u403)');
  await invariants('after init');

  // 3. register on core-v3
  const h = uint(await ev('burn-block-height'));
  await tx('core-v3 register-pool (chavita)', D, CORE, 'register-pool',
    [pool, Cl.stringAscii('sBTC-B lp-token'), Cl.stringAscii('sBTC-B'), Cl.principal(SBTC), Cl.principal(B), Cl.uint(h), Cl.uint(3000),
      Cl.some(Cl.stringUtf8(`https://fak.fun/pools/${POOL}`))], (v) => /^\(ok u\d+\)$/.test(v));

  // 4. trader buys + sells through core-v3 execute (what the FE + smarts call)
  const buyAmt = 100_000n;
  const qb = await quote(buyAmt, true);
  check('core-v3 buy with min-out above the quote fails (slippage)', (await tx('x', TRADER, CORE, 'execute',
    [pool, bTok, Cl.uint(buyAmt), Cl.uint(field(qb, 'user-out') + 1n), Cl.uint(0), Cl.some(Cl.bufferFromHex('00'))])).result, (v) => v.startsWith('(err'));
  const b0 = await bal(B, TRADER);
  await tx('trader buys 100,000 sats of B via core-v3 execute (min-out = quote)', TRADER, CORE, 'execute',
    [pool, bTok, Cl.uint(buyAmt), Cl.uint(field(qb, 'user-out')), Cl.uint(0), Cl.some(Cl.bufferFromHex('00'))], (v) => v.startsWith('(ok'));
  const gotB = check('trader got exactly the quoted B', (await bal(B, TRADER)) - b0, field(qb, 'user-out'));
  console.log(`  100,000 sats -> ${Number(gotB) / 1e8} B`);
  await invariants('after core buy');

  const sellAmt = gotB / 2n;
  const qs = await quote(sellAmt, false);
  const s0 = await bal(SBTC, TRADER);
  await tx('trader sells half of it via core-v3 execute (min-out = quote)', TRADER, CORE, 'execute',
    [pool, bTok, Cl.uint(sellAmt), Cl.uint(field(qs, 'user-out')), Cl.uint(0), Cl.some(Cl.bufferFromHex('01'))], (v) => v.startsWith('(ok'));
  const gotS = check('trader got exactly the quoted sats', (await bal(SBTC, TRADER)) - s0, field(qs, 'user-out'));
  console.log(`  ${Number(sellAmt) / 1e8} B -> ${gotS} sats`);
  await invariants('after core sell');

  // 5. pool direct (standard wallet, gated pool allows it)
  const qb2 = await quote(20_000n, true);
  await tx('trader buys 20,000 sats of B on the pool directly', TRADER, POOL, 'buy', [bTok, Cl.uint(20_000), Cl.uint(field(qb2, 'user-out'))], (v) => v.startsWith('(ok'));
  const rest = (await bal(B, TRADER)) - b0;
  const qs2 = await quote(rest, false);
  const s1 = await bal(SBTC, TRADER);
  await tx('trader sells all remaining B on the pool directly', TRADER, POOL, 'sell', [bTok, Cl.uint(rest), Cl.uint(field(qs2, 'user-out'))], (v) => v.startsWith('(ok'));
  check('direct sell paid exactly the quote', (await bal(SBTC, TRADER)) - s1, field(qs2, 'user-out'));
  await invariants('after direct trades');

  // 6. chavita trades too (round trip via core-v3)
  const qb3 = await quote(4_000n, true); // chavita keeps ~5,133 sats after the seed
  await tx('chavita buys 4,000 sats of B via core-v3', D, CORE, 'execute',
    [pool, bTok, Cl.uint(4_000), Cl.uint(field(qb3, 'user-out')), Cl.uint(0), Cl.some(Cl.bufferFromHex('00'))], (v) => v.startsWith('(ok'));
  const qs3 = await quote(field(qb3, 'user-out'), false);
  await tx('chavita sells that B back via core-v3', D, CORE, 'execute',
    [pool, bTok, Cl.uint(field(qb3, 'user-out')), Cl.uint(field(qs3, 'user-out')), Cl.uint(0), Cl.some(Cl.bufferFromHex('01'))], (v) => v.startsWith('(ok'));
  await invariants('after chavita trades');

  // 7. trader adds liquidity (core-v3 op 0x02 + pool direct + 20 tiny adds), then removes it (op 0x03)
  const lpBal = async (who) => uint(await ev(`(unwrap-panic (get-balance '${who}))`));
  const ceilQ = async (lp) => ev(`(get-liquidity-quote-ceil u${lp})`);
  const floorQ = async (lp) => ev(`(get-liquidity-quote-floor u${lp})`);
  const saintValue = async () => { const q = await floorQ(await lpBal(SAINT)); return { sbtc: field(q, 'sbtc'), token: field(q, 'token') }; };
  const qbuy = await quote(300_000n, true);
  await tx('trader buys 300,000 sats of B via core-v3 (B for the add)', TRADER, CORE, 'execute',
    [pool, bTok, Cl.uint(300_000), Cl.uint(field(qbuy, 'user-out')), Cl.uint(0), Cl.some(Cl.bufferFromHex('00'))], (v) => v.startsWith('(ok'));
  const saint0 = await saintValue();
  const lpAdd = 100_000n;
  const qa = await ceilQ(lpAdd);
  console.log(`  ${lpAdd} LP costs ${qa}`);
  check('add with max sats below the quote fails (slippage)', (await tx('x', TRADER, CORE, 'execute',
    [pool, bTok, Cl.uint(lpAdd), Cl.uint(field(qa, 'sbtc') - 1n), Cl.uint(field(qa, 'token')), Cl.some(Cl.bufferFromHex('02'))])).result, '(err u407)');
  const sa = await bal(SBTC, TRADER), ba = await bal(B, TRADER);
  await tx(`trader adds ${lpAdd} LP via core-v3 execute (max = ceil quote)`, TRADER, CORE, 'execute',
    [pool, bTok, Cl.uint(lpAdd), Cl.uint(field(qa, 'sbtc')), Cl.uint(field(qa, 'token')), Cl.some(Cl.bufferFromHex('02'))], (v) => v.startsWith('(ok'));
  check('add paid exactly the quoted sats', sa - (await bal(SBTC, TRADER)), field(qa, 'sbtc'));
  check('add paid exactly the quoted B', ba - (await bal(B, TRADER)), field(qa, 'token'));
  check('trader holds the LP', await lpBal(TRADER), lpAdd);
  const qd = await ceilQ(10_000n);
  await tx('trader adds 10,000 LP on the pool directly', TRADER, POOL, 'add-liquidity',
    [bTok, Cl.uint(10_000), Cl.uint(field(qd, 'sbtc')), Cl.uint(field(qd, 'token'))], (v) => v.startsWith('(ok'));
  for (let i = 0; i < 20; i++) {
    const q = await ceilQ(1n);
    await tx(`tiny add ${i + 1}/20 (1 LP)`, TRADER, POOL, 'add-liquidity', [bTok, Cl.uint(1), Cl.uint(field(q, 'sbtc')), Cl.uint(field(q, 'token'))]);
  }
  const saint1 = await saintValue();
  check('locked seed LP lost no sats to the adds', saint1.sbtc, (v) => v >= saint0.sbtc);
  check('locked seed LP lost no B to the adds', saint1.token, (v) => v >= saint0.token);
  await invariants('after adds');
  const qb4 = await quote(50_000n, true);
  const bb = await bal(B, TRADER);
  await tx('trader buys 50,000 sats of B via core-v3 after the adds', TRADER, CORE, 'execute',
    [pool, bTok, Cl.uint(50_000), Cl.uint(field(qb4, 'user-out')), Cl.uint(0), Cl.some(Cl.bufferFromHex('00'))], (v) => v.startsWith('(ok'));
  const got4 = check('buy got exactly the quote', (await bal(B, TRADER)) - bb, field(qb4, 'user-out'));
  const qs4 = await quote(got4, false);
  await tx('trader sells it back via core-v3', TRADER, CORE, 'execute',
    [pool, bTok, Cl.uint(got4), Cl.uint(field(qs4, 'user-out')), Cl.uint(0), Cl.some(Cl.bufferFromHex('01'))], (v) => v.startsWith('(ok'));
  const lpAll = await lpBal(TRADER);
  const qr = await floorQ(lpAll);
  const sr = await bal(SBTC, TRADER), br = await bal(B, TRADER);
  await tx(`trader removes all ${lpAll} LP via core-v3 (min = floor quote)`, TRADER, CORE, 'execute',
    [pool, bTok, Cl.uint(lpAll), Cl.uint(field(qr, 'sbtc')), Cl.uint(field(qr, 'token')), Cl.some(Cl.bufferFromHex('03'))], (v) => v.startsWith('(ok'));
  check('remove paid exactly the quoted sats', (await bal(SBTC, TRADER)) - sr, field(qr, 'sbtc'));
  check('remove paid exactly the quoted B', (await bal(B, TRADER)) - br, field(qr, 'token'));
  check('trader LP = 0', await lpBal(TRADER), 0n);
  check('locked seed LP still whole after the remove (sats)', (await saintValue()).sbtc, (v) => v >= saint0.sbtc);
  await invariants('end');
  report.status = 'pass'; save();
  console.log(`PASS ${report.checks.length}/${report.checks.length} ${report.url}`);
}

main().catch((e) => { report.status = 'fail'; report.error = String(e.message || e); save(); console.error('FAIL', e.message || e, report.url); process.exit(1); });
