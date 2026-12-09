# 再現手順

リポジトリの root から実行する。既存 CI workflow は従来の core/web チェックを実行する。今回追加した統合ランナーは明示実行する。

```sh
git show -s --format='%H %T %P' HEAD
rustc -vV
cargo -vV
rustup target add wasm32-unknown-unknown
npm --prefix packages/web ci
npm --prefix packages/web run typecheck
npm --prefix packages/web run lint
npm --prefix packages/web test
cargo build --release --locked --target wasm32-unknown-unknown \
  --manifest-path packages/web/experiments/wasm/Cargo.toml --target-dir target/web-wasm
wasm=target/web-wasm/wasm32-unknown-unknown/release/loadometry_web_experiment.wasm
wc -c "$wasm"
sha256sum "$wasm"
npm --prefix packages/web exec -- playwright install chromium webkit firefox
npm --prefix packages/web run test:browser
LOADOMETRY_4CA_TRACE=1 npm --prefix packages/web run test:browser:realm
LOADOMETRY_4CA_CAPTURE=/tmp/loadometry-4ca-captures \
  node packages/web/test/browser/integrated-qualification.mjs
sha256sum -c docs/architecture/evidence/phase-4c-a/SHA256SUMS
```

この環境では Playwright の最初の CDN 経路が HTTP 403 を返した。Chrome for Testing の [公式 Chrome Headless Shell 145.0.7632.6](https://storage.googleapis.com/chrome-for-testing-public/145.0.7632.6/linux64/chrome-headless-shell-linux64.zip)、Playwright 提供の同じ [WebKit ビルド 2248](https://playwright.download.prss.microsoft.com/dbazure/download/playwright/builds/webkit/2248/webkit-debian-13.zip)、[Firefox ビルド 1509](https://playwright.download.prss.microsoft.com/dbazure/download/playwright/builds/firefox/1509/firefox-debian-13.zip) を使用した。WebKit WPE の `libwoff1` は [Debian の libwoff1 1.0.2-2+b2](https://deb.debian.org/debian/pool/main/w/woff2/libwoff1_1.0.2-2+b2_amd64.deb) を一時領域に展開し、MiniBrowser の `sys/lib` から解決した。ライブラリのシステムインストールは不要だった。カスタム配備で再現する場合は `CHROMIUM_PATH` と `WEBKIT_PATH` に実行ファイルと `pw_run.sh`、`PLAYWRIGHT_BROWSERS_PATH` に `firefox-1509/firefox` を含むディレクトリを指定する。アーカイブの実ハッシュは [browser-inputs.sha256](raw/browser-inputs.sha256) に記録した。

追加試験はローカル HTTP の Owner 管理フィクスチャを開く。アプリのテスト用ハンドルは置換したアプリモジュール内に限り、通常の app module が import される前の bootstrap と enrollment は保持する。現行の SVG を閉じたまま allocation 時の WeakMap を用いて観測する。時計・資源の注入には既存の `svg-control.ts` を使う。CI の実行範囲には変更を加えない。

各 `integrated-*.jsonl.gz` はランナー stdout 全体の gzip、`*-observations.jsonl` は Q14 の周期行を外した閲覧用の同じ観測。R3 のテストは `LOADOMETRY_4CA_TRACE=1` で検証した MutationObserver データを出力する。PNG は実ブラウザの headless キャプチャ。フレームの物理表示時刻の測定には用いない。
