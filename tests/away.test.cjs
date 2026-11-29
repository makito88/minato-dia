// 留守のあいだ（js/away.js）の確かめ：node tests/away.test.cjs（2026-11-29）
//  js/away.js は画面のファイルなので、node の中に小さなブラウザの代わり（document・localStorage・タイマー）を作り、
//  本物の js/away.js をそのまま読みこむ。ゲーム本体（沿線暦・売店・ダイヤ）は、呼ばれた順と中身を記録するだけの代わりを使う。
//  つまり、ここで守るのは「留守の日を、何日分・どの条件で・どの順に進めるか」の決まり。売店や工場の計算の中身は、それぞれのテストが見る。
//  1) 運行日の区切りは日本時間の朝4:30
//  2) 留守の日の条件：曜日・季節は暦、祝日は dia-holidays、天気は dia-wxlog／なければ日ごとに決まった乱数（冬だけ大雪あり）
//  3) まとめて進める：最初の日は最後に見ていたときの条件、そのあとは暦の条件。1日ごとに「出す → 締める → 出す」。最大14日
//  4) 二重に進めない（進めている途中にもう一度呼ばれても何もしない）・途中で失敗したらそこで止める・試運転なら先にいまの沿線へ
//  5) 引き継ぎを書きこんで読み直す途中（__diaRestoring）は、見ていた時刻を上書きしない
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'js', 'away.js'), 'utf8');
const DAY = 864e5;
/* vm の中で作られた値は別の世界の Object なので、JSON で普通の値にしてから比べる */
const same = (a, b, m) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), m);

/* ---- ブラウザの代わり ---- */
function fakeStorage(init) {
  const m = new Map(Object.entries(init || {}));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); },
    key: i => [...m.keys()][i] ?? null, get length() { return m.size; }, _m: m };
}
function fakeEl(tag) {
  return { tag, className: '', textContent: '', innerHTML: '', attrs: {}, children: [], removed: false, onclick: null,
    setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.children.push(c); return c; }, remove() { this.removed = true; },
    addEventListener() { }, focus() { }, after() { } };
}
function fakeDocument() {
  const byId = {};
  return { body: fakeEl('body'), head: fakeEl('head'), createElement: fakeEl, addEventListener() { }, hidden: false,
    getElementById: id => byId[id] || (byId[id] = fakeEl('#' + id)), querySelector: () => null };
}
/* タイマー：1日ごとの小さな待ち（30ミリ秒）だけ、すぐ動かす。起動の待ち・20秒ごとの見張り・天気を待つ上限（4秒）は動かさない
   （起動のときに勝手に進めないようにして、テストから catchUp を呼ぶ） */
const timers = { setTimeout: (f, ms) => { if ((ms || 0) <= 50) setTimeout(f, 0); return 0; }, setInterval: () => 0, clearTimeout() { }, clearInterval() { } };

/* ゲーム本体の代わり：呼ばれた順と中身を記録する */
function makeWorld(o) {
  o = o || {};
  const log = [];
  const W = {
    log, ENS: { day: o.day || 5 }, COND: { day: 'wd', wx: 'sun', season: 'aut', evs: [] }, MODE: o.mode || 'live', T: 0,
    SEAS: { hold: false, dateI: null }, dateIs: [], conds: [],
  };
  const ks = { hist: [], news: [], unread: 0 };
  W.ks = ks;
  W.ctx = {
    console: { warn() { }, log() { } }, Intl, JSON, Math, Date, Promise, Object, Array, Number, String, Map, Set,
    ...timers, localStorage: fakeStorage(o.storage), document: fakeDocument(), addEventListener() { },
    get ENS() { return W.ENS; }, get COND() { return W.COND; }, get MODE() { return W.MODE; }, get SEAS() { return W.SEAS; },
    get T() { return W.T; }, set T(v) { W.T = v; },
    recCond: () => ({ day: W.COND.day, wx: W.COND.wx, season: W.COND.season }),
    setMode: (m, d) => { log.push('setMode:' + m + ':' + d); W.MODE = m; },
    fetchCal: () => { log.push('fetchCal'); return Promise.resolve(); },
    setCond: c => { log.push('setCond'); W.COND = { ...c }; W.conds.push({ day: c.day, wx: c.wx, season: c.season }); },
    rebuild: () => { log.push('rebuild'); }, saveCond: () => { log.push('saveCond'); }, renderCondUI: () => { },
    liveT: () => 777, liveCond: () => Promise.resolve(),
    ENSEN_UI: {
      ready: true, seasLetters: () => log.push('seasLetters'),
      dayEnd: () => {
        log.push('dayEnd');
        W.dateIs.push(W.SEAS.dateI);
        if (o.failOn && o.failOn === log.filter(x => x === 'dayEnd').length) throw new Error('わざと失敗');
        ks.hist.push({ day: W.ENS.day, cond: { day: W.COND.day, wx: W.COND.wx }, sales: 1000, profit: 100, cust: 10 });
        W.ENS.day++;
      },
    },
    minatoKiosk: { ready: true, get state() { return ks; }, sync: () => log.push('kiosk.sync'), persist: () => log.push('kiosk.persist') },
    minatoResearch: { ready: true, state: { studies: [] }, sync: () => log.push('research.sync') },
    D: { trips: [] },
  };
  W.ctx.window = W.ctx;
  vm.createContext(W.ctx);
  vm.runInContext(SRC, W.ctx, { filename: 'js/away.js' });
  W.A = W.ctx.minatoAway;
  W.saved = () => JSON.parse(W.ctx.localStorage.getItem('dia-away') || 'null');
  return W;
}

/* 日本時間 y-m-d h:mi の時刻（ms） */
const jst = (y, m, d, h, mi) => Date.UTC(y, m - 1, d, h - 9, mi || 0);

(async () => {
  /* ---- 1) 運行日の区切り：日本時間の朝4:30 ---- */
  {
    const { A } = makeWorld();
    const i = A.opIndex(jst(2026, 11, 29, 4, 30));
    assert.equal(A.opIndex(jst(2026, 11, 29, 4, 29)), i - 1, '4:29 はまだ前の運行日');
    assert.equal(A.opIndex(jst(2026, 11, 29, 12, 0)), i, '昼は同じ運行日');
    assert.equal(A.opIndex(jst(2026, 11, 30, 2, 0)), i, '次の日の深夜2時（26時）も同じ運行日');
    assert.equal(A.opIndex(jst(2026, 11, 30, 4, 30)), i + 1, '次の日の4:30から次の運行日');
  }

  /* ---- 2) 留守の日の条件 ---- */
  {
    const { A } = makeWorld();
    const idx = ms => A.opIndex(ms);
    const sun = idx(jst(2026, 11, 29, 12)), sat = idx(jst(2026, 11, 28, 12)), mon = idx(jst(2026, 11, 30, 12));
    assert.equal(A.condFor(sun).day, 'hol', '日曜は hol');
    assert.equal(A.condFor(sat).day, 'sat', '土曜は sat');
    assert.equal(A.condFor(mon).day, 'wd', '月曜は wd');
    const season = (m, d) => A.condFor(idx(jst(2026, m, d, 12))).season;
    same([season(2, 28), season(3, 1), season(5, 31), season(6, 1), season(8, 31), season(9, 1), season(11, 30), season(12, 1)],
      ['win', 'spr', 'spr', 'sum', 'sum', 'aut', 'aut', 'win'], '季節は月で決まる（3〜5春・6〜8夏・9〜11秋・12〜2冬）');
    // 同じ日は何度聞いても同じ（決まった乱数）
    for (let i = mon; i < mon + 40; i++) same(A.condFor(i), A.condFor(i));
    // 天気は4種類のどれか。大雪は冬だけ
    const wxs = new Set();
    let snowOutside = 0;
    for (let i = mon; i < mon + 730; i++) { const c = A.condFor(i); wxs.add(c.wx); if (c.wx === 'snow' && c.season !== 'win') snowOutside++; }
    assert.ok([...wxs].every(w => ['sun', 'cld', 'rain', 'snow'].includes(w)));
    assert.equal(snowOutside, 0, '冬でない日に大雪は出ない');
    assert.ok(wxs.has('snow'), '2年分のどこかの冬には大雪がある');
  }
  {
    // 祝日（dia-holidays）と覚えておいた天気（dia-wxlog）が優先される
    const W = makeWorld({ storage: { 'dia-holidays': JSON.stringify({ '2026-11-30': '仮の祝日' }), 'dia-wxlog': JSON.stringify({ '2026-11-30': { wx: 'snow' } }) } });
    const mon = W.A.opIndex(jst(2026, 11, 30, 12));
    same(W.A.condFor(mon), { day: 'hol', season: 'aut', wx: 'snow' });
    assert.equal(W.A.condFor(mon + 1).day, 'wd', '祝日でない次の日は平日');
  }

  /* ---- 3) まとめて進める ---- */
  {
    // 保存がないとき：進めずに「いま見ている」を書くだけ
    const W = makeWorld({ day: 7 });
    await W.A.catchUp('open');
    assert.equal(W.log.filter(x => x === 'dayEnd').length, 0);
    const s = W.saved();
    assert.ok(s && Math.abs(s.at - Date.now()) < 5000 && s.day === 7 && s.cond.season === 'aut', '見ていた時刻と運行日と条件を書く');
  }
  {
    // 同じ運行日のうちに開き直したとき：進めない
    const W = makeWorld({ storage: { 'dia-away': JSON.stringify({ at: Date.now(), day: 5, cond: { day: 'wd', wx: 'sun', season: 'aut' } }) } });
    await W.A.catchUp('open');
    assert.equal(W.log.filter(x => x === 'dayEnd').length, 0);
  }
  {
    // 3運行日の留守
    const saved = { day: 'sat', wx: 'rain', season: 'aut' };
    const W = makeWorld({ day: 5, storage: { 'dia-away': JSON.stringify({ at: Date.now() - 3 * DAY, day: 5, cond: saved }) } });
    W.COND = { day: 'wd', wx: 'cld', season: 'aut', evs: [] };
    const now = W.A.opIndex(Date.now()), from = W.A.opIndex(Date.now() - 3 * DAY);
    assert.equal(now - from, 3);
    await W.A.catchUp('open');
    const ends = W.log.filter(x => x === 'dayEnd').length;
    assert.equal(ends, 3, '3日分を締める');
    assert.equal(W.ENS.day, 8, '沿線暦が3日進む');
    // 1日ごと：条件 → ダイヤ → 売店・調査を出す → 締める → もう一度出す
    const perDay = ['setCond', 'rebuild', 'kiosk.sync', 'research.sync', 'dayEnd', 'kiosk.sync', 'research.sync'];
    const body = W.log.slice(W.log.indexOf('fetchCal') + 1, W.log.indexOf('fetchCal') + 1 + perDay.length * 3);
    same(body, [...perDay, ...perDay, ...perDay], '1日ごとの順番');
    // 最初の日は最後に見ていたときの条件、2日目からは暦の条件
    same({ day: W.conds[0].day, wx: W.conds[0].wx, season: W.conds[0].season }, saved);
    same(W.conds[1], W.A.condFor(now - 2));
    same(W.conds[2], W.A.condFor(now - 1));
    // 季節のできごとは、その日の暦の日付で（進め終わったらもとに戻す）
    same(W.dateIs, [from, now - 2, now - 1]);
    assert.equal(W.SEAS.dateI, null);
    // きょうの条件に戻す：曜日と季節は暦、天気は進める前のもの
    const last = W.conds.at(-1), today = W.A.condFor(now);
    same(last, { day: today.day, wx: 'cld', season: today.season });
    assert.ok(W.log.includes('saveCond'));
    assert.equal(W.T, 777, '時刻をいまに合わせる');
    // 終わったら見ていた時刻を今に、売店にまとめのお知らせ、画面にまとめ
    assert.equal(W.A.busy(), false);
    assert.ok(Math.abs(W.saved().at - Date.now()) < 5000);
    const news = W.ks.news.at(-1);
    assert.equal(news.kind, 'away');
    assert.ok(news.title.includes('3日分') && news.text.includes('お客さん30人') && news.text.includes('売上3,000円') && news.text.includes('損益300円'), news.text);
    assert.equal(W.ks.unread, 1);
    assert.ok(W.log.includes('kiosk.persist'));
    const dlg = W.ctx.document.body.children.find(c => c.className === 'away');
    assert.ok(dlg && dlg.innerHTML.includes('3運行日 進みました'));
  }
  {
    // 長い留守（20運行日）：最後に見ていた日と、そのあとの13日だけ（14日）。飛ばした日数を出す
    const W = makeWorld({ day: 1, storage: { 'dia-away': JSON.stringify({ at: Date.now() - 20 * DAY, day: 1, cond: { day: 'wd', wx: 'sun', season: 'aut' } }) } });
    const now = W.A.opIndex(Date.now()), from = W.A.opIndex(Date.now() - 20 * DAY);
    await W.A.catchUp('open');
    assert.equal(W.log.filter(x => x === 'dayEnd').length, 14);
    assert.equal(W.ENS.day, 15);
    const want = [from]; for (let k = 1; k < 14; k++) want.push(now - (14 - k));
    same(W.dateIs, want, '最後に見ていた日 → いまの13日前〜前の日');
    const dlg = W.ctx.document.body.children.find(c => c.className === 'away');
    assert.ok(dlg.innerHTML.includes('14運行日') && dlg.innerHTML.includes('6日分は飛ばしています'), '飛ばした6日を知らせる');
  }

  /* ---- 4) 二重に進めない・失敗したら止める・試運転なら先に戻す ---- */
  {
    const W = makeWorld({ storage: { 'dia-away': JSON.stringify({ at: Date.now() - 2 * DAY, day: 5, cond: null }) } });
    const p1 = W.A.catchUp('open'), p2 = W.A.catchUp('resume');   // 進めている途中に、もう一度呼ばれる
    assert.equal(W.A.busy(), true);
    await Promise.all([p1, p2]);
    assert.equal(W.log.filter(x => x === 'dayEnd').length, 2, '2回呼んでも2日分だけ');
    assert.equal(W.ENS.day, 7);
  }
  {
    const W = makeWorld({ failOn: 2, storage: { 'dia-away': JSON.stringify({ at: Date.now() - 4 * DAY, day: 5, cond: null }) } });
    await W.A.catchUp('open');
    assert.equal(W.log.filter(x => x === 'dayEnd').length, 2, '2日目で失敗したら、3日目からは進めない');
    assert.equal(W.ENS.day, 6, '進んだのは1日だけ');
    assert.equal(W.A.busy(), false, '失敗しても「進めている途中」のまま残らない');
    assert.ok(W.ks.news.at(-1).title.includes('1日分'));
  }
  {
    const W = makeWorld({ mode: 'test', storage: { 'dia-away': JSON.stringify({ at: Date.now() - 1 * DAY, day: 5, cond: null }) } });
    await W.A.catchUp('open');
    assert.equal(W.log[0], 'setMode:live:day', '試運転のままなら、締める前にいまの沿線へ戻す');
  }

  /* ---- 5) 引き継ぎの読み直しの途中は、見ていた時刻を書かない ---- */
  {
    const W = makeWorld();
    W.ctx.__diaRestoring = true;
    await W.A.catchUp('open');
    assert.equal(W.saved(), null, '読み直しの途中は dia-away を書かない');
  }

  console.log('away.test ok');
})().catch(e => { console.error(e); process.exit(1); });
