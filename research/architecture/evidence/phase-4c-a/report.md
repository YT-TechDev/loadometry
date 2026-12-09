# Loadometry Phase 4C-A · 統合機能適格性

**READY WITH NOTES** · 2026-12-08 JST · 独立検証 · v0.1.0

固定版の Rust/Wasm、TypeScript Host、SVG を統合し、Playwright が固定する 3 エンジンで機能を確認した。記録した範囲で、製品コードの修正を必要とする新規不具合は再現しなかった。実機および積み残しの機能条項は [Q01–Q22 の条項表](coverage.md) に記録した。Phase 4C-B の測定準備へ進行可能。Host/renderer 全体の適格性、Production、Release は **NOT QUALIFIED**。

## 対象と証拠の来歴

| 項目 | 確認値 |
| --- | --- |
| Repository | `YT-TechDev/loadometry` / 1485638285 / public / default `main` |
| 固定 main | `e187114793646cb7630bb5d2a4a0014b69b20e5c` |
| 固定 tree | `89af0e503ddfeb502560ff1278bb4ea6a1c6e456` |
| 統合 PR | #5 → `061e0a13a7dc5fa300c82ec1562bcad6617f0ef7` / `c813af607ab035870596533c02811078095dfb8e`。#6 → 固定 main。 |
| main CI | [48026308986](https://github.com/YT-TechDev/loadometry/actions/runs/48026308986) · `push` / `main` / `core` SUCCESS / `web` SUCCESS。両 checkout の SHA と web ログの tree は固定版に一致。 |
| 開始時 PR | open 0 件。提案された feature ref は存在しなかった。 |
| 候補 | `test/integrated-functional-qualification`。候補の commit/tree と PR の実 checkout は Draft PR の記録を参照。 |
| 仕様・凍結資料 | 採択コミットからアーキテクチャ仕様、R2 finding register と R1 trace に差分なし。凍結 verifier は PR #2 統合から差分なし。Phase 3A-R1、3B、4A、4A-R1 の凍結ハッシュを照合した。4A-R1 の旧 workflow は履歴 blob を確認した。 |
| ツールチェーン | Debian 13.7 x86-64、Linux 6.18.64、Node 24.22.3、npm 11.19.1、rustc 1.88.0/LLVM 20.1.5、Cargo 1.88.0、Playwright 1.58.2。Rust target は `wasm32-unknown-unknown`、release / opt-level s / LTO / 1 codegen unit / panic abort / strip。ロックのハッシュは [preflight](raw/preflight.log)。 |
| 通常 Wasm | 11,803 bytes、SHA-256 `867f4ada6d0375e39273066a11ab5595401684fd61043ecda621fdc8bf535683`。配信ファイルと、ブラウザが `WebAssembly.compile(bytes)` に渡した同じ `ArrayBuffer` の SHA-256 が一致。 |
| ブラウザ | Chromium 145.0.7632.6、Playwright WebKit 26.0（Linux WPE）、Firefox 146.0.1。各 headless、1200×900 CSS px。追加配置試験は DPR 1 / 2 を別コンテキストでエミュレート。物理モニター・OS のズーム・GPU 表示・省電力測定の観測なし。 |

[GitHub preflight](raw/github-main.json) · [main workflow event](raw/main-run.json) · [Wasm build](raw/wasm-build.log) · [ブラウザ入力アーカイブ](raw/browser-inputs.sha256)

## 独立実行結果

| 実行 | 観測 |
| --- | --- |
| 固定ソースの既存の決定論的試験 | Web typecheck と Biome に成功。42 件 PASS。凍結 corpus の再生成と verifier self-check に成功。Rust fmt、通常/conformance の Clippy と release テストに成功。全数学適格性の再審査には既存の Phase 3 と固定 main CI を用いた。 |
| 既存 Chromium Host/SVG と 3 エンジンの R3 suite | 3 エンジンで普通の Wasm が動作し、キャプチャ間で描画ピクセルが変化。R1–R8、正確な旧 wake の無効化、原資源の遅延解放、古い文書の明示 revoke、推測による late capture を検知する対照を再実行。 |
| R1/R2/R6/R8 の実書き込み | 古い準備、最終 guard 直前のコンテキスト変化、reduce による破棄で各 0。最新のサイズ・色への有効 commit は 49 属性更新。テスト側で MutationObserver の実レコードを観測した。 |
| Q20 と H-13/H-14 | SVG path の部分 init で `initialization/acquire`。2 回目の添付済み path 書き込み失敗は実更新 1 件、直後と observer 時点の両方で撤去済み、成功 commit は追加 0、Core 評価は成功のまま `presentation/publish`。focused shell は書き込み 0、先に私有 SVG を撤去し、残存 shell の厳密な同一性を診断に保持。 |
| 配置・A11y | サイズ行列、縦書き、パディング・枠とダイアログ、ページサイズ枠、Phase 4C-A の 2 DPR で配置を比較。キーボード、クリック、フォーカス復帰、アクセシビリティ tree、caller 所有の独立 status を確認。強制色はエミュレーションでアクセシブルな名前を確認した。 |
| 画素・論理分離 | 代表 3 姿勢で各エンジン 17,089 標本・不一致 0。2,111 標本を縁帯で除外。逆順は 389、人工継ぎ目は 32 不一致。丸め接触は 3 面、1 ULP 分離は 24 面。通常 Wasm の繰り返し評価で最大値は常に `1+2⁻³⁰`、別表示用 f32 コピーは 1。 |
| 時間 | 注入クロックで重複・疎密・遅延と D=1 ms/1.5 s を比較。静止および pause で次 wake 0。最大安全 tick の次、逆行、非有限、乗算 overflow は新規評価前に `host/clock`。T1–T8 の厳密な時間系列は既存の決定論的 Host fixture を再実行して確認。 |
| 実入力と peer 分離 | 1 / 8 / 32 枠を作成。複数枠で 1 つを destroy、別の 1 つに binding 例外を起こし、1 / 6 / 30 の全残存 SVG でパス変化を観測。入力、クリック、スクロール、結果、focus はテキストのみ条件と一致。 |

[既存 Chromium 実行](raw/chromium-baseline.log) · [3 エンジンの書き込みと R3 記録](raw/realm-trace.log) · [決定論テスト](raw/deterministic.log) · [Core 検証](raw/core.log)

### 資源所有と遅延義務

Q14 は各エンジン 1,000 周期。334 delay・333 late acquisition・333 commit。各エンジンで A/X/S 資源を 1,665 回取得し、元 ID に対して 1,665 回解放。遅延義務は別に 333 件あり、retirement 時に未解決だった各 1 件は元オブジェクトを 1 回だけ解放した。開始・retirement 直後・全遅延解決後の frame、timer、監視登録、live A/X/S、SVG mount はすべて 0。実 SVG commit 中は 1 mount、1 frame、1 監視登録、A/X/S 各 1。各行の取得・解放・残数は圧縮 JSONL にある。ブラウザプラットフォームの全ネイティブ登録や GC はこの計数の対象外。Q15 は DOM の個別取り下げ後に残存 peer が更新し、全破棄後には mount 0 を確認した。

R3 意図的な解放失敗試験は別扱い。旧世代の abort は 1 回、遅延解放を正確な元オブジェクトに 1 回試行し、旧世代の `cleanup/late` だけに記録された。新世代の pending wake と SVG は維持され、新世代撤回後の fixture 計数は 0。focused / foreign-contaminated shell の残置は診断された元 shell の cleanup obligation として扱った。

[Chromium 全周期](raw/integrated-chromium.jsonl.gz) · [WebKit 全周期](raw/integrated-webkit.jsonl.gz) · [Firefox 全周期](raw/integrated-firefox.jsonl.gz)

### 残存する適格性

指定入力を全部通す実 SVG 提出系列と極小分離の画素マスク、実ブラウザでの状態別 slot/root 消失、物理ズームやモニター切替が残る。24/48 px の実機での識別性、盲検での描画方式選好、native Safari、実 AT の発話、物理 forced colors の操作性、Sites は未確認。ヘッドレスの 48 CSS px [DPR 1 キャプチャ](raw/chromium-dpr1-48.png) と [DPR 2 キャプチャ](raw/chromium-dpr2-48.png) は機能上のキャプチャ。被験者も実モニターも用いていない。

## Phase 4C-B 計測準備

| 計測点 | 再利用可能な部分 | 実 SVG に必要な追加観測 |
| --- | --- | --- |
| 転送 | Resource Timing とビルド成果物の raw/gzip/Brotli サイズ計算。 | 冷プロファイルの実 resource graph、`encodedBodySize` とヘッダ込み transfer、HTTP `Content-Encoding`・キャッシュ状態を記録。raw/gzip/Brotli 推定は実転送値と別欄。 |
| 取得から binding | `compile` の fetch / digest / compile、実 bytes の SHA-256。 | Wasm instantiate と binding を分け、意図、遅延満了、取得、初回正常 pose と同じ時系列に対応。 |
| 第 1 SVG と可視 | 現実装の authoritative commit は同期的に観測できる。3 エンジンで画像取得経路を確認済み。 | 初回 commit と非空白画素時刻を別途測定。直前 blank と初回 nonblank の時刻で幅を示し、時計の対応付けを記録。コンポジタ・物理表示は独立した観測。 |
| CPU と frame gap | 4A の時刻差、callback 間隔、ペア順交替と `1/8/32` 構造。 | 実 SVG で clock / binding・evaluation / stage・submit を分け、必要に応じ layout・style を別観測。ウォームアップ、バックグラウンド、解像度、分布と試行数を記録。 |
| 入力応答 | テキスト対照と入力・操作結果の観測。 | 入力時刻、handler 開始、結果 DOM commit、観測可能な最初の結果画素を計る。 |
| 所有数 | 今回の deterministic ledger、遅延解決と画面撤去の計数。 | native 登録、observer、buffer 等の試験計数を必要分細分化。GC・ドライバ・プロセスメモリと別欄。 |

4A の marker は比較手順の先行例。実 SVG 性能の証拠には使わない。Q22 キャンペーン、予算の設定、最適化、Wasm 配布方式の採択は今回の範囲外。

[所見の処置](findings.md) · [再現手順](reproduce.md) · [SHA256SUMS](SHA256SUMS)
