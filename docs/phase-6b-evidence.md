# Phase 6B-4 evidence consolidation

**Evidence reconciled with limitations. Production and release remain NOT QUALIFIED.** This record covers the Owner's collected material dated 2026-12-11 JST. The proposed requirement dispositions need Owner review before integration. [Release gate proposal](phase-6c-release-gates.md)

## Provenance and identity

- Repository `YT-TechDev/loadometry` (ID `1485638285`). Verified fixed main `310b9859d8a4ebe4923bfcdeb089e5834b276362`, tree `2c0f1ca8a7fe57fbad5a87573990a4a466d6e98a`. GitHub reports the integrated PR and successful main workflow at that commit. [PR #22](https://github.com/YT-TechDev/loadometry/pull/22) · [Main CI 48613374550](https://github.com/YT-TechDev/loadometry/actions/runs/48613374550)
- Owner-supplied `Loadometry-Phase-6B-4-Evidence.zip` has SHA-256 `4b3baa82a36e6ca458a031ccc8107d72800c5b872505ff05ac5d3688b8ddb684`. All 34 payloads (the narrative, 30 images and three fixture snapshots) match the internal `SHA256SUMS`, with complete coverage and no duplicate paths. The manifest itself has SHA-256 `6cc0b1ff85caebef3fb5c887e91383096bfc5857f2b5ab84b07cac8fa7dc8bce`. Raw files stay with the Owner. [Payload hashes](#archive-payload-hashes)
- The fixture snapshots all report `loadometry@0.1.0-dev.0` built from `43c9f518d02ce4f343bc6155cc9824203face6d4`, tree `8da2eae4e996cc2bd82b4b87a0634b7b4c1459af`, with the same four hashes as the pinned artifact record. Phase 6A recorded local reproduction of those hashes and verified the locally served runtime. The Owner's summary of 6A-S also reports four matches and a matching decoded HTTPS ESM response. The full 6A-S report is unavailable here. The fixture hashes are declared metadata. Independent rehashing of the remote response and final release artifact belongs to Phase 6C, where applicable. [Fixed artifact record](../examples/playground/artifact.json) · [Phase 6A software record](../research/evidence/phase-6a/README.md)

| Fixed Phase 5E artifact | Expected SHA-256 |
| --- | --- |
| Wasm | `74fca170c0291bc7cc01231ec30563be173a159f2a58fbe0bc2503f0f4b4c4b6` |
| ESM | `00f9b890098aabdcc343b1046c1c3cef6702ee714d7815e78b14d8239f2de1ea` |
| Declarations | `18918726e988fe53c09b178141f5e8a9d7b3f80cae30c3dcddb8951d869d5ea7` |
| Tarball | `d8e2640698ab0b4c70c1c7b4ea8cce729229a5096b9bb4fed3418e1c8d1c2d49` |

## iOS Safari BFCache

**PASS for the three observed functional scenarios.** The three JSON snapshots contain 21, 32 and 42 events with identical prefixes, one surviving document load ID, and DPR 3. Each cycle has persisted `pagehide` and `pageshow`. The workload was Orbit at 128 CSS px. The UA reports `Version/27.2 Mobile/15E148 Safari/604.1` and iPhone OS token `18_7`. Exact device model and installed OS build are unverified.

| Cycle | Reduced motion before departure → after return | Pagehide / pageshow (fixture clock, ms) | Preference event after pageshow | First observed `submitted` after pageshow | Owner observation |
| --- | --- | --- | --- | --- | --- |
| A | Off → on | 108147 / 137646 | +7 ms | +101 ms | Static |
| B | On → off | 362958 / 385575 | +14 ms | +101 ms | Motion resumed |
| C | Off → off | 448742 / 462521 | None observed in the return sequence | +100 ms | Motion continued |

The fixture still reads the previous preference at `pageshow` in A and B. In both cycles the preference change precedes the first logged `submitted` state. Motion outcomes come from the Owner. Immediate preference availability, absence of transient motion, frame-exact BF-1 continuity on iOS and native macOS Safari behavior remain **NOT VERIFIED**. The historic WPE driver's preference-control limitation still applies to that driver. [Phase 5B BFCache record](../research/evidence/phase-5b/README.md#webkit-reduced-motion-re-read-blocked)

The historical Firefox reduced-motion restoration timeout remains unresolved. Two of 18 trials timed out after 10 seconds waiting for persisted `pageshow`. The cause is undetermined and the timeout occurred before a loader assertion. This archive contains zero new Firefox restoration trials. [Phase 5B acceptance](../research/evidence/phase-5b/README.md#acceptance)

## Owner visual and interaction observations

The Owner rated **108 of 108 ordinary configurations good**, with zero marginal or poor ratings. Each of Block, Orbit, Crystal, Helix, Wave and Particle received 18 good ratings across 24, 32, 48, 64, 128 and 256 CSS px on Light, Dark and Neutral backgrounds. The Owner reported rendering all six presets on iPhone and exercising basic touch, ping-pong, repeat, duration and easing. The first iPhone screenshot shows an app-internal browser. Native Safari attribution applies to the later evidence specifically identified as such.

The Owner identified aesthetic refinements for Helix, Wave and Particle. Blinded comparison, quantitative contrast, a full image set, near-contact or special poses, dense marks and axial amplitude-zero Wave remain unverified by this submission. Native forced colors, keyboard coverage in this session and real assistive-technology behavior remain unverified. VoiceOver was deferred by the Owner. [Existing physical procedure](phase-6b-qualification.md#device-procedure)

## Preliminary performance observations

The intended settings were default preset, 64 CSS px, zero delay, 2 s warm-up, 10 s sampling and reduced motion off. The Owner's reports and trial sequence supply settings or counts omitted from some images. Metrics are transcribed from Measure screenshots. Raw timing samples, a matched zero-loader control, cold/warm pairs, CPU/GPU/memory measures, physical presentation and instrumented input were unavailable. Per-run device, browser build and power mode are incomplete. Callback intervals describe browser scheduling. `Submitted` latency is the median time to an observed public state, and completion and destruction are fixture UI observations. Physical FPS, first visible frame, real-network cold start, leak checks and supported instance counts remain unverified. [Measure metric definitions](playground.md#measure-and-export)

### iPhone native Safari (Owner attribution)

All nine observations completed. Long Tasks was unavailable throughout. Callback sample counts were about 600 per 10 s under the observed conditions.

| Preset | Instances | Samples | Median ms | p95 ms | p99 ms | Submitted median ms | Image under `raw/` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Particle | 1 | 600 | 17 | 17 | 17 | 46 | `IMG_6722.png` |
| Particle | 2 | 600 | 17 | 17 | 17 | 40 | `IMG_6723.png` |
| Particle | 4 | 600 | 17 | 17 | 18 | 42 | `IMG_6725.png` |
| Particle | 8 | 600 | 17 | 17 | 17 | 53 | `IMG_6726.png` |
| Particle | 16 | 600 | 17 | 17 | 17 | 69 | `IMG_6727.png` |
| Particle | 32 | 599 | 17 | 17 | 17 | 113.5 | `IMG_6729.png` |
| Block | 1 | 600 | 17 | 17 | 17 | 41 | `IMG_6730.png` |
| Block | 8 | 600 | 17 | 17 | 17 | 58 | `IMG_6731.webp` |
| Block | 32 | 600 | 17 | 17 | 17 | 99 | `IMG_6733.png` |

The separate app-internal Particle ×1 run completed with 300 samples, median 33 ms, p95 34 ms, p99 35 ms and submitted median 39 ms. Long Tasks was unavailable. Its reported UA lacks Safari and Version tokens. Browser and power effects were uncontrolled, so the cause of the different cadence remains undetermined. `IMG_6720.webp` and `IMG_6721.png` are the corresponding source images. The 32-instance workload visuals are `IMG_6728.png` and `IMG_6732.png`.

### Windows Chromium (Owner attribution)

Eight completed and two interrupted attempts. The two completed Particle ×32 observations had p99 of 50.00 and 49.70 ms, versus 17.10 ms at Particle ×16. Block ×32 completed at p99 33.30 ms. The cause of the longer tail remains undetermined. The reported Long Tasks count measures only entries reported by that API.

| Preset | Instances | Samples | Median ms | p95 ms | p99 ms | Submitted median ms | Long Tasks | Outcome | Image under `raw/` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| Block | 1 | 599 | 16.70 | 16.90 | 17.00 | 36.20 | 0 | Complete | `image(10).webp` |
| Block | 8 | 600 | 16.70 | 16.90 | 17.00 | 62.05 | 0 | Complete | `image(20261211-045307).webp` |
| Block | 32 | 342 | 16.70 | 16.80 | 17.20 | 62.90 | 1 | **Interrupted** | `image(20261211-045338).webp` |
| Particle | 1 | 32 | 16.70 | 16.80 | 16.80 | 25.10 | 0 | **Interrupted** | `image(20261211-045403).webp` |
| Particle | 8 | 599 | 16.70 | 16.90 | 17.10 | 34.30 | 0 | Complete | `image(20261211-045439).webp` |
| Particle | 32 | 580 | 16.70 | 16.90 | 50.00 | 68.55 | 0 | Complete | `image(20261211-045506).webp` |
| Block | 32 | 589 | 16.70 | 16.90 | 33.30 | 75.65 | 0 | Complete | `image(20261211-045658).webp` |
| Particle | 1 | 599 | 16.70 | 16.80 | 16.90 | 25.30 | 0 | Complete | `image(20261211-045804).webp` |
| Particle | 16 | 599 | 16.70 | 16.90 | 17.10 | 56.90 | 0 | Complete | `image(20261211-045852).webp` |
| Particle | 32 | 586 | 16.70 | 16.80 | 49.70 | 71.25 | 0 | Complete | `image(20261211-045925).webp` |

### Windows Firefox (Owner attribution, Particle provisional)

All six screenshots show Complete. The Block images report Long Tasks as unavailable. The Particle images report counts and lack per-run UA evidence. Particle browser attribution remains **PROVISIONAL** and the discrepancy remains unexplained. Long Tasks availability alone cannot establish the browser for a trial.

| Preset | Instances | Samples | Median ms | p95 ms | p99 ms | Submitted median ms | Long Tasks | Image under `raw/` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| Block | 1 | 600 | 16.66 | 16.68 | 16.68 | 57.00 | Unavailable | `image(20261211-050247).webp` |
| Block | 8 | 600 | 16.66 | 16.68 | 16.68 | 44.50 | Unavailable | `image(20261211-050404).webp` |
| Block | 32 | 597 | 16.66 | 16.68 | 18.18 | 53.00 | Unavailable | `image(20261211-050456).webp` |
| Particle | 1 | 600 | 16.70 | 16.80 | 17.00 | 36.90 | 0 | `image(20261211-050753).webp` |
| Particle | 8 | 599 | 16.70 | 16.80 | 17.00 | 32.25 | 0 | `image(20261211-050954).webp` |
| Particle | 32 | 582 | 16.70 | 16.90 | 50.00 | 87.95 | 0 | `image(20261211-051026).webp` |

## Strict CSP

The Owner's 6A-S summary reports Cloudflare-injected inline script blocked by the Sites policy. Treat the Sites strict-CSP fixture as **BLOCKED** on that record. The controlled Phase 5B S-1 evidence remains scoped to its tested artifact, engines and host. Phase 6C must reconcile the hosting failure and clean-host evidence with the exact artifact and final claims. [S-1 acceptance](../research/evidence/phase-5b/README.md#acceptance) · [Phase 6C gates](phase-6c-release-gates.md#mandatory-v010-gates)

## Archive payload hashes

These are original archive-relative filenames and SHA-256 digests. The raw images and fixture JSON require separate Owner approval for publication.

```text
f1aebd32b9764ea3954d3a1c61c1cb84fa9b1d5a289ba99ff4800856210fca64  LOADOMETRY-6B-4-EVIDENCE.md
9d25fed93460a2fdfb54a685515d97a62c99bb137cdb1bc4b006682bc385fd7a  raw/IMG_6718.png
e42436a619c0b68fb1e4c7268a85fcf56a16f49be2d74a0ea91eb0741f2b660b  raw/IMG_6720.webp
7b130a49ebe9fa32a09ccdaefe20e1aa2dcfc04f428c9f33d67b5a925d76db16  raw/IMG_6721.png
33789a361cf4cea50e6ba2eea50155e38c52eeaa764232b290e92e26696feac1  raw/IMG_6722.png
df38fae086e0b7f2ecca684e7eff0d1a5202a56a57aa205f3324c056b955c084  raw/IMG_6723.png
6b1e72742854dcc41e5196b17f41490a9a01b0de688a564e245a95ec78e3857f  raw/IMG_6725.png
39b0926dfa223f0ce05d0e21209ffa38f6e6fb9e2b17091f10d1f2f488ea4686  raw/IMG_6726.png
6b707ffcbf64289f45b44cbed6e636f441cb37e0630d162c1e8dfb4b1b9abadb  raw/IMG_6727.png
5f8a7e0af0d5f3af71d072a7e3cfc57d53811286f9ccaf2b538b9d828e1ace1b  raw/IMG_6728.png
7f3f4916f3b575423d206b71bba8ef32b4e637f9ef1a2f6b4f0ce7f3574c1233  raw/IMG_6729.png
94483a81bfd3dc082dbbe80c78369d8cdf1d766dea7b7e6fd0e18f63be7684c1  raw/IMG_6730.png
22138cdffa2a35cb98e96b5709a80fdf94ae59b60f63d78ef6a3a370bf9b03c7  raw/IMG_6731.webp
14808b99e754ea0a4ceb7d9ff8a62a858acc2d64893e0d650fad4e2cad86d490  raw/IMG_6732.png
5f28e5695ecafa7bd3aa9e0c5691551af434f2e1d21a5b7d6206f704beb48ca1  raw/IMG_6733.png
b26b4ec3d76ef979e249cb6531206901c837e6cacc58663b810413a1596ed646  raw/image(10).webp
f64757d5f98138fae633b130bc3c664b1070891afd41b29fef42527476a4f10e  raw/image(20261211-045307).webp
9ea5a6ac9fac9d85e3b85f471edb1f145c149180d6796d5f1cf0051595501e9d  raw/image(20261211-045338).webp
28dd0bd3d4553e204d0e332e17c06ec13f12c7164a96479d0429e8b0f351a1f1  raw/image(20261211-045403).webp
4e34973738e156c495521ad5c6ead45d84f58a1508e66b5aeedc652f3a3c9a62  raw/image(20261211-045439).webp
8eaba3a43bd896f9955b84bf05c32b3e25d446683626775b87e62680850ebdfe  raw/image(20261211-045506).webp
817fcc4e83e78b5c2c59f6986bf6de94b37fc4538875148f23606005aa4b08a8  raw/image(20261211-045658).webp
7907e8bc699cb4bb5c63d877759f51f23215d0b49323883d8fa4e534b64ccb1d  raw/image(20261211-045804).webp
9a424a0d66a2edb7b9cc34713e487067cbbe90fff2a9a13575e42bf2faa8fe3e  raw/image(20261211-045852).webp
ec3a8ecca08d50af7ea593406fbe628e07309f721066914c5c8420d6257aa851  raw/image(20261211-045925).webp
c23db7fa1a7391039cef694397ebbf6f84ec36de55510863fe44bc89f9eabd60  raw/image(20261211-050247).webp
9759b58ac4baad5deea870b8b78eb958b9f409a9b322684fa4581555e58d6d34  raw/image(20261211-050404).webp
0584842ed4a02639cd0a8235306d5dd58a1465c0f73df24b7442fe61a0d86c0e  raw/image(20261211-050456).webp
e4fa61201423f14f30b7a391ed2dcb5560c2bee8e6785e33b0ef420ab986ec7c  raw/image(20261211-050753).webp
867c6e0e7e6f004abed196bd60afd859634c6098ff92fbefef848348a7d36d38  raw/image(20261211-050954).webp
bca3664c9bd0369f9987e0e113c3b2323b020a9a475e16710d349ea9051945ff  raw/image(20261211-051026).webp
cbd2a7ae0da2d34b0df9b36e52e21f0e6527ac64fca89fcefeaeb08c45a5fdda  raw/loadometry-fixture.json
d90feca2d7157b32ecf4ca3df6843aaf3bcf37ba7b658287c66aab62661f9509  raw/loadometry-fixture 2.json
a3bf8b8f0a5f977d353fab34401bcf295ec123a606e6fd1720203340aa26b8b6  raw/loadometry-fixture 3.json
```
