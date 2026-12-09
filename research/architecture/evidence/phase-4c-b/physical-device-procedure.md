# Q22 物理端末での再測定

## 準備

Owner の端末で private prototype を利用する。通常 Wasm をロックからビルドし、11,803 bytes と SHA-256 `867f4ada6d0375e39273066a11ab5595401684fd61043ecda621fdc8bf535683` を確認する。[ビルド](reproduce.md)

```sh
node packages/web/test/browser/performance/run.mjs serve 3000
```

同じ端末の native Chromium、Firefox、macOS Safari で、表示された loopback URL を開く。実機 iPhone/iPad で試す場合は、計測環境内の信頼済み HTTPS origin から同じローカルサーバーへ接続する。端末がその TLS 証明書を信頼し、ブラウザが secure context として認識することを確認する。TLS とブラウザが異なる試行は別の環境として記録する。物理的な DPR 1 の設定、またはその代替と、高 DPR の別設定を各行に記録する。CSS 48×48 px の実表示、zoom、OS/browser の製品名と版、モデル、GPU/画面 Hz、電源・省電力、前景状態、OS の motion/forced-colors、ネットワーク経路を台帳に記載する。

## 試行

1. 各ブラウザの cold は新規 profile または空の独立テスト profile で開始する。ローカルページの `n=1` を `8` または `32` に変え、テキスト対照は `auto=text&n=0` にする。同一端末の対照と対象の順は交替する。配信条件（identity/gzip/Brotli など）を変える場合は別の対で扱う。DevTools の Network を使用した試行では、その状態を両側で合わせ、`/svg` の body encoding、cache policy、HTTP Resource Timing と実際の配信バイトを保存する。
2. 各台数で同じアプリ状態を使う。初回非空白を観測し、入力欄で `a`、`b`、`c` をタイプし、それぞれの後で Complete を押す。結果領域の文字が表示されたことを録画で確認する。**Download observations** で、要求、遅延、fetch/digest/compile/instance、SVG 提出、入力イベント・DOM commit、フレーム wake 間隔の JSON を保存する。
3. 同じページで同じ workload を選び **Start or remount** を押す。既にロード済みの evaluator と同じセッションでの warm remount を取得する。配置と操作列を変えずに JSON と録画を保存する。OS の reduced motion を有効にした静止、zero-gap、inactive、Pause、Hide、Destroy を確認する。別タブへ移動して document が hidden になった場合の抑制・復帰も記録する。
4. 画面の記録では、最後の空白フレームと初回非空白フレームをそれぞれ特定する。ブラウザ内の動画・スクリーンショット・パフォーマンストレースは合成側の情報として保存する。物理画面の提示は、外部カメラ等で端末の画面と操作の参照を同時に撮影して別に記録する。カメラの fps、撮影方式、露光、接触やクリック時点の根拠、ページ時刻と映像の対応誤差を添える。時計を対応付けられない場合、映像側の区間とページ側の時系列を別々に提示する。
5. エンジンと端末の各組合せで、採用した試行件数、除外の根拠、中央値、分散の指標、最初と最後の画像の区間を集計する。試験数を増減する条件を開始前に決める。冷起動と配信の比較をレビューした後、Owner が配布方式と必要な物理的サポート範囲を決める。現時点で製品性能の数値予算は採択されていない。

| 保存項目 | 記録する値 |
| --- | --- |
| 実験 ID と時間 | 端末名、ブラウザ版、OS、日付、試行順、cold/warm |
| 入力と表示 | 実寸 CSS box と DPR、要求、SVG DOM 提出、空白→非空白の映像フレーム範囲、入力文字とボタン結果 |
| 資源と環境 | Wasm digest、配信ヘッダと転送量、CPU 情報、GPU 情報、電力や画面設定、motion、visibility |
| 測定の不確かさ | 時計・映像の対応、取得分解能、バックグラウンド、到達できなかった端末条件 |
