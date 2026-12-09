# Phase 4C-B 所見と未完の観測

## 観測された支配的な処理

32 枠の診断では、幾何・JSON 作成、SVG stage の decode と path 文字列化、同期 SVG publish の合計が、各エンジンで Wasm 呼出しと結果の binding copy より大きかった。最大 24 面の path を各インスタンスが同期更新する実行経路に対応する。Chromium の最小計測では、renderer の task、style 再計算、layout も台数とともに増えた。再現を優先するなら、実機でこれらの区間を同じ workload で確認する。変更を検討する際は、SVG の prepare/stage/publish と style/layout を先に調べる。Wasm 数学の変更を優先する根拠は得られていない。[フレーム内訳と負荷](report.md#c-実-svg-のフレーム処理)

cold は app JS と評価器 JS の import、fetch、digest、compile、instantiate、bind を含む。実験の Host 遅延 80 ms が両側に入る。配信圧縮と初回描画に関する端末上の比較は未確認で、loopback の値から配布方式を採択する根拠は得られない。[サイズと起動](report.md#a-プロトタイプの配信グラフ)

試験の録画区間はヘッドレス PNG の二つの取得を境界としており、取り込んだ画像の取得幅を伴う。Chromium と WebKit/Firefox でタイマー粒度と利用できる instrumentation が異なる。短い個別 CPU 区間、少数窓の入力上位分位、GPU 提示、OS 由来の scheduling jitter の原因は未確定。静止・非アクティブに recurring Host frame がないことは追跡したが、GC、ドライバ、プロセスメモリの長期挙動は別途検証が必要になる。

## 残存記録

| 項目 | 状態 | 残る条件 |
| --- | --- | --- |
| Q22 | **NOT VERIFIED**。ソフトウェア側の観測を収録 | 物理端末の native Chromium、Firefox、Safari で cold/warm、実画面での初回 SVG と入力結果、DPR・電源等を記録する。 |
| LM-2A-F01 | **OPEN** | 物理端末で同条件の cold-start と配信を比較し、Owner が delivery を決定する。 |
| Q02 | **NOT RUN** | 指定された位相・入力・丸め・無効負対照の統合した Wasm→SVG 数値、余裕、インク。 |
| Q03 | **NOT RUN** | 最初の分離、極小分離、接近・離脱の全指定状態での ray とマスク、実機の AA。 |
| Q04 | **NOT VERIFIED** | native zoom／モニター変更と同一実環境中の DPR 遷移。 |
| Q05 | **NOT RUN** | 明暗・実高コントラスト背景と実寸、ラベルを伏せた見え方比較と Owner 受入。 |
| Q13 | **NOT RUN** | 全状態の実ブラウザ slot/root 消失とイベントなしの同期 destroy。 |
| Q18 | **NOT VERIFIED** | 実際の AT 発話、実強制色、操作と視認。 |

[4C-A の条項・証拠](../phase-4c-a/coverage.md) · [4C-A 残存所見](../phase-4c-a/findings.md) · [物理端末手順](physical-device-procedure.md)
