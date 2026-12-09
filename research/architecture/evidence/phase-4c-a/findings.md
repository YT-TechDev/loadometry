# 確認した所見と残存課題

新規の製品不具合 ID は発行しない。個別の未実行・未観測は[受入表](coverage.md)に記載し、現在の判定だけを追加した。[設計段階の指摘原簿](../phase-2d-r2/findings-register.md)と[Phase 4B-R3 の著者報告](../phase-4b-r3/report.md)は当時の処置を保持する。

| Finding | 今回の処置 | 残る受入証拠 |
| --- | --- | --- |
| LM-2A-F01 | **OPEN**。普通の Wasm の実コンパイルバイト、ビルド・ロックを同一試行で独立に確認。 | 物理デバイスでの等条件冷起動と warm remount、転送・初回可視の比較。配布方式は Owner が別途判断。 |
| LM-2B-F01 | **OPEN**。実装の接触・丸め接触・分離トポロジーとヘッドレスの独立負対照を確認。 | 24/48 CSS px 等での実機の接触／近接表現、および Owner の処置承認。 |
| LM-2C-F01 | **OPEN**。代表姿勢の headless ray 標本と、高コントラストをエミュレートしたアクセシブル名の観測のみ。 | 指定実機のブラウザ・DPR・実背景下で、AA、認識、視認性とアプローチ／離脱を確認し、Owner がサポート範囲を受入。 |
| LM-4B-R1-F01 | **R3 の限定プロファイル内で独立再確認済み**。Chromium、Playwright WebKit、Firefox の実ブラウザで通常 Wasm を評価し SVG を描画。先行 parser-blocking capture、閉じた描画所有域、厳密な doc/epoch、旧 wake、明示 revoke、および no fallback を実行証拠で再確認。 | 物理 iPhone / native Safari と Sites は引き続き NOT VERIFIED。早期 capture 始動前の任意置換、iframe、通知なしの同一 Document 再構築は既存 R3 の適用範囲外。 |
| LM-2D-F01/F02/F03 | 採択設計時の解決を継承。今回検証した実行トレースは Q02/Q03/R1–R8/Q08 に紐付けた。 | 各 Q の不足観測は受入表を参照。 |
| LM-2A-F02、LM-2B-F02 | 既存の統合記録を参照。README は Rust Core と開発段階を記述し、配布採用を主張していない。G5b の Phase 3 独立処置と凍結 verifier 同一性を確認。 | このフェーズで新しい closure や仕様承認は付与しない。 |
