# Q01–Q22 受入条項と証拠

対象は固定 main `e187114793646cb7630bb5d2a4a0014b69b20e5c`、tree `89af0e503ddfeb502560ff1278bb4ea6a1c6e456`。要求と期待値の原典は[採択済み受入計画](../../host-rendering-qualification-plan.md)と[R1–R8](../phase-2d-r1/evidence/reentry-traces.md)。原典の歴史的な実行状況は保持した。

| 証拠 | 実施主体・ソース・アーティファクト |
| --- | --- |
| D | 今回独立再実行した固定ソースの [clock・Host・SVG 決定論テスト](raw/deterministic.log)。Node 24.22.3、時計・リソース制御のテストダブル。Wasm は使用しない。関数とケースの対応は [clock.test.mjs](../../../../packages/web/test/clock.test.mjs)、[host.test.mjs](../../../../packages/web/test/host.test.mjs)、[svg.test.mjs](../../../../packages/web/test/svg.test.mjs)。 |
| B | 今回独立再実行した固定ソースの [Chromium 基準](raw/chromium-baseline.log)・[R3 3 エンジンの実ブラウザ](raw/realm-trace.log)。R3 の観測ログだけを追加し、既存の確認条件は継承した。 |
| I | 今回追加して実行した候補の[配置・時計・ライフサイクル・操作試験](../../../../packages/web/test/browser/integrated-qualification.mjs)。[Chromium](raw/integrated-chromium-observations.jsonl)、[WebKit](raw/integrated-webkit-observations.jsonl)、[Firefox](raw/integrated-firefox-observations.jsonl)。Q14 の全周期はそれぞれの `integrated-*.jsonl.gz` に収録。 |
| W | B と I で用いた通常 Wasm の実コンパイル入力。11,803 bytes、SHA-256 `867f4ada6d0375e39273066a11ab5595401684fd61043ecda621fdc8bf535683`。配信ファイルとブラウザ内のハッシュが一致。 |
| C | 固定 main の [GitHub Actions 48026308986](https://github.com/YT-TechDev/loadometry/actions/runs/48026308986)。checkout は上記固定 SHA/tree。通常 Wasm は W。論理照合で用いた conformance Wasm と TypeScript 代替は別経路で、通常 Wasm の証拠に置き換えない。 |
| P | [Phase 3B](../phase-3b/report.md)・[4A](../phase-4a/coverage.md)・[4B/R3](../phase-4b-r3/report.md) は過去の証拠。Phase 3C の独立 G5c と G5b は [PR #3/#2 統合時の記録](../phase-4a/report.md#fixed-inputs)を参照。4A Host の基準入力は `70bb81e0f57e221966ea4a543c5e2c315b621a03` / `31e59d400da75af572dad0ef893b3484f9854551`、4A-R1 統合 `5d6c57d3c4bcf72c7c7d47cec7274a1e7b31fc99` / `7fb840f83eb19f0f0684cc31dbc4cc118681eb03`。R3 最終著者 head `bddb729711aa5b3b0d1547013d3d6f8c7e49cb53` / `c813af607ab035870596533c02811078095dfb8e`（W）。各旧実行の用途と evaluator は元資料に従う。 |
| F | 物理デバイス・実際の AT・Owner 評価。本実行には該当観測なし。 |

集約判定は、受入手順の必要な実行が欠ける場合を **NOT RUN**、機能の一部を実行したが実機・知覚等の必要観測が立証できない場合を **NOT VERIFIED** とした。部分的に合格した条項は「今回の観測」欄に個別記載した。**PASS** はそのケースに必要な機能条項について証拠がそろった場合に限る。環境全体にかかる実機要件は F として独立に残る。

| Q / 要求 | 必須刺激・期待する結果 | 既存証拠の充足度と今回の観測 | 現状と残り |
| --- | --- | --- | --- |
| Q01 · H-03–07 | 24×24、48×48、160×160、320×180、45×130。ボタン、パディング入りカード、枠付きカード、モーダル、縦書きで占有範囲、中心、縦横比、クリップ、アプリ側の形状・フォーカス・スタイルを比較。 | B のサイズ・実描画に I の実 CSS との測定を追加。72.5×48.25 も測定。ページ全体の 1 枠を含む 7 枠の SVG と外枠の一致、中心・投影比、脱落した幅の対照、モーダル内フォーカスと隣接領域の不変を 3 エンジン×2 DPR で確認。 | **PASS**。 |
| Q02 · M-POSE/M-CMP, H-02, H-05–07 | 指定 7 位相と逆順、g=0、尺度端点、h+g の上下丸め。重なり、符号、微小対称性崩れ、上限 1 ULP 超を拒否。返却された値、固定変換、k=.9/1、余裕・装飾・クリップ・実インクを確認。 | D の硬い述語、丸め、複数形状の k 双方に対する座標と固定投影、B の通常 Wasm での代表位相・viewBox・クリップ負対照、C の数学エンドポイント比較を再利用。 | **NOT RUN**。指定入力と前後 7 位相をすべて組み合わせた通常 Wasm→SVG の提出値・インク観測は未実行。 |
| Q03 · H-05–08 | 接触・丸め接触・最初の分離・中間・最大、接近と離脱。論理箱から独立した最前面判定と縁マスク、AA の分離。比較不能なオクタントも確認。 | B の代表 3 姿勢について各エンジン 17,089 点が一致。縁帯の 2,111 点は除外。逆順対照は 389 点不一致、誤トポロジー対照は 3→24 面。丸め接触と 1 ULP 分離を実 SVG で区別。I は別の隙間対照で 32 点不一致。 | **NOT RUN**。極小分離や接近・離脱の全指定状態での箱ごとの画素標本、マスク画像保存は未実施。物理 AA/見え方も未確認。 |
| Q04 · H-03–06, H-11 | 160×160→320×180→0×180→48×48、display:none と復帰、固定 CSS で DPR 変更、分数 CSS、最新位相・寸法・静止再描画。 | D/B の注入時刻でゼロ・復帰と最新サンプル、I の native ResizeObserver、pause 時の実 CSS 切替と復帰、同じ CSS を DPR 1/2 の別コンテキストで実測。 | **NOT VERIFIED**。同一物理環境での実ズーム／モニター変更および同一ブラウザコンテキスト中の DPR 変更を観測できていない。 |
| Q05 · H-05–07, H-15 | ラベルを伏せた Unified と outlined のランダム比較。実寸、明暗・高コントラスト、ボタン文字、認識・奥行き・継ぎ目・好みを記録し Owner 判断。 | P の Phase 2C は実験設計参考。今回の I のキャプチャは 48 CSS px の機能観測。 | **NOT RUN**。ブラインド比較と Owner 受入を後段に繰り越す。 |
| Q06 · H-02, H-09–10 | D=1,000、O=4 ms、密／疎・重複・大幅遅延。0/500/500/1000/2000 ticks、位相 0/.5/.5/1/0、折返し・周期方向と missed-frame 非再生。 | D の密疎 trace、C の M-PLAY 方向、I の同一サンプル同一 SVG パス、1 つの wake に 1 提出、33,500 µs まで飛ぶ遅延を確認。 | **PASS**。 |
| Q07 · H-09, H-16 | サブ µs 切り捨て、逆行・非有限・乗算オーバーフロー、最大安全 tick と次の失敗、D=3 で剰余 1・位相 1/3。 | D/I の 0→1、最大値→失敗、逆行・NaN・Infinity・乗算溢れ。I で評価前の `host/clock` と撤去を確認。剰余と正確な位相・単位境界は D と C の凍結 suite/boundary の論理値で確認。 | **PASS**。極端な時刻は注入値。 |
| Q08 · H-09–11 | D=100,000 の pause/catch-up。 readiness・delay・visibility・zero・撤回を独立に扱い T1–T8 と origin を照合。 | D の T1–T8 と pause 40,000/suppression 90,000、成功 commit のみで origin を確立。B で実 SVG の抑制・復帰、R2 と組み合わせた stale stage 排除を補完。 | **PASS**。T1–T8 の厳密な時系列は制御時計での証拠。 |
| Q09 · H-10–11, H-17 | 独立な D=1 ms/1.5 s と同一不規則・重複列。pause・遅延・静止 g=0、1 wake 上限、古い再登録なし。 | D の token/late wake、I の 2 D のパス差・重複・同時に動く相手・pause と静止 wake 0、B の R6 と実描画。 | **PASS**。フレーム期限の観測は Q22。 |
| Q10 · H-01, H-12–14 | 100 ms delay、30 ms の work 完了、120 ms の旧 timer、delay 中と即時表示要求直後の destroy。 | D の期限下限・早期完了・古い timer、B の delay/所有権、I の各 334 周期の delay と supersession。B の Chromium Host でアプリ結果の即時取得。 | **PASS**。 |
| Q11 · H-01, H-12–14 | A の遅延 init 後の撤回、B 先着、A の resolve/reject と A の旧 handle。正確な A 解放と B に副作用なし。 | D の late reject・old handle、B の native abort と遅延資源・B 維持・旧世代だけの診断、I の late release の同一オブジェクト確認。 | **PASS**。 |
| Q12 · H-10, H-12–14 | R1/R3–R6/R8、prepare/最終 guard 直前の再入、二重 update、present 中の撤回、resize 中の destroy、旧 token、最後の use 後だけ解放。 | D の完全順序と保護資源、B の実 SVG の個別書き込み数、直前無効化、49 更新の対照、撤去と古い token。 | **PASS**。 |
| Q13 · H-03, H-11–14 | 動作、init、delay、zero で slot/root を失い次イベント、同期 destroy、再接続。 | D は全状態の次検査と再接続。B の実ブラウザは動作時の root/slot、外来文書への移動と遅延時の一部。 | **NOT RUN**。すべての状態での実ブラウザ消失・無イベント同期 destroy の組合せは未完。 |
| Q14 · H-12–14, H-17 | 1,000 周期、show/hide の重複と delay/promise の交差、旧 timer を明示配信、全資源が基準に復帰。 | D の 1,000 周期 666/666 と、I の各エンジン 1,000 周期、実 SVG 333 commit/撤去、333 late の元 ID を確認。timer・frame・登録・mount・解決前義務の各観測は別記。 | **PASS**。制御台帳の検査。native 登録全数や GC 計測は含まない。 |
| Q15 · H-01, H-10, H-14, H-16–17 | 1/8/32 の混合サイズ・D。1 つ destroy、別の 1 つに例外。実入力・click・scroll・結果、テキストのみの対照、残存 peer の動作。 | D の独立 token と pose、I の 1/6/30 生存枠すべてで SVG の更新、選択世代だけの退役、実入力・スクロールと同一アプリ結果・focus を比較。 | **PASS**。操作応答分布は Q22。 |
| Q16 · H-02, H-13–14 | 再利用バッファを B が上書きしても A は自己所有値または破棄。取得中のキャンセルと遅延解決。 | D の重複評価・借用値上書きと旧資源の解放、B/I のリアル SVG で late acquisition/retirement。 | **PASS**。共有バッファは意図的なテストダブル。 |
| Q17 · H-09–11, H-13, H-15 | R2/T1/T4/T7/T8、初回 reduce、動作中通知、静止 resize、取得不能な preference、復帰時の tick。 | D の具体的 trace、B の native matchMedia と 6 wake 間の静止時書き込み 0、I の reduce 初期と pause 中の実 CSS 更新。 | **PASS**。 |
| Q18 · H-01, H-03, H-15 | ボタン・ダイアログの keyboard/pointer、focus、装飾アクセシビリティ、複数の待機と caller status、強制色、実 AT の発話。 | I/B は keyboard、pointer、モーダル focus 復帰、Playwright tree、装飾・フォーカスなし、2 件の独立した待機と caller status の個別更新。3 エンジンの強制色エミュレーションで名前確認。ラベル流出の負対照あり。 | **NOT VERIFIED**。実 AT 発話、実強制色の視認・操作を未確認。 |
| Q19 · H-02, H-12, H-16 | 不正 delay/寸法/h/D、内部不変条件、binding、unrepresentable の伝播、独立アプリ完了。 | D の各分類と no retry、C の入力回帰、I の実 SVG binding 例外だけの撤去とアプリ完了。到達不能カテゴリはタグ付き stub での伝播。 | **PASS**。 |
| Q20 · H-04, H-08, H-13–16 | capability、部分 init、resize、複数の実書き込みの 2 回目、R3–R5/R7、最終解放失敗・別資源解放。 | D の resize/failure と R7、B の native 6 番目 path 作成失敗と 2 回目の attached write 失敗。各エンジンで 1 実書き込み、observer 前に撤去、追加成功 0、Core 成功と `presentation/publish` を分離。focused/foreign cleanup と provenance を再確認。 | **PASS**。将来の graphics context-loss は現在の SVG 経路に適用外。 |
| Q21 · M-POSE/M-CMP, H-02, H-06–07, H-16 | f32 コピー、通常 Core の rest/max 再評価、実接触・丸め接触・1 ULP 分離、逆順と見える継ぎ目を別々に検出。 | D/B の topology, I の通常 Wasm 再評価で 1+2⁻³⁰ を維持、f32 コピーは 1、実 SVG 3/24 面。不正逆順 389、人工継ぎ目 32 点を ray が検出。 | **PASS**。目視での極小隙間識別は Q03/Q05 側で留保。 |
| Q22 · H-04, H-08–10, H-14, H-17 | 本番ルートの冷／温、転送と初回可視、CPU、フレーム間隔、入力、所有数。 | P の Phase 4A marker、B/I の機能観測と既存計測点は準備資料。 | **NOT RUN**。次の 4C-B 以降。 |
