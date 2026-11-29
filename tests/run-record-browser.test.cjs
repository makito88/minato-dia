// 運行の記録のつなぎ（js/run-record.js）の確かめ：node tests/run-record-browser.test.cjs（2026-11-29）
//  計算そのもの（js/run-record-core.js）は tests/run-record.test.cjs が見ている。ここでは、ブラウザ側のつなぎの決まりを見る。
//  node の中に小さなブラウザの代わり（fetch・localStorage・performance）を作り、本物の js/run-record.js をそのまま読みこむ。
//  計算は、呼ばれた回数と受け取った材料を記録するだけの代わり（RunRecordCore）を使う。
//  守ること（軽さの決まり・docs/run-record-plan.md 手順1〜4）：
//  1) データ（ctc-extra・ctc-haisen）を読みおわるまで、opts なしの get() は null（地図は前の描き方で待つ）。opts ありならすぐ作る
//  2) 運行日・ダイヤ・条件（キー）が同じあいだは、作り直さずに同じ記録を返す。キーごとに3つまで覚える
//  3) ダイヤが作り直されたら、覚えていた記録はすてる
//  4) 指令の方針（dia-ctc-policy）は1秒に1回だけ読む。opts の policy・forceBig・X・hs が優先
//  5) where・liveAt・boardAt は記録を読むだけ（記録がないときは null・[]）
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'js', 'run-record.js'), 'utf8');

function makeWorld() {
  const W = { builds: [], fetches: [], now: 1_000_000, store: new Map() };
  const RC = {
    keyOf: inp => [inp.day, inp.policy, inp.forceBig ? 1 : 0, inp.X ? 'X' : '-', inp.hs ? 'H' : '-', JSON.stringify(inp.cond)].join('|'),
    build: inp => { const r = { v: 1, key: RC.keyOf(inp), inp }; W.builds.push(r); return r; },
    where: (r, row, T) => ({ r, row, T }), liveAt: (r, T) => [r, T], boardAt: (r, st) => [r, st],
  };
  const ctx = {
    console, JSON, Math, Object, Array, Promise,
    Date: { now: () => W.now },
    performance: { now: () => 0 },
    localStorage: { getItem: k => { W.reads = (W.reads || 0) + 1; return W.store.has(k) ? W.store.get(k) : null; } },
    fetch: url => new Promise((res, rej) => { W.fetches.push({ url, res: j => res({ json: () => j }), rej }); }),
    RunRecordCore: RC,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx, { filename: 'js/run-record.js' });
  W.R = ctx.RunRecord;
  W.D = { trips: [{}], sets: [{}] };
  W.day = 3; W.cond = { day: 'wd', wx: 'sun' };
  W.env = { D: () => W.D, ST: { C: {} }, TYPES: {}, DEPOTNAME: {}, onSiding: () => false, nomDwell: () => 0, evDwell: () => 0,
    dw: () => 0, sp: () => 1, day: () => W.day, incidentK: () => 1, events: () => [], cond: () => W.cond, fmt: x => x };
  W.loadAll = async () => { for (const f of W.fetches.splice(0)) f.res({ file: f.url }); await new Promise(r => setTimeout(r, 0)); };
  return W;
}

(async () => {
  /* ---- 1) 読みおわるまで ---- */
  {
    const W = makeWorld();
    assert.equal(W.R.get(), null, 'init の前は null');
    W.R.init(W.env);
    assert.deepEqual(W.fetches.map(f => f.url), ['data/ctc-extra.json', 'data/ctc-haisen.json?v=20261121c'], '指令パネルと同じファイルを読む');
    assert.equal(W.R.get(), null, '読みおわるまで、opts なしは null');
    assert.equal(W.R.liveAt(600).length, 0);
    assert.equal(W.R.where({}, 600), null);
    assert.equal(W.builds.length, 0, 'まだ作らない');
    const a = W.R.get({ policy: 'safe' });
    assert.ok(a && a.inp.policy === 'safe', 'opts ありは読みおわる前でも作る（指令パネルは自分のデータを渡す）');
    assert.equal(a.inp.X, null, '読む前のデータはまだない');
    await W.loadAll();
    const b = W.R.get();
    assert.ok(b, '読みおわったら作る');
    assert.equal(b.inp.X.file, 'data/ctc-extra.json');
    assert.equal(b.inp.hs.file, 'data/ctc-haisen.json?v=20261121c');
  }
  {
    // 読めなかったファイルがあっても、待ちつづけない（データなしで作る）
    const W = makeWorld();
    W.R.init(W.env);
    W.fetches[0].rej(new Error('404')); W.fetches[1].res({ ok: 1 }); W.fetches.length = 0;
    await new Promise(r => setTimeout(r, 0));
    const r = W.R.get();
    assert.ok(r && r.inp.X === null && r.inp.hs.ok === 1);
  }

  /* ---- 2) 同じキーなら使い回す・3つまで ---- */
  {
    const W = makeWorld();
    W.R.init(W.env); await W.loadAll();
    const r1 = W.R.get();
    for (let i = 0; i < 50; i++) assert.equal(W.R.get(), r1, '同じ条件なら同じ記録');
    assert.equal(W.builds.length, 1, '作ったのは1回だけ');
    assert.equal(W.R.stats.builds, 1);
    W.day = 4; const r2 = W.R.get();
    assert.notEqual(r2, r1); assert.equal(W.builds.length, 2, '運行日が変わったら作り直す');
    W.cond = { day: 'wd', wx: 'rain' }; const r3 = W.R.get(); assert.equal(W.builds.length, 3, '条件が変わったら作り直す');
    W.day = 3; W.cond = { day: 'wd', wx: 'sun' };
    assert.equal(W.R.get(), r1, '前の条件にもどしたら、覚えていた記録を使う');
    assert.equal(W.builds.length, 3);
    W.day = 9; W.R.get(); assert.equal(W.builds.length, 4, '4つ目');
    W.day = 4; W.cond = { day: 'wd', wx: 'rain' }; assert.equal(W.R.get(), r3, '新しいほうから3つは覚えている');
    W.day = 4; W.cond = { day: 'wd', wx: 'sun' }; const r2b = W.R.get();
    assert.equal(r2b, r2, 'r2 も3つの中');
    W.day = 3; W.cond = { day: 'wd', wx: 'sun' }; const n = W.builds.length; W.R.get();
    assert.equal(W.builds.length, n + 1, 'いちばん古いもの（r1）は4つ目が入ったときにすてている');
  }

  /* ---- 3) ダイヤが作り直されたら、すてる ---- */
  {
    const W = makeWorld();
    W.R.init(W.env); await W.loadAll();
    const r1 = W.R.get();
    W.D = { trips: [{}], sets: [{}] };   // rebuild() で新しい D になった
    const r2 = W.R.get();
    assert.notEqual(r2, r1); assert.equal(W.builds.length, 2, 'キーが同じでも、ダイヤが新しければ作り直す');
    W.D = { trips: [{}] };   // sets がない（組んでいる途中）
    assert.equal(W.R.get(), null, 'ダイヤがそろっていなければ null');
  }

  /* ---- 4) 方針は1秒に1回だけ読む・opts が優先 ---- */
  {
    const W = makeWorld();
    W.R.init(W.env); await W.loadAll();
    W.store.set('dia-ctc-policy', 'safe');
    assert.equal(W.R.get().inp.policy, 'safe', '指令パネルで選んだ方針');
    W.reads = 0;
    for (let i = 0; i < 100; i++) { W.now += 5; W.R.get(); }   // 0.5秒のあいだに100回（地図は毎コマ呼ぶ）
    assert.equal(W.reads, 0, '1秒たつまでは読みに行かない');
    W.now += 400;
    W.store.set('dia-ctc-policy', 'fast');
    assert.equal(W.R.get().inp.policy, 'safe', '1秒たつまでは前の方針のまま');
    W.now += 101;
    assert.equal(W.R.get().inp.policy, 'fast', '1秒たったら読み直す');
    assert.equal(W.reads, 1);
    W.store.delete('dia-ctc-policy'); W.now += 1001;
    assert.equal(W.R.get().inp.policy, 'balance', '選んでいないときは balance');
    assert.equal(W.R.get({ policy: 'safe' }).inp.policy, 'safe', 'opts の policy が優先');
    assert.equal(W.R.get().inp.forceBig, false, '大きな事故の訓練は、opts なしでは起こさない');
    assert.equal(W.R.get({ forceBig: true }).inp.forceBig, true);
    W.R.set({ forceBig: true });
    assert.equal(W.R.get().inp.forceBig, true, 'set で決めた値');
    W.R.set({ forceBig: false });
    const light = W.R.get({ hs: null });
    assert.equal(light.inp.hs, null, '留守の日の軽い版（番線の割りふりなし）');
    assert.notEqual(light, W.R.get(), '軽い版と、ふつうの版は別の記録');
  }

  /* ---- 5) 読むだけの道具 ---- */
  {
    const W = makeWorld();
    W.R.init(W.env); await W.loadAll();
    const r = W.R.get();
    const w = W.R.where({ id: 7 }, 615);
    assert.ok(w.r === r && w.row.id === 7 && w.T === 615);
    const l = W.R.liveAt(615); assert.ok(l[0] === r && l[1] === 615);
    const b = W.R.boardAt('C'); assert.ok(b[0] === r && b[1] === 'C');
    assert.equal(W.builds.length, 1, '読むだけでは作り直さない');
  }

  /* ---- 6) 本物の計算（js/run-record-core.js）に、つなぎが使う入口があるか ---- */
  {
    const real = require('../js/run-record-core.js');
    for (const f of ['keyOf', 'build', 'where', 'liveAt', 'boardAt']) assert.equal(typeof real[f], 'function', 'RunRecordCore.' + f);
  }

  console.log('run-record-browser.test ok');
})().catch(e => { console.error(e); process.exit(1); });
