import { bind, compile } from "../../experiments/wasm.js";
import { type Enrollment, enrolled } from "../../src/browser-native.js";
import type { Motion, Sample } from "../../src/evaluator.js";
import { Host, type Platform, type Signals } from "../../src/host.js";
import type { Acquisitions } from "../../src/resources.js";
import { svgPreparation } from "../../src/svg-geometry.js";
import { svgSurface } from "../../src/svg-surface.js";

export async function loadControl(identity: Enrollment) {
  const artifact = await compile("/wasm/ordinary.wasm");
  const { evaluate } = bind(await WebAssembly.instantiate(artifact.module));
  const exports = WebAssembly.Module.exports(artifact.module).map(
    (entry) => entry.name,
  );
  return {
    sha256: artifact.sha256,
    exports,
    create(
      slot: HTMLElement,
      motion: Motion,
      width: number,
      height: number,
      coefficient = 0.9,
      delay = 0,
    ) {
      const realm = enrolled(identity);
      realm.assertSlot(slot);
      let now = 0;
      let signals: Signals = {
        width,
        height,
        visible: true,
        preference: "full",
      };
      let serial = 0;
      const frames = new Set<() => void>();
      const timers = new Set<() => void>();
      const listeners = new Set<(state: Signals) => void>();
      const live = new Set<string>();
      const events: string[] = [];
      const commits: { id: number; staging: string }[] = [];
      const samples: Sample[] = [];
      const hooks: {
        initialize?: (
          resources: Acquisitions,
          signal: AbortSignal,
        ) => Promise<void>;
        prepare?: () => void;
        beforeGuard?: () => void;
        beforeDetach?: () => void;
        alterStaging?: (staging: string) => string;
        failRelease?: boolean;
      } = {};
      const element = () =>
        slot.querySelector<HTMLElement>(":scope > [data-loadometry-svg]");

      const platform: Platform = {
        now: () => now,
        connected: () => realm.slotIntact(slot),
        abortable: realm.abortable,
        frame(deliver) {
          const frame = () => {
            frames.delete(frame);
            deliver();
          };
          frames.add(frame);
          return () => {
            frames.delete(frame);
          };
        },
        timeout(_delay, deliver) {
          const timer = () => {
            timers.delete(timer);
            deliver();
          };
          timers.add(timer);
          return () => {
            timers.delete(timer);
          };
        },
        watch(notify, acquire) {
          acquire(() => {
            listeners.add(notify);
            return () => {
              listeners.delete(notify);
            };
          });
          notify(signals);
        },
        surface() {
          const id = serial;
          const surface = svgSurface(identity, slot);
          live.add(`S${id}`);
          events.push(`acquire:S${id}`);
          return {
            intact: surface.intact,
            stage(staging) {
              const discard = surface.stage?.(staging);
              hooks.beforeGuard?.();
              return discard;
            },
            publish(staging) {
              surface.publish(staging);
              commits.push({ id, staging });
              events.push(`commit:${id}`);
            },
            detach() {
              hooks.beforeDetach?.();
              surface.detach();
              events.push(`detach:S${id}`);
            },
            release() {
              surface.release?.();
              live.delete(`S${id}`);
              events.push(`release:S${id}`);
            },
          };
        },
      };
      const host = new Host(
        platform,
        async (resources, signal) => {
          const id = ++serial;
          const acquire = (name: string) =>
            resources.acquire(
              name,
              () => {
                const identity = `${name}${id}`;
                live.add(identity);
                events.push(`acquire:${identity}`);
                return identity;
              },
              (identity) => {
                live.delete(identity);
                events.push(`release:${identity}`);
                if (name === "A" && hooks.failRelease)
                  throw new Error(`Test release failure for ${identity}`);
              },
            );
          const a = acquire("A");
          const x = acquire("X");
          if (hooks.initialize) await hooks.initialize(resources, signal);
          const prepare = svgPreparation(motion, coefficient);
          return {
            evaluate(config, sample) {
              samples.push(sample);
              const result = evaluate(config, sample);
              events.push(`evaluate:${id}:${result.status}`);
              return result;
            },
            prepare(pose, context, sample) {
              return x.use(() =>
                a.use(() => {
                  events.push(`prepare:${id}`);
                  try {
                    hooks.prepare?.();
                    const staging = prepare(pose, context, sample);
                    return hooks.alterStaging?.(staging) ?? staging;
                  } finally {
                    events.push(`unwind:${id}`);
                  }
                }),
              );
            },
          };
        },
        motion,
        delay,
      );
      const destroy = () => {
        host.destroy();
        untrack();
      };
      const untrack = realm.track(destroy);
      return {
        host: {
          show: () => host.show(),
          replace: () => host.replace(),
          destroy,
          theme: (theme: string) => host.theme(theme),
          suppress: (suppressed: boolean) => host.suppress(suppressed),
        },
        hooks,
        live,
        events,
        commits,
        samples,
        frames,
        timers,
        listeners,
        destroy,
        setTime(time: number) {
          now = time;
        },
        element,
        notify(patch: Partial<Signals>) {
          signals = { ...signals, ...patch };
          for (const listener of Array.from(listeners)) listener(signals);
        },
        fire(time: number) {
          now = time;
          if (frames.size !== 1)
            throw new Error(`Expected one frame, saw ${frames.size}`);
          frames.values().next().value?.();
        },
        outstanding() {
          return {
            frames: frames.size,
            listeners: listeners.size,
            live: Array.from(live),
          };
        },
      };
    },
  };
}
