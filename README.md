# みなと川ダイアリー

運行パターン（種別・区間・時間帯・間隔・両数）を決めると、待避や単線の交換を考えたダイヤが自動で組まれ、
地図とダイヤグラムの上を列車が走る鉄道ダイヤ設定ゲームです。

## 遊び方
開くと、まずトップページが出ます。**世界・澪洲国（日本にあたる架空の島国。名前は仮）・沿線・店舗・従業員・工場**の6つのレイヤーから、路線図とダイヤ、沿線だより、駅ナカ リサーチ、売店（商品・客層・収支）、店員とシフト、街のカルテ（別のタブ）へ進めます。世界と日本はまだ読み物だけで、準備中のものはそう書いてあります。上の帯の「トップ」でいつでも戻れ、「次から、開いたときにこのページを出さない」で出さないようにもできます（`js/top.js`）。

`index.html` をブラウザで開くだけで動きます（インストール不要・1ファイル完結）。

## はじめて読む人・続きを作る人へ
- **はじめに**：[docs/START.md](docs/START.md)（毎回これだけ読む・守ること）／**めざす方向**：[docs/VISION.md](docs/VISION.md)（島と橋・数字の出どころ・橋の約束）
- **いまの計画**：[docs/PLAN.md](docs/PLAN.md)（柱は3本・進めるのは1本ずつ）
- **いまの現在地**：[docs/HANDOFF.md](docs/HANDOFF.md)（宿題・つながりの表・予定の回の記録）。古い日ごとの記録は [docs/archive/HANDOFF-2026-10-11.md](docs/archive/HANDOFF-2026-10-11.md)（〜11/8）と [docs/archive/HANDOFF-2026-11-09-15.md](docs/archive/HANDOFF-2026-11-09-15.md)（11/9〜11/15）
- **コードの目次**：[docs/CODEMAP.md](docs/CODEMAP.md)／**アイデア帳**：[docs/ideas.md](docs/ideas.md)
- **島どうしのつながり（橋）**：[data/links.json](data/links.json)。トップの「きょうの沿線」→「島をつなぐ橋」でも見られます。

## 機能ごとの説明（docs/features/）
- [鉄道（路線図とダイヤ・乗客・イベント・音・乗車体験）](docs/features/rail.md)
- [沿線くらしアンケート](docs/features/survey.md)
- [路線のお絵かき帖（描いた路線を地図の「バス・配送」で走らせる・線路の形を直す）](docs/features/route-editor.md)
- 地図の吹き出し（第8回）：地図の「イベント」の層に、ゲームのイベント・季節のできごと（その日になってから）・お絵かき帖で置いたイベント・天気（雨・大雪）・売店の開店と閉店を、白い丸に絵の吹き出しで出す。押すと画像つきのカード。お絵かき帖の道具「イベント」で、暦の帯を見ながら置ける（`js/event-map-view.js`・`js/event-edit.js`・設定 `data/event-map.json`）。
- 夜の光（第9回）：夜の地図を、水彩の絵に合わせた光の層に（窓・格子の窓・看板・道の光の帯と街灯・流れる車のライト・駅・港の灯台とクレーン・列車の窓・イベントの光・雨と雪）。暗くなる時刻は本当の暦の日の入り・日の出。お絵かき帖の道具「夜の光」（`route-editor.html#night`）で、まちの性格（ビル街・工場/港・住宅・商店街/駅前・温泉/山・川/海・暗いまま）と明かりの場所を筆で塗り、時刻と天気でのぞけて、光の色も変えられる。光の絵は数分ごとに1枚だけ作り直す（`js/night-core.js`・`js/night-render.js`・`js/night-view.js`・`js/night-edit.js`・設定 `data/night-light.json`）。
- 地図の季節（第10回）：夏の地図の絵を、本当の暦の日付で日ごとに少しずつ季節の色に（梅・桜並木と散りぎわの花びら・新緑・田植え・稲穂・紅葉の前線が山の上からふもとへ・葉の落ちた冬・山の上の雪）。雪は雪の日だけ積もり、晴れが続くと解ける。雪の夜は明るく、桜の夜はライトアップ。お絵かき帖の道具「季節」（`route-editor.html#season`）で桜並木・梅林・紅葉の山・田んぼを塗れる。季節の見本は [docs/season-preview.html](docs/season-preview.html)。同じ構図の季節の絵（ChatGPT などで描く）を置けばそれを使う：頼み方は [docs/map-season-prompts.md](docs/map-season-prompts.md)。計算は `js/mapseason-core.js`、設定は `data/map-season.json`。
- 地図の列車（第7回）：1両ずつ線路の上でカーブを曲がる見下ろしの絵（`js/train-art.js`・色は `data/train-style.json`）。列車を押すと地図の下に編成のパネル（横から見た編成・車両の種類・種別・両数・行き先）。
- [沿線暦と沿線だより](docs/features/ensen.md)（季節のできごとの仕組みもここ）
- [沿線のバス網](docs/features/busnet.md)（駅から遠い会場の行事・バスが駅に人を運ぶ・電車と並ぶバスが、電車の乗客の数に効く）
- [運行の記録と2つのモードの計画](docs/run-record-plan.md)（まだ作っていない。遅れ・代行バス・運賃・売上を1本の流れにそろえる案）
- [駅ナカ リサーチ](docs/features/research.md)
- [売店の運営](docs/features/kiosk.md)
- [配送会社とセンターの倉庫](docs/features/haiso.md)
- [おにぎり工場（米・パン・サンドイッチ・ドーナッツ・お弁当・原材料・収支）](docs/features/factory.md)
- [保存と引き継ぎ・留守のあいだ](docs/features/save.md)
- [設定資料（引き継ぎメモ・アイデア帳・街のカルテ）](docs/features/karte.md)
- [更新履歴](docs/features/history.md)

## 使わせてもらっている素材
- **絵文字の絵**：[Twemoji](https://github.com/jdecked/twemoji)（© Twitter, Inc and other contributors・jdecked）。絵は **CC-BY 4.0**（https://creativecommons.org/licenses/by/4.0/）。使う分だけを `assets/images/emoji/` に入れています（`tools/emoji-pick.py`。絵は変えていません）。

## GitHub Pages で公開する
リポジトリの Settings → Pages → Branch を `main` / `(root)` にして保存すると、
`https://<ユーザー名>.github.io/<リポジトリ名>/` で遊べます。

