# Architecture source provenance and evidence

The Phase 2E candidate uses the eight design documents pinned by the execution contract. The archived sources retain their original identities. The installed records reflect YT-TechDev's adoption decision and the B-min sequencing rule. [Adoption and development gates](../adoption-and-development-gates.md)

## Verified archives

| Archive | Container and member | SHA-256 |
| --- | --- | --- |
| Loadometry-Phase-2E-Inputs-reupload.zip | Original Phase 2E bundle, reattached filename | `9bd138baa0c8ea559737fe39d67ea260040402a821cdaf9a15054f2c96d22199` |
| Loadometry-Phase-2D-R2-Inputs.zip | Loadometry-Phase-2E-Inputs-reupload.zip · `sources/Loadometry-Phase-2D-R2-Inputs.zip` | `1e153d6745db2955b9821ad5fe68ce4ee526181f332ea65e80f6ef0ffaa367df` |
| Loadometry-Phase-2D-R2.zip | Loadometry-Phase-2E-Inputs-reupload.zip · `sources/Loadometry-Phase-2D-R2.zip` | `b84015b505594c82201efbdc519633a1bfaf63d40d1bc5f09440980170736f2e` |
| Loadometry-Phase-2D-R1-Inputs.zip | Loadometry-Phase-2D-R2-Inputs.zip · `baseline/Loadometry-Phase-2D-R1-Inputs.zip` | `d420023ea856a964c8388f3bb8e6298d28db76c31a3fd90461e94aef4f04079b` |
| Loadometry-Phase-2D-R1.zip | Loadometry-Phase-2D-R2-Inputs.zip · `candidate/Loadometry-Phase-2D-R1.zip` | `d4f85d3d68d1b677203f0833a25e70f6bdedafc2e8f5751bcc24a78e885eda37` |
| Loadometry-Phase-2D-Audit-Inputs.zip | Loadometry-Phase-2D-R1-Inputs.zip · `baseline/Loadometry-Phase-2D-Audit-Inputs.zip` | `fb328fdac426c3f5af73c9baf78d2364d5fb46f262aff489393f5ba7b12c7645` |
| loadometry-poc.zip | Loadometry-Phase-2D-Audit-Inputs.zip · `phase-1/loadometry-poc.zip` | `cfe2b093865dc6c26ef99f931f6b482fc28861b5ffd6085690d773d839af1f6c` |
| Loadometry-Phase-2C.zip | Loadometry-Phase-2D-Audit-Inputs.zip · `phase-2C/Loadometry-Phase-2C.zip` | `97f323d10dcfa2a3c8422c84f55e8e30c1da9c771d83f47fe62fc1aa14c28927` |

The execution contract's pins, supplied manifests, member CRCs, path safety, uniqueness and bounded expansion were verified before use. The Phase 2C ZIP has a covering entry in the audit-input manifest. Its container digest and member CRCs were checked.

## Accepted design digests

| Installed design | Original archive and member | Source SHA-256 | Installed SHA-256 |
| --- | --- | --- | --- |
| [ADR-0001-product-scope-and-engine-principles.md](../ADR-0001-product-scope-and-engine-principles.md) | Loadometry-Phase-2D-Audit-Inputs.zip · `phase-2A/ADR-0001-product-scope-and-engine-principles.md` | `867671acbcd6b713892d69d945ee33bca3c9a38296cd5c9abb3f36d70ff67b81` | `34aa474750c8957048f64f42cce81c2694ad2bd58a4d02ca4d3980e87affd29e` |
| [ADR-0002-platform-independent-rust-core.md](../ADR-0002-platform-independent-rust-core.md) | Loadometry-Phase-2D-Audit-Inputs.zip · `phase-2A/ADR-0002-platform-independent-rust-core.md` | `dde346f0bdf6a2b3f5bfd3222b164815730c2ea952b75b012dce587a3b947d65` | `8f6af3d6141ea6ed085d50ec6bf6b51c28996816af533e44c83061b3e14e28d1` |
| [ADR-0003-numerical-precision-and-mathematical-conventions.md](../ADR-0003-numerical-precision-and-mathematical-conventions.md) | Loadometry-Phase-2D-R1.zip · `revised/ADR-0003-numerical-precision-and-mathematical-conventions.md` | `4115b5b6806d3c3a38049605a721500834d80416363dce98a2244be1aec2b68a` | `1d8f1a74a5702b0a75e463eb9b077c8f5d6e5a25e5474da060b7ccf6aaf0355c` |
| [ADR-0004-time-playback-and-easing-semantics.md](../ADR-0004-time-playback-and-easing-semantics.md) | Loadometry-Phase-2D-Audit-Inputs.zip · `phase-2B/ADR-0004-time-playback-and-easing-semantics.md` | `36a9e8d9e1a1efa476620f43955dda5e26a8531ed1a28820d640d68b57cde294` | `8c813ca7c864d781ee5b94c8b94938e4b41c05055d003a9bb5b6c402d5e219d9` |
| [ADR-0005-host-and-rendering-boundaries.md](../ADR-0005-host-and-rendering-boundaries.md) | Loadometry-Phase-2D-R1.zip · `revised/ADR-0005-host-and-rendering-boundaries.md` | `17e30ea7efd01e2a7739c3d7b3069ab4010667adfbc8998a550abaf0eb79ee72` | `3c9161c3ed308f3429c37b97ba65672137a17cd4bdf1381ec96e1abe175ea2a4` |
| [mathematical-motion-semantics.md](../mathematical-motion-semantics.md) | Loadometry-Phase-2D-R1.zip · `revised/mathematical-motion-semantics.md` | `efa7fa6dc422287d899d5833ddbcebf7f32117b467f30baa69a6dd259be7539b` | `c9a9d6d505a2413c1b604e34c34524d85cf1435bec4e08b78f8803f9dc33e89f` |
| [host-rendering-semantics.md](../host-rendering-semantics.md) | Loadometry-Phase-2D-R1.zip · `revised/host-rendering-semantics.md` | `69abd345d3412eb302358c8645871231828ea2045dc40c83ea505d9b0444d9e6` | `83385813603a21ce7b30ecce368be987564ffbfe3a7e456972c8ea6a6827e6af` |
| [host-rendering-qualification-plan.md](../host-rendering-qualification-plan.md) | Loadometry-Phase-2D-R1.zip · `revised/host-rendering-qualification-plan.md` | `b5470b736c3463f2debd51d8905e4ad6fa472f3f86abc8d971709211d73c567f` | `e5a38c58d63dc9f6b2ee851261b6260454b72ecc118fa0b4cfa9fdd30148facb` |

## Historical evidence in Git

The [Phase 2B packet](legacy-proposal.1/README.md) retains its original summary, ADR references and fixture files together for G5a. The original summary is in Japanese. The [Phase 2D audit](phase-2d/independent-architecture-audit.md) records the Phase 0 dispositions. The [R1 remediation report](phase-2d-r1/remediation-report.md) and [R2 independent audit](phase-2d-r2/independent-differential-audit.md) document their respective design checks.

| Installed evidence | Original archive and member | Source SHA-256 | Installed SHA-256 |
| --- | --- | --- | --- |
| [legacy-proposal.1/ADR-0003-numerical-precision-and-mathematical-conventions.md](legacy-proposal.1/ADR-0003-numerical-precision-and-mathematical-conventions.md) | Loadometry-Phase-2D-Audit-Inputs.zip · `phase-2B/ADR-0003-numerical-precision-and-mathematical-conventions.md` | `adbc7751b60adeba1e7f23fc13d4c066769f2d58098f46651b5df011f7a6d6db` | Same |
| [legacy-proposal.1/ADR-0004-time-playback-and-easing-semantics.md](legacy-proposal.1/ADR-0004-time-playback-and-easing-semantics.md) | Loadometry-Phase-2D-Audit-Inputs.zip · `phase-2B/ADR-0004-time-playback-and-easing-semantics.md` | `36a9e8d9e1a1efa476620f43955dda5e26a8531ed1a28820d640d68b57cde294` | Same |
| [legacy-proposal.1/generate_vectors.py](legacy-proposal.1/generate_vectors.py) | Loadometry-Phase-2D-Audit-Inputs.zip · `phase-2B/generate_vectors.py` | `58902ac92a349cb026c07933e38b8b21b09820055c3c719f2e7c8186ecb5998e` | Same |
| [legacy-proposal.1/mathematical-motion-semantics.md](legacy-proposal.1/mathematical-motion-semantics.md) | Loadometry-Phase-2D-Audit-Inputs.zip · `phase-2B/mathematical-motion-semantics.md` | `77a605ad0abc1c13c79a39877eba25711d92337a322fa948a17f97a3c9a7d8f5` | Same |
| [legacy-proposal.1/mathematical-test-vectors.json](legacy-proposal.1/mathematical-test-vectors.json) | Loadometry-Phase-2D-Audit-Inputs.zip · `phase-2B/mathematical-test-vectors.json` | `cd6b9f53c442a5b0a8d63508de758130a44439e7b42f060f055a75f5aa5aa8ad` | Same |
| [legacy-proposal.1/summary.md](legacy-proposal.1/summary.md) | Loadometry-Phase-2D-Audit-Inputs.zip · `phase-2B/summary.md` | `c4ab7dbcbd3f303e0207a9365f756a38e330334515cd5cb66ac5e8dd6b61b8c8` | Same |
| [legacy-proposal.1/verify_vectors.py](legacy-proposal.1/verify_vectors.py) | Loadometry-Phase-2D-Audit-Inputs.zip · `phase-2B/verify_vectors.py` | `2febbdedac917b0be206dc33a2cf62e20c247fce331926014f9ea5055ab9cc13` | Same |
| [phase-2d/independent-architecture-audit.md](phase-2d/independent-architecture-audit.md) | Loadometry-Phase-2D-R1-Inputs.zip · `phase-2D/independent-architecture-audit.md` | `e66fb0db8b43e52cfaf2e0ef22411756204e4f1738267defbc6230d2bb73716f` | Same |
| [phase-2d-r1/remediation-report.md](phase-2d-r1/remediation-report.md) | Loadometry-Phase-2D-R1.zip · `remediation-report.md` | `122519521048106942f1d95d211486cb6dd7810bdabcd3d2621d798b825ba222` | `36295849ddee5e44dfb972552c6de30f130d1bb93058a4feb300a96cc9b796c8` |
| [phase-2d-r1/findings-disposition.md](phase-2d-r1/findings-disposition.md) | Loadometry-Phase-2D-R1.zip · `findings-disposition.md` | `4a11e37519883b2de52bd09ce241bb0e85de2e2ed27fc617c21d26fb694d1ffa` | Same |
| [phase-2d-r1/evidence/reentry-traces.md](phase-2d-r1/evidence/reentry-traces.md) | Loadometry-Phase-2D-R1.zip · `evidence/reentry-traces.md` | `b64142ed8e36955af2ae02790ae3dbaaf784f1c99b973d9f004d36aa608db10d` | Same |
| [phase-2d-r1/evidence/verification.log](phase-2d-r1/evidence/verification.log) | Loadometry-Phase-2D-R1.zip · `evidence/verification.log` | `2345065c9d30553a23413dbced3ba4d8f68e122d0982fbf06d55b5de758aebd8` | `e48ebf72f4be3a1c0a3a5f341738184effdf8ffaf4fa05ed406a24d5e7f5e402` |
| [phase-2d-r2/independent-differential-audit.md](phase-2d-r2/independent-differential-audit.md) | Loadometry-Phase-2D-R2.zip · `independent-differential-audit.md` | `e2cd7a3b176ccdf0a20ea2c48456a7568b85e84f64be793c4ae52738d00bad7d` | Same |
| [phase-2d-r2/findings-register.md](phase-2d-r2/findings-register.md) | Loadometry-Phase-2D-R2.zip · `findings-register.md` | `3809b8a0204738189cfc934c5be519a6dbdb992a23d492b5c9b0a524ae530376` | Same |
| [phase-2d-r2/independent-checks.log](phase-2d-r2/independent-checks.log) | Loadometry-Phase-2D-R2.zip · `independent-checks.log` | `3bfe00c9fd87ecb29b45e8bd45774cdf78aeb1141c5edda3d35161286439cd8b` | Same |
| [phase-2d-r2/integrity.log](phase-2d-r2/integrity.log) | Loadometry-Phase-2D-R2.zip · `integrity.log` | `90c04d603dbf0bbc92a76d2ec72e20fcc23b9bfd79bce1f1fed8758e5648f9a9` | Same |
| [phase-2d-r2/r1-supplementary.log](phase-2d-r2/r1-supplementary.log) | Loadometry-Phase-2D-R2.zip · `r1-supplementary.log` | `08332bcdd29725e7a58629591b0e8fdaf109ef639580ddc3afdabe25222e2103` | `9c57332f1e58d758bcf425b4b960ef4f41be00a167135ed53564eea8f349f347` |
| [phase-2d-r2/repository-read.log](phase-2d-r2/repository-read.log) | Loadometry-Phase-2D-R2.zip · `repository-read.log` | `643bb5288675ceb1dd1aad1f3c2aa25ff4fc2c7396c01fbb0d5872465e7456ae` | Same |

The two R1 report links to material outside Git now lead to the original member paths and hashes below. The R1 supplementary verification log and R2 replay log each drop line-end padding from 16 lines. Original logs and reports remain in the pinned archives.

## Historical evidence outside Git

The complete input archives and manifests remain outside the repository. Selected text and fixture files are listed above. The following archives preserve the rest of the historical evidence at the paths recorded in the supplied manifests.

| Archive | Evidence kept outside Git |
| --- | --- |
| Loadometry-Phase-2E-Inputs-reupload.zip | The execution contract and top-level manifest. |
| Loadometry-Phase-2D-R2-Inputs.zip | The input manifest and nested ZIP files. |
| Loadometry-Phase-2D-Audit-Inputs.zip | The Phase 0 independent review, Phase 1 report, PoC source/builds, benchmarks and screenshots, Phase 1-R1 physical records, Phase 2A summary and Phase 2C ZIP. |
| Loadometry-Phase-2D-R1-Inputs.zip | The original Phase 2D findings register, summary, verification log, recovery instructions and audit scripts. |
| Loadometry-Phase-2D-R1.zip | The original proposed files, upstream patch, artifact identities, summary, recovery instructions, checker and unmodified verification log. |
| Loadometry-Phase-2D-R2.zip | The summary, recovery instructions, verification/replay scripts and unmodified replay log. |

### R1 artifact identities

The pinned `Loadometry-Phase-2D-R1.zip` contains `artifact-identities.md` with SHA-256 `586afb73781f3b3d4b858a7439c32a586fc2a0d670b02eaaaff0813ccb38e4ec`.

### R1 upstream patch

The pinned `Loadometry-Phase-2D-R1.zip` contains `changes.diff` with SHA-256 `118efb4e862341ddfeaa57e5779aeb3385433d12b52602662648a58d3b98ff7b`.

## Bounded adoption and reference diff

The diff records the status, adoption metadata, stale status prose, B-min sequencing note and link-target edits. M, H and Q requirements retain their R2-qualified content.

<details>
<summary>Compare the pinned text with the installed text</summary>

```diff
--- source/ADR-0001-product-scope-and-engine-principles.md
+++ installed/ADR-0001-product-scope-and-engine-principles.md
@@ -3 +3,3 @@
-Status: Proposed
+Status: Accepted
+
+YT-TechDev accepted this design for v0.1.0. [R2-qualified source](evidence/README.md#accepted-design-digests) SHA-256 `867671acbcd6b713892d69d945ee33bca3c9a38296cd5c9abb3f36d70ff67b81`.
@@ -15 +17 @@
-**PROPOSED DECISION.** Build a geometry-based motion engine specialized for loading experiences. Offer a recognizable geometric motif with usable defaults, declarative customization and a framework-independent Web entry point. Preserve a meaningful sequence of spatial poses independently of how a host draws them. “Engine” here means reusable evaluation of geometry and playback. The first milestone can demonstrate that boundary with a single cohesive motif.
+**DECISION.** Build a geometry-based motion engine specialized for loading experiences. Offer a recognizable geometric motif with usable defaults, declarative customization and a framework-independent Web entry point. Preserve a meaningful sequence of spatial poses independently of how a host draws them. “Engine” here means reusable evaluation of geometry and playback. The first milestone can demonstrate that boundary with a single cohesive motif.
@@ -45 +47 @@
-| Direction | Benefit | Reason for the proposed scope |
+| Direction | Benefit | Reason for the adopted scope |
@@ -50 +52 @@
-| Loading lifecycle utility | Helps coordinate delayed indicators and busy states | Moves the center of the product toward application orchestration. It does not deliver the proposed geometric experience. |
+| Loading lifecycle utility | Helps coordinate delayed indicators and busy states | Moves the center of the product toward application orchestration. It does not deliver the selected geometric experience. |
--- source/ADR-0002-platform-independent-rust-core.md
+++ installed/ADR-0002-platform-independent-rust-core.md
@@ -3 +3,3 @@
-Status: Proposed
+Status: Accepted
+
+YT-TechDev accepted this design for v0.1.0. [R2-qualified source](evidence/README.md#accepted-design-digests) SHA-256 `dde346f0bdf6a2b3f5bfd3222b164815730c2ea952b75b012dce587a3b947d65`.
@@ -9 +11 @@
-ADR-0001 proposes a Web-first geometric loading library. A cube separating and reassembling has a meaningful pose before any pixels are drawn. That computation is a plausible unit of reuse in a browser, a future native Rust application or a managed application. The application still knows whether the request behind the loader has finished.
+ADR-0001 defines a Web-first geometric loading library. A cube separating and reassembling has a meaningful pose before any pixels are drawn. That computation is a plausible unit of reuse in a browser, a future native Rust application or a managed application. The application still knows whether the request behind the loader has finished.
@@ -11 +13 @@
-**HUMAN OWNER DIRECTION.** Prefer Rust for reusable computation and TypeScript for the Web host and consumer-facing API. The repository README already describes a Rust- and WebAssembly-powered engine. The initial tree contains no implementation or adopted distribution decision. The README expresses intent. The role of Wasm in a shipped Web package remains **DEFERRED**.
+**HUMAN OWNER DIRECTION.** Prefer Rust for reusable computation and TypeScript for the Web host and consumer-facing API. At the pinned baseline, the repository README described a Rust- and WebAssembly-powered engine. That tree contained no implementation or adopted distribution decision. The README expressed intent. The role of Wasm in a shipped Web package remains **DEFERRED**.
@@ -15 +17 @@
-**PROPOSED DECISION.** Give one platform-independent Rust Core ownership of computational semantics and their Rust implementation. Limit the kernel to computations used by the initial loading motifs. Qualify it with numerical inputs and outputs without creating a browser, graphics context or window. This decision establishes a reusable unit of engineering even if the initial Web package takes a different execution path.
+**DECISION.** Give one platform-independent Rust Core ownership of computational semantics and their Rust implementation. Limit the kernel to computations used by the initial loading motifs. Qualify it with numerical inputs and outputs without creating a browser, graphics context or window. This decision establishes a reusable unit of engineering even if the initial Web package takes a different execution path.
@@ -57 +59 @@
-**Web distribution alternatives under the proposed architecture**
+**Web distribution alternatives under the adopted architecture**
--- source/ADR-0003-numerical-precision-and-mathematical-conventions.md
+++ installed/ADR-0003-numerical-precision-and-mathematical-conventions.md
@@ -3 +3,3 @@
-Status: Proposed
+Status: Accepted
+
+YT-TechDev accepted this design for v0.1.0. [R2-qualified source](evidence/README.md#accepted-design-digests) SHA-256 `4115b5b6806d3c3a38049605a721500834d80416363dce98a2244be1aec2b68a`.
@@ -53 +55 @@
-The Phase 1 source uses a fixed orthonormal view, a half-edge of 0.46, center distances 0.5→1.14, packed f64 vertices and an absolute-plus-relative comparator reused across groups. These are **verified facts about the fixture**. Its 0.08 assembled face gap (2·(0.5−0.46)) differs from the proposed touching rest cubes. Keeping a fine seam is a visual design question for the owner. Its appearance at button size is **not verified**.
+The Phase 1 source uses a fixed orthonormal view, a half-edge of 0.46, center distances 0.5→1.14, packed f64 vertices and an absolute-plus-relative comparator reused across groups. These are **verified facts about the fixture**. Its 0.08 assembled face gap (2·(0.5−0.46)) differs from the adopted touching rest cubes. Keeping a fine seam is a visual design question for the owner. Its appearance at button size is **not verified**.
@@ -55 +57 @@
-The historical proposal.1 fixture corpus exercises signed-zero normalization, subnormal endpoint preservation, invalid unused operands, scale order, point bounds, eight identities and selected corrupt candidate checks. Candidate conformance requires independent exact-predicate checks under proposal.2. The source audit and disposable numerical verification are documented in the historical Phase 2B report (`phase-2B/summary.md` in the audit-input ZIP).
+The historical proposal.1 fixture corpus exercises signed-zero normalization, subnormal endpoint preservation, invalid unused operands, scale order, point bounds, eight identities and selected corrupt candidate checks. Candidate conformance requires independent exact-predicate checks under proposal.2. The source audit and disposable numerical verification are documented in the [historical Phase 2B report](evidence/legacy-proposal.1/summary.md).
--- source/ADR-0004-time-playback-and-easing-semantics.md
+++ installed/ADR-0004-time-playback-and-easing-semantics.md
@@ -3 +3,3 @@
-Status: Proposed
+Status: Accepted
+
+YT-TechDev accepted this design for v0.1.0. [R2-qualified source](evidence/README.md#accepted-design-digests) SHA-256 `36a9e8d9e1a1efa476620f43955dda5e26a8531ed1a28820d640d68b57cde294`.
@@ -32 +34 @@
-| Alternative | Benefit | Reason for the proposed choice |
+| Alternative | Benefit | Reason for the adopted choice |
@@ -52 +54 @@
-At t=9,007,199,254,740,991 and D=3, binary64 division rounds the quotient so naive folding gives 1/2. Exact reduction gives remainder 1 modulo 6 and p=1/3. Both time operands are admissible and exactly representable. The corpus also checks one-tick neighbors of the turn and cycle, repeated and reversed time, two schedules meeting at the same time, non-finite inputs, and equal full poses on opposite legs. See the [test vectors](mathematical-test-vectors.json) and [verification report](summary.md).
+At t=9,007,199,254,740,991 and D=3, binary64 division rounds the quotient so naive folding gives 1/2. Exact reduction gives remainder 1 modulo 6 and p=1/3. Both time operands are admissible and exactly representable. The corpus also checks one-tick neighbors of the turn and cycle, repeated and reversed time, two schedules meeting at the same time, non-finite inputs, and equal full poses on opposite legs. See the [historical test vectors](evidence/legacy-proposal.1/mathematical-test-vectors.json) and [Phase 2B verification report](evidence/legacy-proposal.1/summary.md).
@@ -64 +66 @@
-- Phase 2A ADR-0001, *Product Scope and Engine Principles*, and ADR-0002, *Platform-Independent Rust Core*. Input identities appear in the [report](summary.md).
+- Phase 2A ADR-0001, *Product Scope and Engine Principles*, and ADR-0002, *Platform-Independent Rust Core*. Input identities appear in the [report](evidence/legacy-proposal.1/summary.md).
@@ -66 +68 @@
-- [ADR-0003 — Numerical Precision and Mathematical Conventions](ADR-0003-numerical-precision-and-mathematical-conventions.md) · [Mathematical motion semantics](mathematical-motion-semantics.md)
+- Phase 2B source companions. [Original ADR-0003](evidence/legacy-proposal.1/ADR-0003-numerical-precision-and-mathematical-conventions.md) · [Proposal.1 mathematical motion semantics](evidence/legacy-proposal.1/mathematical-motion-semantics.md)
--- source/ADR-0005-host-and-rendering-boundaries.md
+++ installed/ADR-0005-host-and-rendering-boundaries.md
@@ -3 +3,3 @@
-Status: Proposed
+Status: Accepted
+
+YT-TechDev accepted this design for v0.1.0. [R2-qualified source](evidence/README.md#accepted-design-digests) SHA-256 `17e30ea7efd01e2a7739c3d7b3069ab4010667adfbc8998a550abaf0eb79ee72`.
@@ -9 +11 @@
-The same loading motif should fit a button and a dialog even when both are active, their dimensions differ and either operation can finish mid-frame. The initial motion consists of eight opaque axis-aligned cubes whose centers move in signed octants. This gives the renderer a much smaller problem than arbitrary 3D scene visibility. ADR-0001–0004 and LM-MATH-0.1-proposal.2 supply the working premises. The Owner authorized design against these proposals and retains adoption authority.
+The same loading motif should fit a button and a dialog even when both are active, their dimensions differ and either operation can finish mid-frame. The initial motion consists of eight opaque axis-aligned cubes whose centers move in signed octants. This gives the renderer a much smaller problem than arbitrary 3D scene visibility. ADR-0001–0004 and LM-MATH-0.1-proposal.2 supply the working premises. The Owner commissioned the design and retains authority over subsequent architectural decisions.
@@ -32 +34 @@
-**Projection and fit.** A fixed orthographic view keeps equal-sized cubes equally sized and parallel edges parallel. A perspective view adds camera distance, near-plane handling and changing apparent size during diagonal travel. No current loading requirement pays for this. The proposed eye direction (3,2,4) gives the two side faces different widths and leaves the top visible. A symmetric body-diagonal view makes opposite centers coincide in projection. The PoC's (0.48,0.60,0.64) unit eye is workable but gives more weight to the top face. The selected orientation is a candidate design preference. The fixed maximum envelope is derived from the allowed rounded center magnitude, with outward allowance for vertex construction and checked numerical presentation fit. It keeps the center and apparent cube size stable through both legs. Fitting each pose would enlarge the assembled cube and appear to zoom while the pieces separate. An application can size its slot or supply a bounded inset without changing the motion.
+**Projection and fit.** A fixed orthographic view keeps equal-sized cubes equally sized and parallel edges parallel. A perspective view adds camera distance, near-plane handling and changing apparent size during diagonal travel. No current loading requirement pays for this. The selected eye direction (3,2,4) gives the two side faces different widths and leaves the top visible. A symmetric body-diagonal view makes opposite centers coincide in projection. The PoC's (0.48,0.60,0.64) unit eye is workable but gives more weight to the top face. The selected orientation is a design preference. The fixed maximum envelope is derived from the allowed rounded center magnitude, with outward allowance for vertex construction and checked numerical presentation fit. It keeps the center and apparent cube size stable through both legs. Fitting each pose would enlarge the assembled cube and appear to zoom while the pieces separate. An application can size its slot or supply a bounded inset without changing the motion.
@@ -40 +42 @@
-The comparisons below are engineering judgments unless an observed record is identified. Package size and cold cost for the proposed product are unmeasured.
+The comparisons below are engineering judgments unless an observed record is identified. Package size and cold cost for the planned product are unmeasured.
--- source/mathematical-motion-semantics.md
+++ installed/mathematical-motion-semantics.md
@@ -3 +3 @@
-Status: Proposed
+Status: Accepted
@@ -5 +5,3 @@
-Specification identity: LM-MATH-0.1-proposal.2 · v0.1.0 design candidate
+YT-TechDev accepted this design for v0.1.0. [R2-qualified source](evidence/README.md#accepted-design-digests) SHA-256 `efa7fa6dc422287d899d5833ddbcebf7f32117b467f30baa69a6dd259be7539b`.
+
+Specification identity: LM-MATH-0.1-proposal.2 · v0.1.0
@@ -108 +110 @@
-Arbitrary pivots, matrices, non-uniform or animated scale, rotation conventions, transform hierarchies, animation graphs, unrestricted coordinate magnitudes, one-sided sine variants, overshoot, springs, custom curves and blending need separate use cases. The eight sign triples describe geometric identity only. Tessellation, projected coordinates, camera, buffer order, memory layout, timing API, scheduling and Wasm delivery are outside this proposal.
+Arbitrary pivots, matrices, non-uniform or animated scale, rotation conventions, transform hierarchies, animation graphs, unrestricted coordinate magnitudes, one-sided sine variants, overshoot, springs, custom curves and blending need separate use cases. The eight sign triples describe geometric identity only. Tessellation, projected coordinates, camera, buffer order, memory layout, timing API, scheduling and Wasm delivery are outside this specification.
--- source/host-rendering-semantics.md
+++ installed/host-rendering-semantics.md
@@ -3 +3,3 @@
-Status: Proposed
+Status: Accepted
+
+YT-TechDev accepted this design for v0.1.0. [R2-qualified source](evidence/README.md#accepted-design-digests) SHA-256 `69abd345d3412eb302358c8645871231828ea2045dc40c83ea505d9b0444d9e6`.
@@ -7 +9 @@
-The H identifiers define observable obligations of this proposed profile. Capitalized MUST identifies a requirement. Suggested implementation mechanisms and symbolic names do not define a public API.
+The H identifiers define observable obligations of this profile. Capitalized MUST identifies a requirement. Suggested implementation mechanisms and symbolic names do not define a public API.
--- source/host-rendering-qualification-plan.md
+++ installed/host-rendering-qualification-plan.md
@@ -3 +3,3 @@
-Status: Proposed
+Status: Accepted
+
+YT-TechDev accepted this qualification plan for future execution. [R2-qualified source](evidence/README.md#accepted-design-digests) SHA-256 `b5470b736c3463f2debd51d8905e4ad6fa472f3f86abc8d971709211d73c567f`.
@@ -5,0 +8,2 @@
+
+Development sequencing follows [B-min](adoption-and-development-gates.md#b-min-development-gates). G5b must pass independent qualification before Phase 3B.
@@ -11 +15 @@
-Record candidate SHA, dependency lock, build flags, evaluator identity, compressed artifacts, OS, device/GPU, native browser/version, power mode, zoom, CSS content size, DPR, effective surface size and capture method. Run native Chromium, Firefox and Safari on named available devices, including a physical DPR-1 or recorded alternative and a high-DPR device. Report unavailable configurations as NOT VERIFIED. Record motion preferences, background and forced-color mode. Use h=.5, g=.75, Linear then EaseInOutSine, D=1,500,000 µs unless a case specifies otherwise. Use independent math examples and exact checks. The current Phase 2B verifier alone cannot establish conformance.
+Record candidate SHA, dependency lock, build flags, evaluator identity, compressed artifacts, OS, device/GPU, native browser/version, power mode, zoom, CSS content size, DPR, effective surface size and capture method. Run native Chromium, Firefox and Safari on named available devices, including a physical DPR-1 or recorded alternative and a high-DPR device. Report unavailable configurations as NOT VERIFIED. Record motion preferences, background and forced-color mode. Use h=.5, g=.75, Linear then EaseInOutSine, D=1,500,000 µs unless a case specifies otherwise. Use independent math examples and exact checks. The historical Phase 2B verifier alone cannot establish conformance.
@@ -13 +17 @@
-Keep an event trace keyed by instance, generation, presentation freshness, resource and operation, with intent, clock, elapsed ticks/direct phase, Core result category, configuration, attempted writes, commit checks, authoritative submission, revocation/detachment, last resource use, release and exact scheduler token ownership. Capture owned nodes, listeners, registrations, timers, pending acquisitions, graphics handles and unresolved releases before and after each sequence. Compare sibling DOM, container style, focus, scroll and operation results with the unmounted baseline. Use controlled re-entrancy inside resize and submit as well as manually delivered late callbacks. Report observed results per case and link raw evidence. A proposed expectation below is not execution evidence.
+Keep an event trace keyed by instance, generation, presentation freshness, resource and operation, with intent, clock, elapsed ticks/direct phase, Core result category, configuration, attempted writes, commit checks, authoritative submission, revocation/detachment, last resource use, release and exact scheduler token ownership. Capture owned nodes, listeners, registrations, timers, pending acquisitions, graphics handles and unresolved releases before and after each sequence. Compare sibling DOM, container style, focus, scroll and operation results with the unmounted baseline. Use controlled re-entrancy inside resize and submit as well as manually delivered late callbacks. Report observed results per case and link raw evidence. The expected outcomes below are criteria for future runs.
@@ -58 +62 @@
-For the deferred host runs, use the [R1–R8 specification traces](../evidence/reentry-traces.md) as expected event order. Observe both individual visible writes and final DOM. Exercise the pre-commit side and post-commit side of the final check, plus an injected write failure. An implementation that invokes a synchronous callback between attached writes must fail qualification. A previously complete presentation may persist only under H-11/H-13. Inspect use counts, original resource identity and timing of cleanup diagnostics on every retirement trace.
+For the deferred host runs, use the [R1–R8 specification traces](evidence/phase-2d-r1/evidence/reentry-traces.md) as expected event order. Observe both individual visible writes and final DOM. Exercise the pre-commit side and post-commit side of the final check, plus an injected write failure. An implementation that invokes a synchronous callback between attached writes must fail qualification. A previously complete presentation may persist only under H-11/H-13. Inspect use counts, original resource identity and timing of cleanup diagnostics on every retirement trace.
@@ -73 +77 @@
-Production Core conformance must exercise M-POSE's hard predicates before comparing tolerances. Include the four known proposal.1 verifier escapes: an incorrect exact-zero playback endpoint, a drifted equal-endpoint vector component, an in-range corrupted center and a point one ULP outside the output domain. The historical 103-vector replay stays fixture evidence. See the [remediation report](../remediation-report.md) for supplementary calculations and the deferred gate.
+Production Core conformance must exercise M-POSE's hard predicates before comparing tolerances. Include the four known proposal.1 verifier escapes: an incorrect exact-zero playback endpoint, a drifted equal-endpoint vector component, an in-range corrupted center and a point one ULP outside the output domain. The historical 103-vector replay stays fixture evidence. See the [remediation report](evidence/phase-2d-r1/remediation-report.md) for supplementary calculations and the deferred gate.
--- source/phase-2d-r1/remediation-report.md
+++ installed/phase-2d-r1/remediation-report.md
@@ -5 +5 @@
-All revised documents retain `Status: Proposed`. See [differential evidence](artifact-identities.md), the [unified diff](changes.diff) and [findings disposition](findings-disposition.md).
+All revised documents retain `Status: Proposed`. See [differential evidence](../README.md#r1-artifact-identities), the [unified diff](../README.md#r1-upstream-patch) and [findings disposition](findings-disposition.md).
```

</details>
