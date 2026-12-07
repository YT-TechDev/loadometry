# Loadometry — Phase 2B Mathematical Foundation Report

## 1. Executive Verdict

**READY WITH NOTES**。同じ設定と経過時刻から、ブラウザなしで8個の立方体の位置を求められる仕様案が整った。103件のベクトルを別計算で照合し、全件が期待どおりだった。新規所見はLOW 1件。組立時に部品が接する設計にしたため、PoCで見えていた継ぎ目を新しい姿勢でも維持できるかは、実寸での確認が残る。

対象はv0.1.0の提案。ADR-0001〜0004の状態はすべて **Proposed**。今回確認した対象は仕様と参照ベクトルで、本番Rust Coreやクロスランタイム実装の適格性は未検証。

## 2. Repository and Input Integrity

**VERIFIED FACT**。GitHubのリポジトリ情報、mainコミット、再帰tree、固定READMEを読み取り専用で確認。対象は公開のYT-TechDev/loadometry、ID 1485638285、既定ブランチmain。HEADは `6f451c1ee857c17e548cdc93bb946bbb9af9688f`、treeは `95f75bee26a8855606b9b1a2e8b9ae4235756992`。いずれも履歴基準と一致。treeは切り詰めなしで、.gitignore、LICENSE、README.mdの3ファイル。仕様原本とPoCはこのtreeの外にある。[固定コミット](https://github.com/YT-TechDev/loadometry/commit/6f451c1ee857c17e548cdc93bb946bbb9af9688f) · [再帰tree](https://api.github.com/repos/YT-TechDev/loadometry/git/trees/95f75bee26a8855606b9b1a2e8b9ae4235756992?recursive=1) · [README](https://github.com/YT-TechDev/loadometry/blob/6f451c1ee857c17e548cdc93bb946bbb9af9688f/README.md)

| 入力原本 | 実測SHA-256 | 照合 |
| --- | --- | --- |
| ADR-0001-product-scope-and-engine-principles.md | `867671acbcd6b713892d69d945ee33bca3c9a38296cd5c9abb3f36d70ff67b81` | 指定値一致、全文確認 |
| ADR-0002-platform-independent-rust-core.md | `dde346f0bdf6a2b3f5bfd3222b164815730c2ea952b75b012dce587a3b947d65` | 指定値一致、全文確認 |
| Phase 2A summary.md | `9f67b0b850503ec081de0e5810060b80c6db04e6d16f8dc4ebdd1e1837239e55` | 全文確認。外部期待ハッシュの指定なし |
| loadometry-phase-1-poc-report(1).md | `3385f4f28bd1499716c2c963f547109a1572beabd248f6e9acad1c3d6ba1b1ae` | Phase 2A報告書の記録と一致 |
| loadometry-poc(1).zip | `cfe2b093865dc6c26ef99f931f6b482fc28861b5ffd6085690d773d839af1f6c` | 指定値一致。内部manifestの105件も全件一致 |

**VERIFIED FACT**。PoCのsrc/math.ts、src/mesh.ts、rust/src/lib.rs、bench/validation.jsを確認。Phase 1の仕様と今回の提案との対応は以下のとおり。

| 観点 | PoCで実際に行っていたこと | 今回の扱い |
| --- | --- | --- |
| 座標 | XYZの符号別に中心を配置し、固定直交基底の3行 (0.8,0,−0.6)、(−0.36,0.8,−0.48)、(0.48,0.6,0.64) で視点変換。タイルごとに平行移動 | 符号に基づく分離だけを継承。視点変換とタイル配置をCore出力から除外 |
| 形状 | 半辺0.46、各中心の軸別距離0.5→1.14。1部品8頂点、24個のf64値 | 中心と半辺を規定。バッファ・部品列順は未決。組立時の隙間を0とする変更を明示 |
| 時間 | 既定片道1500 ms。浮動小数の t/D を周期2で折り畳む。Rust側は商が2⁵³以上になると位相0、TS側は浮動剰余 | 片道の意味を保持。整数µsと正確な剰余を採用し、商の丸めによる位相誤りを防ぐ |
| 曲線・補間 | 反射した引数でsineの多項式を評価し、二乗してEaseInOutSineを近似。補間は a+(b−a)u | 同じ曲線を実数式で定義。近似多項式は指定せず、重要な端点を厳密化 |
| 検証 | 位相・座標・チェックサム等に abs 1e−11 + rel 1e−12 × max を適用。独立式、TS/Wasm間、30/60/120 Hz、1001点の曲線比較、無効入力後の旧バッファを確認するコード | 量ごとの許容差、離散値の厳密一致、失敗時の成功姿勢なしを採用。旧バッファの扱いはホスト側 |

**REPORTED EVIDENCE** は過去の描画・性能観測を指す。今回は描画器・性能スイートを再実行していない。**HUMAN OWNER DIRECTION** はPhase 2Aを作業前提として進む許可。以下の設計選択は **PROPOSED DECISION**、観測や数式からの解釈は **ENGINEERING INFERENCE** として扱う。

## 3. ADR-0003 Decision Summary

右手系で+X右、+Y上、+Zを基準観察者側とし、モチーフ中心を原点とする。単位は無次元。8個の各部品はXYZの符号で識別し、姿勢は共通半辺hと各中心を与える。初期モチーフに必要な変換は、自部品中心を支点とした正の一様スケールと、その後の平行移動。hは再生中一定。σを部品の符号とすると中心は σ·(h+g·u)。隣り合う面の間隔は2g·uとなり、gは各軸への片側の最大移動量を表す。

## 4. ADR-0004 Decision Summary

時刻はホストから渡す経過整数µs。片道Dは1〜2³²−1 µs、時刻tは0〜2⁵³−1 µs。周期は2D。t=Dでは復路が始まり、局所進行度0・折り畳み位相1。t=2Dでは往路が始まり、両方0。曲線は折り畳み後に適用する。Linearは速度が折り返しで反転し、EaseInOutSineは連続時間の式では速度が0で接続する。時刻の再送・巻き戻し・不規則サンプリングが可能。手動位相には方向を割り当てない。

## 5. Mathematical Specification Summary

[数学仕様案](mathematical-motion-semantics.md)は15節・13件の規範IDを持つ。時間と幾何の結合は「入力の検証 → 整数で往復を判定 → 折り畳み位相 → easing → 変位の補間 → 各部品の中心 → 成功姿勢の検証」。直接位相を与えれば時間の計算を省ける。

入力の不正は invalid-input。正当な入力の数学的結果が有限精度の上限を超える場合は unrepresentable-result だが、現行の上限では到達しない。正当な入力から非有限の候補値や部品欠落が生じれば internal-invariant。どれも成功姿勢を返さない。到達不能なエラーを外部入力の期待値とするベクトルは作成していない。

## 6. Numerical Precision and Conformance

| 比較対象 | 提案規則と根拠 |
| --- | --- |
| 離散値・構造 | 部品識別、方向、時刻の境界、失敗分類、個数は厳密一致。有効域も厳密で、許容差を入力検証に使わない |
| 数学的に指定した端点 | 補間両端・同一端点、Linear、sineの0・1/2・1などは厳密。出力ゼロは+0。最小正subnormalも指定端点では保存 |
| 位相・easingの近似値 | 単位区間内で絶対誤差 ≤ 8·2⁻⁵² |
| 論理座標・補間値 | 誤差 ≤ 64·2⁻⁵² + 8·2⁻⁵²·max(実測絶対値,参照絶対値)。ゼロ付近の相殺と有限な評価段数を考慮。合成結果も同じ予算で検査 |
| f32への変換 | 検証済み姿勢を描画側で変換できる。1+2⁻³⁰ がbinary32では1に丸まる例を実際に確認。Coreの評価結果とアップロード後の値は別に照合 |

丸め順序、FMA、超越関数の差を許す。提案値はこの範囲の適合基準であり、全CPUや全libmの実測精度・速度を示す数値ではない。技術的背景は [ECMAScriptのNumber](https://tc39.es/ecma262/multipage/ecmascript-data-types-and-values.html#sec-ecmascript-language-types-number-type) と [Rustのf64](https://doc.rust-lang.org/std/primitive.f64.html) に基づく。

## 7. Test-Vector Corpus and Oracle Method

[JSONコーパス](mathematical-test-vectors.json)にschemaVersion、仕様ID、単位、操作ごとの入力・出力、比較プロファイル、要件参照を収録。非有限の外部入力はオブジェクトでタグ付けした。8個の中心は符号キーの集合なので、シリアライズ順序を固定する必要はない。

| 操作 | 件数 | 主な確認対象 |
| --- | ---: | --- |
| play / samples | 27 / 3 | 境界の前後1 tick、最大時刻・期間、再送・seek、異なる間隔 |
| ease | 20 | 2曲線、厳密端点、中間と内部、対称性・単調性の標本、不正値 |
| lerp / vlerp | 16 / 4 | 浮動小数端点、桁落ち、subnormal・underflow、負正の交差、部分不正 |
| point | 14 | 恒等、平行移動、拡縮、合成順、最小・最大、範囲外 |
| phasePose / timedPose | 9 / 6 | 8中心すべて、往復同一姿勢、ゼロ変位、時刻・幾何の一括評価 |
| faultPose | 4 | 正当な入力の後で非有限中心・範囲外中心・半辺破損・部品欠落を注入 |
| **合計** | **103** | **正常67、不正入力32、候補破損4** |

生成側は整数剰余とFractionを使い、入力binary64を正確な有理数として扱う。sineの参照値は引数を反射し、96桁のDecimalコンテキストでcosine級数から計算。厳密端点と中央は閉形式で扱う。保管時にbinary64へ丸める。別の検算コードは片道ごとの商・余りと偶奇、標準数学関数のsin²、浮動小数の加重補間で各操作を照合した。さらにp=1/4の値を (2−√2)/4 と照合。オラクルはPoC・将来のRust実装から独立している。作成者による検算であり、独立監査を実施したという意味はない。

## 8. Local Verification Results

Python 3.12.16、標準ライブラリのみ。7ファイルを同一ディレクトリに置き、次を実行する。

```sh
python3 verify_vectors.py
```

| 実施した検査 | 結果 |
| --- | --- |
| JSON構文、重複キー・ID、タグのデコード、必須項目、成功と拒否の排他、操作別入力と比較プロファイル | PASS |
| 全参照が仕様に存在し、全規範IDにベクトル参照がある | 13/13 ID。参照網羅は全入力の証明ではない |
| 別計算と全レコードの照合、有限出力・厳密ゼロ、境界・対称性・単調性・時刻履歴・往復同一姿勢 | 103/103 PASS |
| 個別反例 | 長時間の商先行による位相誤り、微小な右端の消失、f32狭化を確認 |
| 生成器を別プロセスで実行し、提出済みJSONとバイト比較 | PASS、SHA-256は§13 |
| 対象外 | 本番実装、異なるCPU・Wasmランタイムでの適合、実寸描画、速度・配布費用はNOT VERIFIED |

## 9. Cross-ADR Consistency Review

2Aの原本2件、今回のADR2件、仕様、ベクトルを用いた限定セルフレビュー。

| 反例・確認軸 | 判定 | 根拠 |
| --- | --- | --- |
| 1. アプリが往路途中で完了 | 整合 | アプリは結果を即提示できる。周期・折返し・成功姿勢に実処理の意味はない |
| 2. 同じ時刻を繰返し評価 | PASS | samples-repeat-seekの同一時刻は巻き戻しを挟んでも一致。前姿勢・積分状態は不要 |
| 3. 折返し直前と直後 | PASS | D=4で3と5のpは3/4。方向は異なり、中央の時刻4は復路・p=1。sineの速度は左右から0へ接続 |
| 4. ホストの描画間隔が異なる | PASS | 同一設定で時刻13に到達する3種類のサンプル列が同じ結果を返す。共有入力は時刻で、フレーム番号は不要 |
| 5. 数値不正 | PASS | 未使用となる端点の∞を含め入力不正を拒否。正当な入力のあとで壊れた候補も拒否。前姿勢の再表示はホスト判断 |
| 6. ブラウザなしで幾何を評価 | PASS（参照計算） | Pythonで8個すべての中心と半辺を検算。スクリーン座標、グラフィックスコンテキスト、時計取得は不要 |
| 7. Core精度から描画精度への変換 | 整合・狭化例PASS | 変換後に微小差が消えても、計算入力・出力の意味を上書きしない |
| 8. 長時間再生 | PASS | t=2⁵³−1、D=3で正しいpは1/3。binary64の商を先に折り畳むと1/2になる |
| 所有権と移植性 | 整合 | Webホストが時刻・領域・縮小動作・寿命を所有。バインディングが値・失敗を変換。レンダラーが投影と資源を所有。Rust/native・Wasm・TSに共通化するのは数式と許容差 |
| スコープと延期項目 | 整合 | 単一モチーフの意味だけを定義。JSONは検証表現。ABI、バッファ、公開API、Wasm配布、描画方式、ネイティブ製品の選定を含まない |
| 新規ADR・仕様・ベクトル | 整合 | 片道の定義、順序、端点、失敗分類、13 IDの参照を照合。2A文書の改訂を要する衝突は検出されず |

**比例性の判断**。1個の半辺と8中心から全頂点が決まるため、行列ライブラリ、階層、クォータニオンは不要。時刻は単一の整数で十分で、履歴、アニメーショングラフ、曲線レジストリ、拡張精度の実行時依存も不要。ABI、構造体の並び、ビット単位の全環境一致は、この意匠や境界を保つ条件に含めない。

## 10. Findings and Unresolved Risks

| ID | 重要度 | 状態・判断への影響 |
| --- | --- | --- |
| LM-2B-F01 | LOW | **新規**。PoCの組立時の幾何学的隙間は0.08、本案は0。従来の画像は新しい組立姿勢の部品識別性を保証しない。24 pxとカード実寸で比較し、必要なら幾何学的な継ぎ目を再検討する。数学的評価や境界設計は進められる |
| LM-2A-F01 | MEDIUM | **継続**。実機で実行したWasmバイト列の同一性と物理端末cold初期費用は未確定 |
| LM-2A-F02 | LOW | **継続**。READMEはWasm配布が確定したように読める。配布方式は未決 |

新規1件、継続2件。正当な入力領域全体の数値精度、実際のRust/TS間の適合、実機描画品質は未検証。検証器は代表例の照合用で、本番の数値実装や任意の破損を発見する汎用検出器ではない。

## 11. Decisions Requiring Human Owner Approval

1. **ADR-0003**。接する8個の立方体、右手系ローカル座標、固定半辺・一様スケール→平行移動、binary64の評価境界と量別許容差を採用するか。組立時の継ぎ目の扱いが視覚上の判断点。
2. **ADR-0004**。整数µs、片道D・往復2D、境界では次の脚の方向、折り畳み後のLinear/EaseInOutSine、独立した位相入力・補間を採用するか。利用者向けの時間単位や表示名は別途選べる。

## 12. Phase 2C Handover

2C開始時にOwnerの採否を確認する。作業前提はこの仕様IDと§13のコーパス。アプリが確保した領域・実進捗・終了意図を受けるホストが経過tickまたは静止位相を供給する。成功時の描画入力は8個のXYZ符号キー、論理中心、共通半辺。失敗時に描画できる新規姿勢はない。画像への投影、サイズ・DPRへのフィット、縮小動作、スケジューリング、破棄、前回成功姿勢の扱いは次の境界設計に残る。

初期の検討例は、片道半分で終了するボタン、サイズの異なる2枠、途中で縮小動作に切り替える表示。実寸比較ではLM-2B-F01を追跡する。Wasm ABI・配布、公開API、性能予算は未決のまま。ここまでが引き継ぎであり、Phase 2Cの設計は未着手。

## 13. Artifact Integrity

成果物の最終ファイルバイトに対するSHA-256。自己参照を避けるため、本報告書自身のSHA-256は納品メッセージに分離した。

| ファイル | SHA-256 |
| --- | --- |
| [ADR-0003-numerical-precision-and-mathematical-conventions.md](ADR-0003-numerical-precision-and-mathematical-conventions.md) | `adbc7751b60adeba1e7f23fc13d4c066769f2d58098f46651b5df011f7a6d6db` |
| [ADR-0004-time-playback-and-easing-semantics.md](ADR-0004-time-playback-and-easing-semantics.md) | `36a9e8d9e1a1efa476620f43955dda5e26a8531ed1a28820d640d68b57cde294` |
| [generate_vectors.py](generate_vectors.py) | `58902ac92a349cb026c07933e38b8b21b09820055c3c719f2e7c8186ecb5998e` |
| [mathematical-motion-semantics.md](mathematical-motion-semantics.md) | `77a605ad0abc1c13c79a39877eba25711d92337a322fa948a17f97a3c9a7d8f5` |
| [mathematical-test-vectors.json](mathematical-test-vectors.json) | `cd6b9f53c442a5b0a8d63508de758130a44439e7b42f060f055a75f5aa5aa8ad` |
| [verify_vectors.py](verify_vectors.py) | `2febbdedac917b0be206dc33a2cf62e20c247fce331926014f9ea5055ab9cc13` |

## 14. Reviewer Comments to the Human Owner

最初に判断したいのは、組立時に「ひとつの立方体」に見せたいか、「8個が組み合わさっている」と読ませたいかです。片道時間と補間の契約はどちらの意匠にも使えます。後者を選ぶ場合だけ、組立時の隙間を幾何に持たせるか、描画上の境界で表すかを実寸比較で決めると、数値仕様への影響を限定できます。
