# Phase 4C-B 測定方法

## 固定対象とフィクスチャ

固定 main `a93d34bef7a65d08898527b3eaaefd09e4d225c4`、tree `d03a818e5699d2b393d546e2097e17b5f089311a`。評価器は通常の private Rust/Wasm、Host は TypeScript、描画は closed shadow 内の実 SVG。分離時に最大 24 面を各インスタンスの rAF で提出する。パスを 1 個のマーカーで代替する Phase 4A の計測から、交替順、cold browser/warm remount の区別、`compile()` とブラウザ Resource Timing を引き継いだ。4C-A と同じ行列の動作を使い、性能計測では各スロットを 48×48 CSS px に固定した。全条件で同じ 32 枠、入力、ボタン、結果領域を確保する。moving は最初の 1・8・32 枠で実行する。h=.5、g=.75、片道 1,500,000 µs、Linear と EaseInOutSine を枠順で交替する。zero-gap は g=0、reduced-motion は Playwright の native media preference、inactive は 32 Host を作成して show を呼ばない。テキスト対照は Host と評価器をロードしない。今回は TypeScript 評価器との比較を設定していない。[Q22](../../host-rendering-qualification-plan.md#performance-observation-protocol) · [4A](../phase-4a/comparison.md) · [4C-A](../phase-4c-a/report.md)

R3 の parser-blocking inline bootstrap は既存エントリのビルドから派生させた。capture と enrollment を先に実行し、Document が parse された後にアプリを動的 import する。native の capture、epoch 検査、closed shadow、write/revoke の経路を維持した。HTML 提供時に選ぶ試験専用の esbuild プラグインは、元ソースの計測点が一意に合う場合にだけ動く。最小計測ビルドには初回成功時刻と遅延ゲートの記録を、内訳ビルドには各同期区間の時刻を、所有権ビルドには native 登録・解放の計数を加える。時計、DOM、Wasm、rAF をテストダブルに差し替える操作は行わない。配信バイトは別の未加工 `/svg` を使い、従来のローカルサーバーが返す同ページと毎回バイト比較する。[R3](../phase-4b-r3/report.md) · [計測点](../../../../packages/web/test/browser/performance/instrument.mjs)

## 予備測定と本測定の停止条件

パイロットはエンジンごとに主試行 1 ブロック、内訳対 1 ブロック、静止対照 1 ブロック、画像の 1/32 枠各 1 組、所有権 1 巡、転送 3 要求条件。初回 Chromium のパイロットで複数要素を選ぶ画像セレクタが失敗し、先頭枠に限定してパイロットを再実行した。パイロットは集計対象から独立させる。

| 本測定の区分 | エンジンごとの固定件数 | 割付と停止 |
| --- | --- | --- |
| 主試行 | 6 ブロック × テキスト、1、8、32 の 4 条件。それぞれ cold と warm | ブロックの基準順を交替し、2 ブロックごとに先頭条件を回す。各条件で新規 browser process/profile/context を使用する。cold 初回提出後に 400 ms 待ち、Host を破棄して同じアプリと評価器で warm remount する。 |
| 計測負荷と内訳 | 4 ブロック × 1、8、32 の 3 条件 × 最小計測と内訳の対 | 同一プロセス内の新規 context を条件ごとに使う。ブロックで対の順と台数順を交替する。 |
| 静止対照 | 4 ブロック × テキスト、reduced-motion 32、zero-gap 32、inactive 32 | 同一プロセス内の別 context。主試行と同じブロック順の決め方と操作列。 |
| PNG キャプチャ | 3 ブロック × 1、32 各 1 組、cold/warm と入力・ボタン | 台数順を交替し、各組は同一ページで cold の後に warm。各遷移で空白対照 1 枚と最大 16 回の取得。非空白が得られなければ区間を null で記録。 |
| 所有権・転送 | 所有権 1 巡、identity/gzip/br 各 1 回 | 所有権台帳と転送の条件別観測。件数は分布比較に用いない。 |

主試行・内訳・静止対照の連続測定窓は、成立確認後に 400 ms 待って約 860 ms。入力 `a`、`b`、`c` と兄弟ボタンの click を 3 回ずつ交互に送る。操作間に 55 ms を設定する。Playwright が合成した trusted browser event を使う。明示した固定件数まで実行する。失敗したアサーション、利用不能なブラウザ、またはエンジンごとの 7 分 timeout で、当該エンジンの実行を停止して保存分と欠損を残す。値の大小で追加試行、除外、早期終了は行わない。計測器の不具合で同条件を再開する場合は理由と使用データを明記する。

## 測定境界

- **起動**。同じページの `performance.now()` に、parse 後の import 開始、アプリ JS 利用可能、アプリが計測要求を受理、評価器の import、Wasm fetch・SHA-256・compile、instantiate、bind、Host request の開始・完了、算出した期限と実際の遅延ゲート、初回妥当 pose と同期 publish の復帰を対応付ける。試験の Host 遅延は各 request から 80 ms。既存デモの初期化順と同様、評価器を bind してから Host request を送る。cold と warm の初回提出時間はアプリの要求受理から示す。warm の JS/Wasm 再利用と、冷試行にしか存在しない費用を区別する。`compile()` は fetch で返った同じ ArrayBuffer を SHA-256 と `WebAssembly.compile` に渡す。戻り値のハッシュ照合に失敗した試行は停止する。
- **画像**。別 cohort でテストアプリの読込を先に済ませ、cold では評価器の import/fetch/compile が未実施のまま先頭枠の空白を確認する。暖機済みの画像は 同じ評価器で再マウントする。先頭 48×48 CSS px の緑系 SVG インク、または結果欄の暗い文字の画素を検出する。各 screenshot API 呼出しをページ時刻の before/after で挟む。報告区間は直前の空白の before から最初の非空白の after。PNG 読出し・経路通信・画像判定による間隔を含む。同期 DOM 提出、rAF、PNG と物理画面の提示時刻はそれぞれ独立の観測とする。
- **フレーム**。試験アプリ自身の rAF の連続 wake 間隔を最小計測で収集する。内訳は実 Host callback で時計・tick・sample、Wasm 呼出し、Wasm 結果の binary64 コピー、Host の検証と所有コピー、幾何・JSON、SVG stage の decode と path 文字列化、SVG publish、次の frame 登録を計測する。評価器全体は Wasm と binding copy を含む。callback の native rAF timestamp は同じ tick の分類にだけ使い、Host の時計は独立した元の `performance.now()` を使う。エンジン別、試行別に区間総和を実 callback tick 数で割ってから要約する。短い同期区間はタイマーの量子化と instrumentation の影響を受ける。
- **ブラウザ処理**。Chromium の CDP Performance metrics から renderer の Task/Script/Layout/RecalcStyle の累積時間差を記録し、測定窓の秒数で正規化する。CPU スレッド全体、内訳の排他合計、GPU 時間として解釈しない。Long Tasks API が使える場合に生の duration を記録する。別エンジンの未対応列は欠測として残す。
- **入力**。入力・click の event timestamp と window capture listener、対象 handler 開始、結果 DOM commit をページ時刻に記録する。event timestamp はプラットフォームのイベント生成時刻として扱い、実キーボードやタッチからの遅延は計測しない。画像は結果欄を空にした別試行で観測する。
- **所有権**。R3 の実登録経路で pending の frame/timer、Host 登録、実 ResizeObserver、文書 visibility listener、media query listener、SVG 所有割当、初期化待ちを数える。閉じた描画権限を公開せず、slot の子として接続した shell も別に数える。pause、CSS hidden、reduced、g=0、inactive は安定後の 235 ms で frame 登録の増分を確認する。app の shared Wasm memory、R3 の pagehide listener と試験アプリの入力 listener は測定境界を記載して扱う。late acquire の証拠は 4C-A の千周期を参照する。
- **転送**。gzip level 9 と Brotli quality 11 を個々の原データから算出する。inline JS は論理的な JS サイズとして別計算し、実転送では HTML の一部としてだけ数える。各エンジンが localhost HTTP で送った Accept-Encoding に応じた実 Content-Encoding/Length をサーバーから、encodedBodySize と transferSize を同一オリジンの Navigation/Resource Timing から保存する。全応答 `Cache-Control: no-store`。試験用ページ、計測アプリ、診断 bundle は配信サイズから除外する。

エンジン間で値をプールしない。各窓の中央値と試行間の中央値・Q1/Q3 を用いる。Q1/Q3 は inclusive 線形補間。長い wake gap の参考として各窓の最大値も保存する。少数の独立試行と同一窓に相関するフレームのため、p95 は採用しない。数値は採択済み性能予算との合否を表さない。[集計プログラム](../../../../packages/web/test/browser/performance/summarize.py)
