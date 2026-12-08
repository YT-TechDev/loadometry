# 全台数の画像観測の追加手順

基本キャンペーンの画像観測は 1/32 枠で実行した。比較できる画像区間をテキスト対照、1、8、32 枠すべてにそろえるため、画像取得だけの独立した試行群を追加する。基本キャンペーンの最小計測と内訳の集計はそのまま使用する。

予備 1 ブロックと本測定 4 ブロックを各エンジンで実行する。1 ブロックの順は text/1/8/32、逆順、8/32/text/1、逆順。各条件で新しい browser process/profile を開始する。moving の cold と warm の画像を取得し、全枠成立から 400 ms 後に入力とボタンの画像を取得する。テキスト対照にも同じ操作・待ち時間を適用する。初回の空白と、その後の最大 16 回の画像を取得し、空白から非空白に移る区間を保存する。空白しか得られなければ区間を null とする。件数は固定し、アサーション失敗かエンジン別の 300 秒 timeout で当該測定を終了する。別の実行群の値をプールしない。[基本計画](methodology.md)

```sh
q22_visual_out=$(mktemp -d)
for engine in chromium webkit firefox; do
  node packages/web/test/browser/performance/visual-campaign.mjs \
    pilot "$engine" "$q22_visual_out/pilot-$engine.json.gz"
done
for engine in chromium webkit firefox; do
  timeout 300s node packages/web/test/browser/performance/visual-campaign.mjs \
    main "$engine" "$q22_visual_out/visible-$engine.json.gz"
done
```

`trials` 内の `startup.cold` と `startup.warm` の `bracket` は直前の空白取得の開始から最初の非空白取得の終了まで。アプリの `requestAccepted` と同じ時計を使う。`input.typing`、`input.button` の `event.dispatch` は window capture の記録。いずれも実機の発光を測る手順とは独立している。
