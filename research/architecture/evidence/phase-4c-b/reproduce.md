# 再現手順

Draft PR の test-only tree を checkout してリポジトリ root で実行する。基準コードは `a93d34bef7a65d08898527b3eaaefd09e4d225c4` に固定されている。cloud/headless の結果は同じ種別の環境ごとに比較する。

```sh
git show -s --format='%H %T %P' HEAD
git diff --name-status a93d34bef7a65d08898527b3eaaefd09e4d225c4 HEAD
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
printf '%s  %s\n' 867f4ada6d0375e39273066a11ab5595401684fd61043ecda621fdc8bf535683 "$wasm" | sha256sum -c -
npm --prefix packages/web exec -- playwright install chromium webkit firefox
```

本環境では Playwright の Chromium CDN が HTTP 403 を返した。ロックのバージョンに一致する [Chrome Headless Shell 145.0.7632.6](https://storage.googleapis.com/chrome-for-testing-public/145.0.7632.6/linux64/chrome-headless-shell-linux64.zip)、[WebKit 2248 Debian 13](https://playwright.download.prss.microsoft.com/dbazure/download/playwright/builds/webkit/2248/webkit-debian-13.zip)、[Firefox 1509 Debian 13](https://playwright.download.prss.microsoft.com/dbazure/download/playwright/builds/firefox/1509/firefox-debian-13.zip) を使用した。WebKit WPE には [libwoff1](https://deb.debian.org/debian/pool/main/w/woff2/libwoff1_1.0.2-2+b2_amd64.deb) を一時展開し、`minibrowser-wpe/sys/lib/` に `libwoff*.so.1*` を配置した。該当アーカイブを `chromium.zip`、`webkit-ms.zip`、`firefox-ms.zip`、`libwoff.deb` としたときの digest を保存した。Chromium の `chrome-headless-shell` と WebKit の `pw_run.sh` を `CHROMIUM_PATH`、`WEBKIT_PATH` に指定し、展開先 `firefox-1509/firefox` の親を `PLAYWRIGHT_BROWSERS_PATH` に指定した。[アーカイブ digest](raw/browser-inputs.sha256)

```sh
runner=packages/web/test/browser/performance/run.mjs
q22_out=$(mktemp -d)
for engine in chromium webkit firefox; do
  node "$runner" pilot "$engine" "$q22_out/pilot-$engine.json.gz"
done
for engine in chromium webkit firefox; do
  timeout 420s node "$runner" main "$engine" "$q22_out/$engine.json.gz"
done
python3 -B packages/web/test/browser/performance/summarize.py \
  "$q22_out/chromium.json.gz" "$q22_out/webkit.json.gz" "$q22_out/firefox.json.gz"
sha256sum -c docs/architecture/evidence/phase-4c-b/SHA256SUMS
```

`raw/chromium.json.gz`、`raw/webkit.json.gz`、`raw/firefox.json.gz` に独立試行と時系列を保存した。gzip 展開で JSON、各行の `block` が対を識別する。窓の `frames` は [native stamp, JavaScript entry]、内訳の `callbacks` は [native stamp, entry, end]。単位は ms。app の `marks` は複数枠の提出時刻を昇順に保持する。`transfers` の `requests` はサーバー側の符号化と Content-Length、`entries` はブラウザの Resource Timing。`pilot-*.json.gz` は採択前の計測器確認用で、主試行分布に含めない。主要 JSON にはフォーマット番号と実行時の起動・完了時刻を含む。

R3/標準ブラウザ回帰は既存の手順で実行する。

```sh
cargo build --release --locked --target wasm32-unknown-unknown \
  --manifest-path packages/web/experiments/wasm/Cargo.toml --target-dir target/web-wasm-conformance --features conformance
npm --prefix packages/web run test:browser
npm --prefix packages/web run test:browser:realm
node packages/web/test/browser/integrated-qualification.mjs
```

[Phase 4C-A の機能測定手順](../phase-4c-a/reproduce.md) · [実機手順](physical-device-procedure.md)

全台数の可視入力対照を再現するコマンドと追加 raw のキーは別紙に記載した。追加観測は各エンジン 4 ブロックで、基本画像の 3 組とは独立している。[全台数の追加画像観測](visual-addendum.md)
