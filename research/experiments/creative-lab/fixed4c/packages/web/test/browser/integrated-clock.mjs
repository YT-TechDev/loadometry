// These traces inject a monotonic clock and wake dispatch through the existing
// private controller. The Host, ordinary Wasm evaluator and SVG are real.
export async function readClockTraces(page) {
  return page.evaluate(async () => {
    const config = { h: 0.5, g: 0.75, duration: 1000, curve: "Linear" };
    const settle = async () => {
      for (let turn = 0; turn < 12; turn++) await Promise.resolve();
    };
    const make = async (duration, overrides = {}) => {
      const slot = document.createElement("div");
      slot.style.cssText = "width:160px;height:160px";
      document.body.append(slot);
      const instance = svgControl.create(
        slot,
        { ...config, duration, ...overrides },
        160,
        160,
      );
      const request = instance.host.show();
      await settle();
      return {
        instance,
        request,
        dispatch(time) {
          instance.fire(time);
          const mount = instance.element();
          const paths = mount && [...svgTestRoots.get(mount).children];
          return {
            time,
            samples: instance.samples.length,
            sample: instance.samples.at(-1),
            commits: instance.commits.length,
            frames: instance.frames.size,
            faces: paths?.filter((path) => path.getAttribute("d")).length ?? 0,
            path: paths?.[0].getAttribute("d") ?? null,
          };
        },
        dispose() {
          instance.host.destroy();
          slot.remove();
        },
      };
    };
    const dense = await make(1000);
    const sparse = await make(1000);
    const long = await make(1_500_000);
    const fixed = await make(1000, { g: 0 });
    const denseSteps = [4, 4.5, 4.5, 5, 6, 37.5].map(dense.dispatch);
    const sparseSteps = [4, 5, 6, 37.5].map(sparse.dispatch);
    const longSteps = [4, 4.5, 4.5, 5, 6, 37.5].map(long.dispatch);
    const staticFirst = fixed.dispatch(4);
    dense.instance.setTime(38);
    dense.request.pause(true);
    const paused = dense.dispatch(38);
    const otherAfterPause = long.dispatch(41);
    for (const slot of [dense, sparse, long, fixed]) slot.dispose();

    const safety = await make(3);
    safety.dispatch(-9_007_199_254_739.992);
    safety.instance.setTime(0);
    safety.request.pause(true);
    safety.request.pause(false);
    const max = safety.dispatch(0.9990234375);
    const overflow = safety.dispatch(1);
    const overflowDiagnostics = safety.request
      .diagnostics()
      .map(({ category, stage }) => [category, stage]);
    safety.dispose();

    const invalid = [];
    for (const clock of [3, NaN, Infinity, Number.MAX_VALUE]) {
      const slot = await make(1000);
      slot.dispatch(4);
      const after = slot.dispatch(clock);
      const diagnostics = slot.request
        .diagnostics()
        .map(({ category, stage }) => [category, stage]);
      invalid.push({
        type: String(clock),
        after: { ...after, time: undefined },
        diagnostics,
      });
      slot.dispose();
    }
    const quantized = await make(1000);
    quantized.dispatch(0);
    const steps = [0.0009765625, 0.001953125].map(quantized.dispatch);
    quantized.dispose();
    return {
      denseSteps,
      sparseSteps,
      longSteps,
      staticFirst,
      paused,
      otherAfterPause,
      max,
      overflow,
      overflowDiagnostics,
      invalid,
      steps,
    };
  });
}
