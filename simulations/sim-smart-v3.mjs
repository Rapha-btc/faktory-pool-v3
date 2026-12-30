// stxer mainnet-fork sims of the v3 smart routers + scans.
// Per token, one session, all from the real deployer (chavita.btc, SPV9K21), unversioned deploys (Clarity 7):
//   deploy <pool> (generic faktory-pool-v3.clar) -> deploy smart v3 + scan v3
//   -> deployer buys tokens on the external DEX through the smart (fak-ratio 0) to get a market price
//   -> initialize-pool-direct (100k sats seed) -> core-v3 register-pool
//   -> trader (real sBTC wallet) trades every route, each result checked against the quotes
// Nothing is signed or broadcast.  Usage: node simulations/sim-smart-v3.mjs [mia pepe ...]
import fs from 'node:fs';
import { Cl, cvToString, cvToJSON, deserializeCV } from '@stacks/transactions';
import { SimulationBuilder, getSimulationResult, getSimulationTip, submitSimulationSteps, getNonce,
  buildUnsignedContractCallHex, buildUnsignedContractDeployHex } from 'stxer';

const ROOT = new URL('..', import.meta.url).pathname;
const NODE = process.env.STACKS_API_URL || 'https://api.hiro.so';
const D = 'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22';
const CORE = `${D}.fakfun-core-v3`;
const SBTC = 'SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token';
const TRADER = 'SP2C7BCAP2NH3EYWCCVHJ6K0DMZBXDFKQ56KR7QN2'; // large mainnet sBTC wallet
const XYK_CORE = 'SM1793C4R5PZ4NS4VQ4WMP7SKKYVH8JZEWSZ9HCCR.xyk-core-v-1-2';
const XYK_POOL = 'SM1793C4R5PZ4NS4VQ4WMP7SKKYVH8JZEWSZ9HCCR.xyk-pool-sbtc-stx-v-1-1';
const STX_TOKEN = 'SM1793C4R5PZ4NS4VQ4WMP7SKKYVH8JZEWSZ9HCCR.token-stx-v-1-2';
const SEED = 100000n;
const read = (f) => fs.readFileSync(`${ROOT}${f}`, 'utf8');
// DEPLOY=1: the comment-free, clarinet-formatted copies in contracts/deploy/ (the bytes that get deployed)
const DIR = process.env.DEPLOY ? 'contracts/deploy' : 'contracts';

const TOKENS = ['mia', 'flatearth', 'leo', 'lwb', 'pepe', 'rock', 'welsh', 'b'];
function cfg(sym) {
  const smartName = sym === 'rock' ? 'rock-smart-faktory-v3' : `${sym}-smart-faktory-v3`;
  const scanName = `${sym}-smart-scan-v3`;
  const smart = read(`${DIR}/${smartName}.clar`);
  const scan = read(`${DIR}/${scanName}.clar`);
  const pool = smart.match(/define-constant POOL '\S+?\.([\w-]+)\)/)?.[1]
    ?? smart.match(/'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22\.([\w-]+-pool[\w-]*)/)[1];
  const tokVar = /define-constant MIA '/.test(smart) ? 'MIA' : 'TOKEN';
  // b-smart has no token constants: the token is written inline
  const token = sym === 'b' ? `${D}.b-faktory` : smart.match(new RegExp(`define-constant ${tokVar} '(\\S+)\\)`))[1];
  const asset = sym === 'b' ? 'B' : smart.match(new RegExp(`define-constant ${tokVar}-ASSET "([^"]+)"`))[1];
  const stxRatioArg = /\(define-public \(buy-with-stx[\s\S]*?\(alex-ratio uint\)/.test(smart) ? 'alex' : 'fak';
  return { sym, smartName, scanName, smart, scan, pool, token, asset, stxRatioArg,
    poolSrc: read(`${DIR}/faktory-pool-v3.clar`), SMART: `${D}.${smartName}`, SCAN: `${D}.${scanName}`, POOL: `${D}.${pool}` };
}

async function withRetry(fn) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      const st = e.status ?? e.response?.status; const msg = String(e.message || e);
      if (i >= 6 || !(st === 409 || st === 429 || /429|Too Many|busy/i.test(msg))) throw e;
      await new Promise((ok) => setTimeout(ok, 4000 * (i + 1)));
    }
  }
}

async function run(c) {
  const outDir = `${ROOT}simulations/results`; fs.mkdirSync(outDir, { recursive: true });
  const report = { token: c.sym, pool: c.POOL, smart: c.SMART, scan: c.SCAN, status: 'running', checks: [], url: null };
  const save = () => fs.writeFileSync(`${outDir}/smart-v3-${c.sym}.json`, JSON.stringify(report, null, 2) + '\n');
  const check = (label, actual, expected) => {
    const pass = typeof expected === 'function' ? !!expected(actual) : String(actual) === String(expected);
    report.checks.push({ label, actual: String(actual), expected: typeof expected === 'function' ? 'predicate' : String(expected), pass });
    console.log(`${pass ? 'PASS' : 'FAIL'} [${c.sym}] ${label}: ${String(actual).slice(0, 220)}`); save();
    if (!pass) throw new Error(`${label}: got ${actual}`);
    return actual;
  };
  const nonces = new Map();
  let sid;
  const next = async (who) => { if (!nonces.has(who)) nonces.set(who, Number(await withRetry(() => getNonce(sid, who)))); const n = nonces.get(who); nonces.set(who, n + 1); return n; };
  const receipt = (step) => {
    const r = step.Transaction ?? step.Result?.Transaction;
    if (!r || !('Ok' in r)) return { engine: true, result: `ENGINE ${JSON.stringify(r).slice(0, 400)}` };
    const ok = r.Ok;
    const prints = (ok.events || []).map((e) => (typeof e === 'string' ? JSON.parse(e) : e)).filter((e) => e.contract_event?.topic === 'print')
      .map((e) => ({ contract: e.contract_event.contract_identifier, repr: cvToString(deserializeCV(e.contract_event.raw_value)) }));
    return { result: ok.vm_error ? `VM ${ok.vm_error}` : cvToString(deserializeCV(ok.result)), prints };
  };
  const submit = async (hex) => receipt((await withRetry(() => submitSimulationSteps(sid, { steps: [{ Transaction: hex }] }))).steps[0]);
  const tx = async (label, who, contract, fn, args, expected) => {
    const hex = await buildUnsignedContractCallHex({ sender: who, contract, functionName: fn, functionArgs: args, fee: 0, nonce: await next(who) });
    const r = await submit(hex); if (r.engine) nonces.delete(who);
    if (expected != null) check(label, r.result, expected);
    return r;
  };
  const deploy = async (label, name, src) => {
    const hex = await buildUnsignedContractDeployHex({ sender: D, contractName: name, sourceCode: src, fee: 0, nonce: await next(D) });
    const r = await submit(hex); check(label, r.result, '(ok true)'); return r;
  };
  const evalCv = async (code, ctx = c.POOL) => {
    const res = await withRetry(() => submitSimulationSteps(sid, { steps: [{ Eval: [D, '', ctx, code] }] }));
    const r = res.steps[0].Eval ?? res.steps[0].Result?.Eval;
    if (r && 'Ok' in r) return deserializeCV(r.Ok);
    throw new Error(`eval ${code}: ${JSON.stringify(res.steps[0]).slice(0, 400)}`);
  };
  const ev = async (code, ctx) => cvToString(await evalCv(code, ctx));
  const uint = (s) => BigInt(String(s).match(/u(\d+)/)[1]);
  const bal = async (tok, who) => uint(await ev(`(unwrap-panic (contract-call? '${tok} get-balance '${who}))`));
  const stx = async (who) => uint(await ev(`(stx-get-balance '${who})`));
  const field = (repr, k) => BigInt(repr.match(new RegExp(`\\(${k} u(\\d+)\\)`))[1]);

  try {
    // 1. deploys
    sid = await withRetry(() => SimulationBuilder.new({ stacksNodeAPI: NODE }).withSender(D)
      .addContractDeploy({ contract_name: c.pool, source_code: c.poolSrc, fee: 0 }).run());
    report.url = `https://stxer.xyz/simulations/mainnet/${sid}`; console.log(report.url); save();
    const r0 = (await getSimulationResult(sid)).steps[0].Result.Transaction;
    check(`deploy ${c.pool}`, r0.Ok?.vm_error ?? cvToString(deserializeCV(r0.Ok.result)), '(ok true)');
    const tip = await getSimulationTip(sid);
    check('fork epoch 4.1 (unversioned => Clarity 7)', tip.epoch, (e) => /4[._]?1/.test(e));
    await deploy(`deploy ${c.smartName}`, c.smartName, c.smart);
    await deploy(`deploy ${c.scanName}`, c.scanName, c.scan);

    // 2. deployer gets tokens at the external market price: 150k sats through the smart, fak-ratio 0
    await tx('fund deployer 300k sats', TRADER, SBTC, 'transfer', [Cl.uint(300000), Cl.principal(TRADER), Cl.principal(D), Cl.none()], '(ok true)');
    let got = 0n, flagUsed;
    for (const flag of [true, false]) {
      const r = await tx(`deployer buys 150k sats of ${c.sym} externally (fak-ratio 0, flag ${flag})`, D, c.SMART, 'buy-with-sbtc',
        [Cl.uint(150000), Cl.uint(1), Cl.uint(0), Cl.bool(flag)]);
      console.log(`  -> ${r.result.slice(0, 200)}`);
      if (r.result.startsWith('(ok')) { got = field(r.result, 'total-token-out'); flagUsed = flag; break; }
    }
    check('deployer got tokens from the external route', got, (g) => g > SEED);
    report.externalRoute = { sats: 150000, tokens: String(got), flag: flagUsed };
    // seed: 100k sats, tokens priced like the external market (100/150 of what 150k bought)
    const tokenForSeed = (got * 100n) / 150n;
    const extra = tokenForSeed - SEED;
    const name = `${c.sym.toUpperCase()}-sBTC LP`.slice(0, 32);
    await tx('initialize-pool-direct', D, c.POOL, 'initialize-pool-direct',
      [Cl.contractPrincipal(...c.token.split('.')), Cl.stringAscii(c.asset), Cl.uint(SEED), Cl.uint(extra), Cl.stringAscii(name), Cl.stringAscii(`${c.sym.toUpperCase()}-SBTC-LP`)], '(ok true)');
    const res0 = await ev(`(contract-call? '${c.POOL} get-reserves-quote)`);
    check('reserves after init: sbtc = seed', field(res0, 'sbtc'), SEED);
    check('reserves after init: token = seed + extra - 1', field(res0, 'token'), tokenForSeed - 1n);
    await tx('core-v3 register-pool (admin)', D, CORE, 'register-pool',
      [Cl.contractPrincipal(D, c.pool), Cl.stringAscii(name), Cl.stringAscii(`${c.sym.toUpperCase()}-SBTC-LP`), Cl.principal(SBTC), Cl.principal(c.token),
        Cl.uint(await (async () => uint(await ev('burn-block-height')))()), Cl.uint(3000), Cl.none()], (v) => /^\(ok u\d+\)$/.test(v));
    check('register-pool by non-admin fails', (await tx('x', TRADER, CORE, 'register-pool',
      [Cl.contractPrincipal(D, c.pool), Cl.stringAscii('x'), Cl.stringAscii('x'), Cl.principal(SBTC), Cl.principal(c.token), Cl.uint(1), Cl.uint(1), Cl.none()])).result, (v) => v.startsWith('(err'));

    // 3. scan + smart quotes agree with the pool
    const snap = await ev(`(contract-call? '${c.SCAN} snapshot)`, c.SCAN);
    check('scan snapshot fa = pool sbtc reserve', field(snap, 'fa'), field(res0, 'sbtc'));
    check('scan snapshot fb = pool token reserve', field(snap, 'fb'), field(res0, 'token'));
    const pq = (a, buy) => ev(`(get user-out (contract-call? '${c.POOL} get-exchange-quote u${a} ${buy}))`);
    for (const a of [1000n, 20000n, 99999n]) {
      const p = uint(await pq(a, true));
      const fakFn = /define-read-only \(fak-out/.test(c.scan) ? 'fak-out' : 'fak-sbtc-to-pepe';
      check(`scan ${fakFn}(${a}) = pool buy quote`, uint(await ev(`(${fakFn} u${field(res0, 'sbtc')} u${field(res0, 'token')} u${a})`, c.SCAN)), p);
      check(`smart simulate-sbtc-to-token(${a}) = pool buy quote`, uint(await ev(`(simulate-sbtc-to-token u${a})`, c.SMART)), p);
    }
    const tSell = uint(await pq(20000n, true)) / 3n;
    const sq = uint(await pq(tSell, false));
    check(`smart simulate-token-to-sbtc(${tSell}) = pool sell quote (> 0)`, uint(await ev(`(simulate-token-to-sbtc u${tSell})`, c.SMART)), (v) => v === sq && v > 0n);

    // 4. trades
    const B = 20000n;
    const qBuy = uint(await pq(B, true));
    check('buy-with-sbtc min-out = quote + 1 -> slippage err', (await tx('x', TRADER, c.SMART, 'buy-with-sbtc', [Cl.uint(B), Cl.uint(qBuy + 1n), Cl.uint(100), Cl.bool(false)])).result, '(err u1000)');
    let t0 = await bal(c.token, TRADER);
    const rb = await tx('buy-with-sbtc 20k sats, 100% faktory, min-out = exact quote', TRADER, c.SMART, 'buy-with-sbtc', [Cl.uint(B), Cl.uint(qBuy), Cl.uint(100), Cl.bool(false)], (v) => v.startsWith('(ok'));
    check('  trader token delta = quote', (await bal(c.token, TRADER)) - t0, qBuy);
    check('  core-v3 printed a "buy" for the registered pool', rb.prints.some((p) => p.contract === CORE && /type "buy"/.test(p.repr) && p.repr.includes(c.POOL)), true);
    const res1 = await ev(`(contract-call? '${c.POOL} get-reserves-quote)`);
    check('  pool sbtc reserve grew', field(res1, 'sbtc'), (v) => v > field(res0, 'sbtc'));

    const sellAmt = qBuy / 2n;
    const qSell = uint(await pq(sellAmt, false));
    let s0 = await bal(SBTC, TRADER);
    await tx('sell-for-sbtc half, 100% faktory, min-out = exact quote', TRADER, c.SMART, 'sell-for-sbtc', [Cl.uint(sellAmt), Cl.uint(qSell), Cl.uint(100), Cl.bool(false)], (v) => v.startsWith('(ok'));
    check('  trader sbtc delta = quote', (await bal(SBTC, TRADER)) - s0, qSell);
    check('sell-for-sbtc min-out = quote + 1 -> slippage err', (await tx('x', TRADER, c.SMART, 'sell-for-sbtc',
      [Cl.uint(sellAmt / 4n), Cl.uint(uint(await pq(sellAmt / 4n, false)) + 1n), Cl.uint(100), Cl.bool(false)])).result, '(err u1000)');

    for (const flag of [flagUsed, !flagUsed]) {
      const r = await tx(`buy-with-sbtc 20k split 50/50 (flag ${flag})`, TRADER, c.SMART, 'buy-with-sbtc', [Cl.uint(B), Cl.uint(1), Cl.uint(50), Cl.bool(flag)]);
      if (flag === flagUsed) check(`buy-with-sbtc 20k split 50/50 (flag ${flag})`, r.result, (v) => v.startsWith('(ok'));
      else console.log(`  info other flag: ${r.result.slice(0, 160)}`);
    }
    const sm = await tx('smart-buy-with-sbtc 20k', TRADER, c.SMART, 'smart-buy-with-sbtc', [Cl.uint(B), Cl.uint(1)], (v) => v.startsWith('(ok'));
    report.smartBuy = sm.result;
    const tb = await bal(c.token, TRADER);
    const ss = await tx('smart-sell-for-sbtc 1/4 of holdings', TRADER, c.SMART, 'smart-sell-for-sbtc', [Cl.uint(tb / 4n), Cl.uint(1)], (v) => v.startsWith('(ok'));
    report.smartSell = ss.result;

    // STX legs: trader gets STX on Bitflow XYK first
    await tx('trader swaps 200k sats -> STX on xyk', TRADER, XYK_CORE, 'swap-x-for-y',
      [Cl.contractPrincipal(...XYK_POOL.split('.')), Cl.contractPrincipal(...SBTC.split('.')), Cl.contractPrincipal(...STX_TOKEN.split('.')), Cl.uint(200000), Cl.uint(1)], (v) => v.startsWith('(ok'));
    const stxAmt = (await stx(TRADER)) / 4n;
    const fakAllRatio = c.stxRatioArg === 'alex' ? 0 : 100; // route STX -> sBTC -> faktory pool
    t0 = await bal(c.token, TRADER);
    await tx(`buy-with-stx ${stxAmt} uSTX all via faktory pool`, TRADER, c.SMART, 'buy-with-stx', [Cl.uint(stxAmt), Cl.uint(1), Cl.uint(fakAllRatio), Cl.bool(flagUsed)], (v) => v.startsWith('(ok'));
    check('  trader got tokens', (await bal(c.token, TRADER)) - t0, (v) => v > 0n);
    await tx(`buy-with-stx ${stxAmt} uSTX split 50/50`, TRADER, c.SMART, 'buy-with-stx', [Cl.uint(stxAmt), Cl.uint(1), Cl.uint(50), Cl.bool(flagUsed)], (v) => v.startsWith('(ok'));
    const tk = await bal(c.token, TRADER);
    let x0 = await stx(TRADER);
    await tx('sell-for-stx 1/4 all via faktory pool', TRADER, c.SMART, 'sell-for-stx', [Cl.uint(tk / 4n), Cl.uint(1), Cl.uint(fakAllRatio), Cl.bool(flagUsed)], (v) => v.startsWith('(ok'));
    check('  trader got STX', (await stx(TRADER)) - x0, (v) => v > 0n);
    await tx('sell-for-stx 1/4 split 50/50', TRADER, c.SMART, 'sell-for-stx', [Cl.uint(tk / 4n), Cl.uint(1), Cl.uint(50), Cl.bool(flagUsed)], (v) => v.startsWith('(ok'));
    await tx('smart-buy-with-stx', TRADER, c.SMART, 'smart-buy-with-stx', [Cl.uint(stxAmt / 2n), Cl.uint(1)], (v) => v.startsWith('(ok'));
    await tx('smart-sell-for-stx', TRADER, c.SMART, 'smart-sell-for-stx', [Cl.uint((await bal(c.token, TRADER)) / 4n), Cl.uint(1)], (v) => v.startsWith('(ok'));

    // 5. pool invariants after all trades
    const resN = await ev(`(contract-call? '${c.POOL} get-reserves-quote)`);
    check('pool sBTC balance >= reserve', (await bal(SBTC, c.POOL)) >= field(resN, 'sbtc'), true);
    check('pool token balance >= reserve', (await bal(c.token, c.POOL)) >= field(resN, 'token'), true);
    check('smart router holds no sBTC dust', await bal(SBTC, c.SMART), 0n);
    check('smart router holds no token dust', await bal(c.token, c.SMART), 0n);
    report.status = 'passed'; save();
    console.log(`PASS ${c.sym} ${report.checks.length}/${report.checks.length} ${report.url}`);
  } catch (e) {
    report.status = 'failed'; report.error = String(e.stack || e); save();
    console.error(`FAIL ${c.sym}: ${e.message} ${report.url ?? ''}`); process.exitCode = 1;
  }
}

const list = process.argv.slice(2).length ? process.argv.slice(2) : TOKENS;
for (const s of list) await run(cfg(s));
