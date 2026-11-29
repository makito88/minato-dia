// 保存と引き継ぎ（js/save.js）の確かめ：node tests/save.test.cjs（2026-11-29）
//  js/save.js は画面のファイルなので、node の中に小さなブラウザの代わり（document・localStorage・location）を作り、本物の js/save.js をそのまま読みこむ。
//  守ること：
//  1) まとめる（collect）：dia- で始まる保存だけ。一時保存（dia-saves）・この端末だけの記録（dia-backup）・dia-ride-dbg は入れない。中身は1字も変えない
//  2) 引き継ぎコード：MD1.（gzip を base64url）と MD0.（縮めない）。作って読むと同じものに戻る。前に作ったコードも読める（形を変えていない）
//  3) 読めないコードは、わけを言って止まる
//  4) 置きかえ（読み込む → この内容で置きかえる）：古い dia- を消して新しい dia- を書く。dia- 以外・一時保存・dia-backup は残す。書いたらすぐ読み直す
//  5) 中身の短い説明（summary）
//  画面の見た目・コピー・ファイルの保存・共有・リンクで開く・書き出しの声かけは、ここでは確かめていない（ブラウザの画面が要る）。
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), zlib = require('node:zlib');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'js', 'save.js'), 'utf8');
const same = (a, b, m) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), m);

function fakeStorage(init) {
  const m = new Map(Object.entries(init || {}));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); },
    key: i => [...m.keys()][i] ?? null, get length() { return m.size; }, _m: m };
}
function fakeEl(tag) {
  return { tag, id: '', className: '', textContent: '', innerHTML: '', value: '', hidden: false, attrs: {}, children: [], onclick: null, onchange: null, type: '',
    setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.children.push(c); return c; }, remove() { }, after() { },
    addEventListener() { }, focus() { }, select() { }, scrollIntoView() { }, querySelectorAll: () => [] };
}
function makeWorld(o) {
  o = o || {};
  const byId = {}, log = [];
  const ctx = {
    console: { warn() { }, log() { } }, Intl, JSON, Math, Date, Promise, Object, Array, Number, String, Map, Set, Error, Uint8Array,
    TextEncoder, TextDecoder, atob, btoa, Blob, Response,
    setTimeout: () => 0, clearTimeout() { },
    localStorage: fakeStorage(o.storage), navigator: {},
    location: { hash: '', origin: 'https://example.invalid', pathname: '/minato-dia/', search: '', reload: () => log.push('reload') },
    history: { replaceState: (a, b, u) => log.push('replaceState:' + u) },
    document: { body: fakeEl('body'), head: fakeEl('head'), createElement: fakeEl, addEventListener() { }, querySelector: () => null,
      getElementById: id => byId[id] || (byId[id] = fakeEl('#' + id)) },
  };
  if (!o.noCompress) { ctx.CompressionStream = CompressionStream; ctx.DecompressionStream = DecompressionStream; }
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx, { filename: 'js/save.js' });
  return { ctx, S: ctx.minatoSave, $: id => ctx.document.getElementById(id), log, ls: ctx.localStorage };
}
const b64u = buf => Buffer.from(buf).toString('base64url');

(async () => {
  /* ---- 1) まとめる ---- */
  const store = {
    'dia-ensen': JSON.stringify({ day: 12 }), 'dia-kiosk': JSON.stringify({ st: 'M', hist: [{}, {}, {}], cash: 1234567 }),
    'dia-research': JSON.stringify({ studies: [{}, {}] }), 'dia-orders': '{"v":1,"days":[]}', 'dia-patterns': '[1,2,3]',
    'dia-saves': '[{"name":"保存1"}]', 'dia-backup': '{"v":1,"at":1}', 'dia-ride-dbg': 'x', 'other-app': 'keep', 'xdia-ensen': 'keep',
  };
  {
    const { S } = makeWorld({ storage: store });
    const keys = S.collect();
    same(Object.keys(keys).sort(), ['dia-ensen', 'dia-kiosk', 'dia-orders', 'dia-patterns', 'dia-research']);
    for (const k in keys) assert.equal(keys[k], store[k], k + ' の中身はそのまま');
  }

  /* ---- 2) 作って読む・前の形も読める ---- */
  {
    const { S } = makeWorld({ storage: store });
    const obj = { v: 1, at: 1764380000000, keys: S.collect() };
    const code = await S.encode(obj);
    assert.match(code, /^MD1\.[A-Za-z0-9_-]+$/, 'MD1. のあとは URL に入れられる文字だけ');
    same(await S.decode(code), obj, '作ったコードを読むと同じ');
    // 中身は、ふつうの gzip（ほかのツールでも開ける形のまま）
    same(JSON.parse(zlib.gunzipSync(Buffer.from(code.slice(4), 'base64url')).toString('utf8')), obj);
    // 貼りつけたときの改行・空白・まわりの文字（リンクの #load= など）があっても読める
    const messy = 'https://example.invalid/minato-dia/#load=' + code.slice(0, 30) + '\n  ' + code.slice(30, 70) + ' \r\n' + code.slice(70);
    same(await S.decode(messy), obj);
    // node の gzip で作ったコード（前にほかの端末で作ったつもり）も読める
    const other = 'MD1.' + b64u(zlib.gzipSync(Buffer.from(JSON.stringify(obj), 'utf8')));
    same(await S.decode(other), obj);
    // 大きな保存（30万字・日本語まじり）でも、こわれずに戻る（base64url を区切って作るところ）
    const big = { v: 1, at: 1, keys: { 'dia-big': 'あいう'.repeat(50000) + 'x'.repeat(150000), 'dia-small': '1' } };
    same(await S.decode(await S.encode(big)), big);
  }
  {
    // 縮める道具がないブラウザ：MD0.（JSON の文字をそのまま base64url）
    const { S } = makeWorld({ storage: store, noCompress: true });
    const obj = { v: 1, at: 5, keys: { 'dia-ensen': '{"day":3}', 'dia-note': '日本語の保存' } };
    const code = await S.encode(obj);
    assert.equal(code, 'MD0.' + b64u(Buffer.from(JSON.stringify(obj), 'utf8')), 'MD0 の形は前と同じ');
    same(await S.decode(code), obj);
    // 縮める道具がないブラウザでは、MD1. は読めないと言う（こわれた中身を書きこまない）
    const W2 = makeWorld({});
    const md1 = await W2.S.encode(obj);
    await assert.rejects(() => S.decode(md1), /縮めたコードを読めません/);
  }

  /* ---- 3) 読めないコード ---- */
  {
    const { S } = makeWorld({});
    await assert.rejects(() => S.decode(''), /引き継ぎコードの形ではありません/);
    await assert.rejects(() => S.decode('こんにちは'), /引き継ぎコードの形ではありません/);
    await assert.rejects(() => S.decode('MD0.' + b64u(Buffer.from(JSON.stringify({ v: 2, keys: {} })))), /中身が読めませんでした/, '版がちがう');
    await assert.rejects(() => S.decode('MD0.' + b64u(Buffer.from(JSON.stringify({ v: 1 })))), /中身が読めませんでした/, 'keys がない');
    await assert.rejects(() => S.decode('MD0.' + b64u(Buffer.from('{こわれた'))));
  }

  /* ---- 4) 置きかえ（読み込む → この内容で置きかえる。ボタンの処理を直接呼ぶ） ---- */
  {
    const W = makeWorld({ storage: store });
    const incoming = { v: 1, at: 1764380000000, keys: {
      'dia-ensen': JSON.stringify({ day: 40 }), 'dia-new': 'new',
      'dia-saves': '"上書きしてはいけない"', 'dia-backup': '"上書きしてはいけない"', 'not-dia': '"書いてはいけない"' } };
    W.$('svIn').value = 'MD0.' + b64u(Buffer.from(JSON.stringify(incoming), 'utf8'));
    W.$('svCheck').onclick();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(W.$('svConfirm').hidden, false, '中身を確かめると、置きかえの確認が出る');
    assert.ok(W.$('svWhat').textContent.includes('運行日40'), W.$('svWhat').textContent);
    // 確認の前は何も変わっていない
    assert.equal(W.ls.getItem('dia-ensen'), store['dia-ensen']);
    W.$('svApply').onclick();
    const m = W.ls._m;
    same([...m.keys()].filter(k => k.startsWith('dia-')).sort(), ['dia-backup', 'dia-ensen', 'dia-new', 'dia-ride-dbg', 'dia-saves'], '古い dia- は消え、新しい dia- が入る');
    assert.equal(m.get('dia-ensen'), JSON.stringify({ day: 40 }));
    assert.equal(m.get('dia-saves'), store['dia-saves'], '一時保存は、この端末のまま');
    assert.equal(m.get('dia-backup'), store['dia-backup'], 'dia-backup は、この端末のまま');
    assert.equal(m.get('dia-ride-dbg'), store['dia-ride-dbg']);
    assert.equal(m.get('other-app'), 'keep', 'dia- 以外はさわらない');
    assert.equal(m.get('xdia-ensen'), 'keep');
    assert.equal(m.has('not-dia'), false, 'コードの中の dia- 以外は書かない');
    assert.equal(W.ctx.__diaRestoring, true, '読み直すまで、ほかの保存が上書きしないしるし');
    same(W.log, ['replaceState:/minato-dia/', 'reload'], 'リンクの #load= を消してから、すぐ読み直す');
  }
  {
    // 読めないコードでは、確認を出さず、何も書きかえない
    const W = makeWorld({ storage: store });
    W.$('svIn').value = 'MD0.abc';
    W.$('svCheck').onclick();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(W.$('svConfirm').hidden, true);
    assert.ok(W.$('svMsg2').textContent.startsWith('読めませんでした'));
    for (const k in store) assert.equal(W.ls.getItem(k), store[k]);
  }

  /* ---- 5) 中身の短い説明 ---- */
  {
    const { S } = makeWorld({});
    assert.equal(S.summary({}), 'ゲームの設定だけ');
    assert.equal(S.summary({ 'dia-ensen': store['dia-ensen'], 'dia-kiosk': store['dia-kiosk'], 'dia-research': store['dia-research'] }),
      '運行日12・売店：M駅（3日営業・積み立て123万円）・調査2件', '駅の名前の表が読めないときは駅の記号');
    assert.equal(S.summary({ 'dia-ensen': '{こわれた' }), 'ゲームの設定だけ', 'こわれた保存でも止まらない');
  }

  console.log('save.test ok');
})().catch(e => { console.error(e); process.exit(1); });
