import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startServer } from "./server.mjs";

const server = await startServer();
try {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  try {
    const page = await browser.newPage();
    await page.goto(`${server.origin}/host`);
    const result = await page.evaluate(async () => {
      const [{ bind, compile }, control] = await Promise.all([
        import("/dist/experiments/wasm.js"),
        import("/dist/experiments/typescript.js"),
      ]);
      const image = await compile("/wasm/ordinary.wasm");
      const instance = await WebAssembly.instantiate(image.module);
      const wasm = bind(instance);
      const motion = { h: 0.5, g: 0.75, duration: 3, curve: "Linear" };
      const maxTicks = Number.MAX_SAFE_INTEGER;
      const maxDuration = 2 ** 32 - 1;
      const timed = (ticks, duration = 3) => ({
        kind: "timed",
        ticks,
        duration,
      });
      const direct = (phase) => ({ kind: "direct", phase });

      // The first eight rows retain the exact audit arguments.
      const invalid = [
        ["negativeTick", motion, timed(-1)],
        ["firstOutOfRangeTick", motion, timed(maxTicks + 1)],
        ["fractionalTick", motion, timed(0.5)],
        ["fractionalDuration", { ...motion, duration: 2.5 }, timed(0, 2.5)],
        ["nonFiniteTick", motion, timed(Infinity)],
        ["wideInvalidTick", motion, timed(2 ** 64)],
        [
          "wideInvalidDuration",
          { ...motion, duration: 2 ** 64 + 4096 },
          timed(0, 2 ** 64 + 4096),
        ],
        ["unknownCurve", { ...motion, curve: "Unknown" }, timed(1)],
        ["unknownDirectCurve", { ...motion, curve: "Unknown" }, direct(0.25)],
        ["tickNaN", motion, timed(NaN)],
        ["tickNegativeInfinity", motion, timed(-Infinity)],
        ["tickVeryLargeFinite", motion, timed(Number.MAX_VALUE)],
        ["tickString", motion, timed("1")],
        ["tickBoolean", motion, timed(true)],
        ["tickBigInt", motion, timed(1n)],
        ["durationZero", motion, timed(0, 0)],
        ["durationNegativeZero", motion, timed(0, -0)],
        ["durationNegative", motion, timed(0, -1)],
        ["firstOutOfRangeDuration", motion, timed(0, maxDuration + 1)],
        ["durationNaN", motion, timed(0, NaN)],
        ["durationPositiveInfinity", motion, timed(0, Infinity)],
        ["durationNegativeInfinity", motion, timed(0, -Infinity)],
        ["durationVeryLargeFinite", motion, timed(0, Number.MAX_VALUE)],
        ["durationString", motion, timed(0, "3")],
        ["phaseBelowZero", motion, direct(-Number.MIN_VALUE)],
        ["phaseAboveOne", motion, direct(1 + Number.EPSILON)],
        ["phaseNaN", motion, direct(NaN)],
        ["phaseInfinity", motion, direct(Infinity)],
        ["phaseString", motion, direct("0")],
        ["phaseNull", motion, direct(null)],
        ["halfEdgeBelowRange", { ...motion, h: 0 }, direct(0)],
        ["halfEdgeAboveRange", { ...motion, h: 1 + Number.EPSILON }, timed(0)],
        ["halfEdgeInfinity", { ...motion, h: Infinity }, direct(0)],
        ["halfEdgeString", { ...motion, h: "0.5" }, direct(0)],
        ["gapNegative", { ...motion, g: -Number.MIN_VALUE }, timed(0)],
        ["gapAboveRange", { ...motion, g: 4 + 4 * Number.EPSILON }, direct(0)],
        ["gapNaN", { ...motion, g: NaN }, direct(0)],
        ["gapBoolean", { ...motion, g: true }, timed(0)],
        ["unknownSample", motion, { ...timed(0), kind: "Unknown" }],
      ];

      // Expected common magnitudes come from M-PLAY's exact endpoints and modulus,
      // and M-EASE's Linear and sine midpoint identities.
      const valid = [
        ["directStartAfterRejection", motion, direct(0), 0.5],
        ["zeroTickMinimumDuration", motion, timed(0, 1), 0.5],
        ["negativeZeroTick", motion, timed(-0, 1), 0.5],
        ["maximumTickMod6IsOne", motion, timed(maxTicks), 0.75],
        ["maximumTickOddAtMinimumDuration", motion, timed(maxTicks, 1), 1.25],
        [
          "turnAtMaximumDuration",
          motion,
          timed(maxDuration, maxDuration),
          1.25,
        ],
        [
          "cycleAtTwiceMaximumDuration",
          motion,
          timed(2 * maxDuration, maxDuration),
          0.5,
        ],
        [
          "sampleDurationControlsPlayback",
          { ...motion, duration: 1 },
          timed(1, 3),
          0.75,
        ],
        ["directNegativeZero", motion, direct(-0), 0.5],
        ["directQuarter", motion, direct(0.25), 0.6875],
        [
          "directSineMidpoint",
          { ...motion, curve: "EaseInOutSine" },
          direct(0.5),
          0.875,
        ],
        ["directEnd", motion, direct(1), 1.25],
        ["directPositiveSubnormal", motion, direct(Number.MIN_VALUE), 0.5],
        ["negativeZeroGap", { ...motion, g: -0 }, timed(3), 0.5],
        [
          "minimumHalfEdgeMaximumGap",
          { ...motion, h: 2 ** -10, g: 4 },
          direct(1),
          4 + 2 ** -10,
        ],
      ];

      const observe = (evaluate, config, sample) => {
        try {
          return evaluate(config, sample);
        } catch (error) {
          return { threw: error.name };
        }
      };

      const paths = [];
      for (const [backend, evaluate] of [
        ["wasm", wasm.evaluate],
        ["typescript", control.evaluate],
      ]) {
        paths.push({
          backend,
          invalid: invalid.map(([name, config, sample]) => ({
            name,
            observed: observe(evaluate, config, sample),
          })),
          valid: valid.map(([name, config, sample, rho]) => ({
            name,
            h: config.h,
            rho,
            observed: observe(evaluate, config, sample),
          })),
        });
      }

      // A separate instrumented binding makes any unexpected dispatch visible.
      const trap = new WebAssembly.RuntimeError("fixture trap");
      const throwTrap = () => {
        throw trap;
      };
      const guarded = bind({
        exports: { ...instance.exports, timed: throwTrap, phase: throwTrap },
      });
      const rejectedBeforeDispatch = invalid.every(([, config, sample]) => {
        const result = observe(guarded.evaluate, config, sample);
        return (
          result.status === "failure" && result.category === "invalid-input"
        );
      });
      const preservesTrap = (evaluate, sample) => {
        try {
          evaluate(motion, sample);
          return false;
        } catch (error) {
          return error === trap;
        }
      };

      return {
        userAgent: navigator.userAgent,
        bytes: image.bytes,
        sha256: image.sha256,
        exports: Object.keys(instance.exports),
        paths,
        rejectedBeforeDispatch,
        wasmTrapEscapes: preservesTrap(guarded.evaluate, timed(0)),
        typescriptTrapEscapes: preservesTrap(control.evaluate, {
          ...timed(0),
          get ticks() {
            throw trap;
          },
        }),
        positiveZero: [
          Object.is(control.ease(-0, "Linear"), 0),
          Object.is(control.play(0n, 3n)[1], 0),
          Object.is(control.play(0n, 3n)[2], 0),
        ],
      };
    });

    const signs = ["---", "--+", "-+-", "-++", "+--", "+-+", "++-", "+++"];
    const { paths, ...identityAndControls } = result;
    console.log(JSON.stringify(identityAndControls));
    const failures = [];
    for (const { backend, invalid, valid } of paths) {
      let passed = 0;
      for (const { name, observed } of invalid) {
        if (
          observed.status === "failure" &&
          observed.category === "invalid-input" &&
          !Object.hasOwn(observed, "pose")
        ) {
          passed++;
        } else {
          failures.push(`${backend}/${name}: ${JSON.stringify(observed)}`);
        }
      }
      for (const { name, h, rho, observed } of valid) {
        assert.equal(observed.status, "success", `${backend}/${name}`);
        assert.equal(observed.pose.length, 8, `${backend}/${name}`);
        const cubes = new Map(observed.pose.map((cube) => [cube.sign, cube]));
        for (const sign of signs) {
          assert.equal(
            cubes.get(sign)?.halfEdge,
            h,
            `${backend}/${name}/${sign}`,
          );
          assert.deepEqual(
            cubes.get(sign).center,
            [...sign].map((axis) => (axis === "+" ? rho : -rho)),
            `${backend}/${name}/${sign}`,
          );
        }
      }
      console.log(
        `${backend}: ${passed}/${invalid.length} invalid inputs matched and ${valid.length}/${valid.length} exact poses matched`,
      );
    }
    assert.deepEqual(failures, []);
    assert.equal(result.rejectedBeforeDispatch, true);
    assert.equal(result.wasmTrapEscapes, true);
    assert.equal(result.typescriptTrapEscapes, true);
    assert.deepEqual(result.positiveZero, [true, true, true]);
    assert.equal(
      result.sha256,
      "867f4ada6d0375e39273066a11ab5595401684fd61043ecda621fdc8bf535683",
    );
    assert.deepEqual(result.exports.sort(), [
      "__data_end",
      "__heap_base",
      "memory",
      "output_ptr",
      "phase",
      "timed",
    ]);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
