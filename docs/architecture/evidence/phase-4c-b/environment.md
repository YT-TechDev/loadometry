# 基準コミット、環境、アーティファクト

2026-12-09 JST。公開リポジトリ `YT-TechDev/loadometry`、ID `1485638285`、default branch `main`。push 前の測定対象は `a93d34bef7a65d08898527b3eaaefd09e4d225c4`、tree `d03a818e5699d2b393d546e2097e17b5f089311a`、親 `e187114793646cb7630bb5d2a4a0014b69b20e5c`。単一親の squash commit が PR #7 の merge SHA と一致する。ローカル checkout と GitHub の commit object で照合した。採択済み 8 文書は採択コミット `bca3260` と同一で、evidence index の installed SHA-256 とも一致した。4A、4A-R1、4C-A の既存マニフェストを照合し、4A-R1 の旧 workflow は既存 CI と同じ固定 commit の内容を参照した。[リポジトリ](https://github.com/YT-TechDev/loadometry) · [統合 PR #7](https://github.com/YT-TechDev/loadometry/pull/7) · [採択文書の digest](../README.md#accepted-design-digests)

| 固定 main CI | イベント / checkout | core | web |
| --- | --- | --- | --- |
| [48079571757 / attempt 1](https://github.com/YT-TechDev/loadometry/actions/runs/48079571757/attempts/1) | push / `a93d34b…` | [success](https://github.com/YT-TechDev/loadometry/actions/runs/48079571757/job/147523609255) | [cancelled](https://github.com/YT-TechDev/loadometry/actions/runs/48079571757/job/147523608530)。locked Chromium/WebKit/Firefox のインストール手順中で停止。後続の Web ブラウザ検証は skipped。 |
| [48079571757 / attempt 2](https://github.com/YT-TechDev/loadometry/actions/runs/48079571757/attempts/2) | push / 同じ `a93d34b…` | [success](https://github.com/YT-TechDev/loadometry/actions/runs/48079571757/job/147579133330) | [success](https://github.com/YT-TechDev/loadometry/actions/runs/48079571757/job/147579129550)。実ログに checkout SHA、tree、親を確認。 |

両 attempt の head とイベントは GitHub の attempt metadata で確認した。attempt 2 は core/web の実 checkout ログでも同じ SHA を確認した。今回のローカル core では fmt、Clippy、debug/release と conformance 両構成のテスト、frozen harness の照合、wire と mathematical candidate の照合まで実行した。

## 実験の入力

| 入力 | 固定値 |
| --- | --- |
| Rust | rustc 1.88.0 `6b00bc3880198600130e1cf62b8f8a93494488cc`、Cargo 1.88.0、LLVM 20.1.5 |
| Node / npm | Node 24.22.3、npm 11.19.1 |
| エンジン | Playwright 1.58.2。Chromium Headless Shell 145.0.7632.6 rev 1208、Playwright WebKit 26.0 rev 2248、Firefox 146.0.1 rev 1509 |
| ビルド | `cargo build --release --locked --target wasm32-unknown-unknown`、Wasm 実験 manifest。opt-level s、LTO、1 codegen unit、abort、strip。TypeScript 5.9.3、esbuild 0.27.2 の既存 private IIFE。 |
| 通常 Wasm | 11,803 bytes。SHA-256 `867f4ada6d0375e39273066a11ab5595401684fd61043ecda621fdc8bf535683`。ファイルの再ビルド値と test runtime がコンパイルした ArrayBuffer の digest が一致。 |
| Cargo.lock | `ff3ff5a1e607748b85f186625e8f556a89304ab27ceaf4e5e02c37e733f14a99` |
| 実験 Wasm Cargo.lock | `28b77b7a3aae3fd523657f598fe00e72c5fce5de2327fc1bf83e8297b8f2aa6c` |
| Web package-lock.json | `dabbd0135885303e6c09a1ea26904622747ec74eb2d0734aa1c71e64680ef819` |
| rust-toolchain.toml | `980c9752cb40dca3265ce4e3e31de1c369b469c9837be059b806ea93fe76799d` |

Work の Linux x86-64、Debian 13、kernel 6.18.64、Xeon Platinum 8573C、9 logical CPUs が可視。viewport 1200×900 CSS px、DPR 1、zoom の設定変更なし。スロットは 48×48 CSS px。全エンジンともヘッドレス。端末の消費電力設定、物理リフレッシュレート、GPU の機器名や時間は取得していない。OS の load average と開始時の CPU 集約 counter、解像度と foreground document 状態の確認値は各エンジンの raw に記録した。主試行はエンジン・ブラウザを並列に起動せず、ベンチマーク中に既存検証スイートを実行していない。常駐サービス、VM の CPU 変動、システム page cache は残る。

WebGL の renderer 文字列は Chromium で ANGLE/SwiftShader、WebKit で `Apple GPU` を返した。WebKit は Debian 上の Playwright WPE 実行であり、その文字列から物理機種は特定できない。Firefox の WebGL renderer は得られなかった。これは別途実行した WebGL capability probe で、SVG が同じ描画経路を使用したことを示す値ではない。

本測定の起動時刻は 2026-12-09 00:57:31 JST。起動時に固定した計画・ランナーの digest、ブラウザ公式ダウンロード代替経路のアーカイブ digest、生データの UTC 開始終了時刻を追跡できる。[固定した計画](raw/pre-campaign.sha256) · [ブラウザ入力](raw/browser-inputs.sha256) · [再現手順](reproduce.md)

## ローカル回帰確認

| 検証 | 結果 |
| --- | --- |
| Core | fmt、2 種の Clippy、debug/release と通常/conformance の 4 テスト構成、凍結ハーネスと corpus 自己検査、debug/release の wire/candidate が成功。各候補 523 評価。 |
| Web | lock からの `npm ci`、typecheck、lint、決定論テスト 42/42、Wasm fmt、Chromium Host/SVG、evaluator-input が成功。 |
| ブラウザ数学 | 凍結数学ハーネスの Wasm と TypeScript が各 523 評価で成功。両経路の decimal tick 比較も成功。これは回帰確認。Q22 の TypeScript 性能比較は実施していない。 |
| R3 と統合 | 既存 R3 と Phase 4C-A ランナーを locked 3 エンジンで再実行し成功。4C-A の Q14 は各エンジンで 1,000 周期を再実行。 |
| 差分の境界 | 固定 main からの変更対象は、計測専用フィクスチャと Phase 4C-B の追加証拠。既存実装、採択文書、ロック、workflow、凍結 verifier・過去の証拠に差分がないことを確認。 |

全台数の追加画像観測の予備試行では 3 エンジンの各 4 条件で結果画像を取得した。追加本測定は同じ実行環境と browser revision で行った。採集前に追加計画とコードのハッシュを記録した。[追加の固定入力](raw/visual-plan.sha256) · [追加試行](visual-addendum.md)
