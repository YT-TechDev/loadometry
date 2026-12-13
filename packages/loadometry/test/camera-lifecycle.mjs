// Phase 8F-2-R1 Q5: camera-specific revocation and container ownership
// replacement on the packed test build. An independent journal records the
// package's frame and timer scheduling, cancellation and delivery (harness
// mode "journal"), MutationObservers on every closed shadow root record
// publication (mode "inspect"), and the test probe counts Wasm work. Live
// sibling loaders under the same conditions are the negative controls: they
// do publish. Runs under item 2 of acceptance.mjs.
import { expect, open } from "./common.mjs";

/**
 * Installed in the page: publication journal over every package shadow root,
 * with a flushable marker so records are ordered against a test action.
 */
const pageJournal = () => {
  const h = window.__harness;
  const records = [];
  const observers = new Map();
  const push = (root) => (list) => {
    for (const r of list)
      records.push({
        root: h.shadows.findIndex(([, shadow]) => shadow === root),
        type: r.type,
        added: r.addedNodes.length,
        removed: r.removedNodes.length,
      });
  };
  const sync = () => {
    for (const [, root] of h.shadows)
      if (!observers.has(root)) {
        const observer = new MutationObserver(push(root));
        observer.observe(root, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
        observers.set(root, observer);
      }
  };
  window.__publication = {
    records,
    sync,
    /** Flushes pending records, then returns the index of a new marker. */
    mark(label) {
      sync();
      for (const [root, observer] of observers)
        push(root)(observer.takeRecords());
      records.push(label);
      return records.length;
    },
    flush() {
      for (const [root, observer] of observers)
        push(root)(observer.takeRecords());
    },
  };
};

const camera = {
  target: { orientation: [1, 0, 0, 0], zoom: 0.5 },
  still: { preset: "wave", object: { amplitude: 0 } },
};

export async function cameraLifecycleChecks(check, context, origin) {
  for (const [label, loss, detection] of [
    ["document element replaced", "replace-root", "observation"],
    ["document.open()", "document-open", "camera commit"],
  ])
    await check(
      2,
      `camera revocation (${label}, detected by ${detection}): held, running, pending, scheduled and hidden camera loaders retire; wakes stay inert`,
      async () => {
        const page = await open(context, origin, {
          pkg: "test",
          mode: "journal,inspect",
        });
        await page.evaluate(pageJournal);
        const result = await page.evaluate(
          async ({ loss, detection, target, still }) => {
            const { createCameraLoader } = window.L;
            const h = window.__harness;
            const test = window.__loadometryTest;
            const publication = window.__publication;
            const make = (config, options = {}) =>
              createCameraLoader({ container: h.slot(), config, ...options });
            const held = make(still);
            const running = make(still);
            held.show();
            running.show();
            await h.until(held, ["submitted", "failed"]);
            await h.until(running, ["submitted", "failed"]);
            publication.sync();
            held.transitionCamera({ target, durationMs: 0 });
            running.transitionCamera({ target, durationMs: 60_000 });
            test.hold();
            const pending = make({ preset: "helix" });
            pending.show();
            await h.until(pending, ["pending", "failed"]);
            const delayed = make({ preset: "crystal" }, { delayMs: 3000 });
            const delayedAt = h.native.now();
            delayed.show();
            const hidden = make({ preset: "particle" });
            const queued = [
              pending.transitionCamera({ target, durationMs: 1000 }),
              delayed.transitionCamera({ target, durationMs: 1000 }),
              hidden.transitionCamera({ target, durationMs: 1000 }),
            ];
            await h.frames(4);
            const handles = { held, running, pending, delayed, hidden };
            const statuses = () =>
              Object.fromEntries(
                Object.entries(handles).map(([key, loader]) => [
                  key,
                  loader.getState().status,
                ]),
              );
            const before = statuses();
            // Positive controls: the journals see the running activation.
            const scheduledBefore = h.journal.filter(
              (e) => e.op === "schedule",
            );
            const outstandingBefore = h.outstanding();
            const marker = publication.mark("loss");
            const publishedBefore = publication.records
              .slice(0, marker - 1)
              .filter((r) => r.type === "attributes").length;
            const journalMark = h.journal.length;
            const shadowsBefore = h.shadows.length;
            if (loss === "replace-root") {
              const html = document.createElement("html");
              html.append(document.createElement("body"));
              document.replaceChild(html, document.documentElement);
            } else {
              document.open();
              document.write("<!doctype html><title>replaced</title><body>");
              document.close();
            }
            const sync = {};
            if (detection === "camera commit") {
              // Reads keep the retained state (lazy detection). The first
              // commit validates ownership before committing: it detects the
              // loss, which retires every handle, and reports supersession
              // (null) without a commit. Nothing is published either way.
              sync.read = held.getCameraPose();
              sync.hold = h.code(() => {
                sync.value = running.holdCamera();
              });
              sync.after = statuses();
            }
            const evaluations = test.state.evaluations;
            await h.sleep(300);
            test.release();
            const remaining = 3600 - (h.native.now() - delayedAt);
            await h.sleep(Math.max(remaining, 500));
            publication.flush();
            const after = statuses();
            const lost = publication.records.slice(marker);
            return {
              queued,
              before,
              after,
              sync,
              scheduledBefore: scheduledBefore.length,
              outstandingBefore,
              publishedBefore,
              evaluationsAfter: test.state.evaluations - evaluations,
              journalAfter: h.journal.slice(journalMark),
              outstandingAfter: h.outstanding(),
              shadows: [shadowsBefore, h.shadows.length],
              shadowContents: h.shadows.map(
                ([, root]) => root.childNodes.length,
              ),
              lost,
              codes: Object.fromEntries(
                Object.entries(handles).map(([key, loader]) => [
                  key,
                  [
                    h.code(() =>
                      loader.transitionCamera({ target, durationMs: 0 }),
                    ),
                    h.code(() => loader.transitionCamera({})),
                    h.code(() => loader.holdCamera()),
                    h.code(() => loader.getCameraPose()),
                  ],
                ]),
              ),
              create: h.code(() =>
                createCameraLoader({
                  container: document.body.appendChild(
                    document.createElement("div"),
                  ),
                  config: still,
                }),
              ),
              errors: h.errors.slice(),
            };
          },
          { loss, detection, ...camera },
        );
        expect(
          result.queued.every((value, i) => value === i < 2) &&
            result.before.held === "submitted" &&
            result.before.running === "submitted" &&
            result.before.pending === "pending" &&
            result.before.delayed === "pending" &&
            result.before.hidden === "hidden",
          "setup: pending and scheduled activations queue camera commands; hidden answers false",
          result,
        );
        expect(
          result.scheduledBefore > 0 &&
            result.publishedBefore > 0 &&
            result.outstandingBefore.length >= 2,
          "positive control: the journals observe frames, the delay timer and publication",
          result,
        );
        if (detection === "camera commit")
          expect(
            result.sync.read.zoom === 0.5 &&
              result.sync.read.orientation.every(
                (v, i) => v === camera.target.orientation[i],
              ) &&
              result.sync.hold === "accepted" &&
              result.sync.value === null &&
              Object.values(result.sync.after).every(
                (status) => status === "destroyed",
              ),
            "the detecting camera commit retires every handle synchronously and reports supersession",
            result.sync,
          );
        expect(
          Object.values(result.after).every((status) => status === "destroyed"),
          "every camera handle destroyed by enrollment-wide revocation",
          result.after,
        );
        expect(
          result.evaluationsAfter === 0 &&
            result.lost.every(
              (r) => r.type === "childList" && r.added === 0 && r.removed >= 1,
            ) &&
            result.shadows[1] === result.shadows[0] &&
            result.shadowContents.every((count) => count === 0),
          "no evaluation, publication or new surface after the loss; surfaces released",
          result,
        );
        expect(
          result.journalAfter.every((e) => e.op === "fire") &&
            result.outstandingAfter.length === 0 &&
            result.outstandingBefore.every((id) =>
              result.journalAfter.some((e) => e.id === id),
            ),
          "no wake scheduled or natively cancelled after the loss; every outstanding wake, the 3 s timer included, delivered inertly",
          result.journalAfter,
        );
        expect(
          Object.values(result.codes).every((codes) =>
            codes.every((code) => code === "destroyed"),
          ) && result.create === "unsupported-environment",
          "F03: destroyed precedes admission for every camera call; creation is refused",
          result.codes,
        );
        expect(result.errors.length === 0, "page errors", result.errors);
        await page.close();
        return {
          ...result,
          journalAfter: result.journalAfter.length,
          lost: result.lost.length,
        };
      },
    );

  await check(
    2,
    "camera container ownership replacement: running, held, pending, delayed and lost owners; stale wakes and initialization never reach the new owner",
    async () => {
      const page = await open(context, origin, {
        pkg: "test",
        mode: "journal,inspect",
      });
      await page.evaluate(pageJournal);
      const result = await page.evaluate(async ({ target }) => {
        const { createCameraLoader } = window.L;
        const h = window.__harness;
        const test = window.__loadometryTest;
        const configA = {
          preset: "wave",
          object: { amplitude: 0 },
          camera: { yawDeg: 0, pitchDeg: 0, rollDeg: 0, zoom: 1 },
        };
        const configB = {
          preset: "wave",
          object: { amplitude: 0 },
          camera: { yawDeg: 30, pitchDeg: 10, rollDeg: 0, zoom: 0.7 },
        };
        // Independent baseline: a never-shown loader answers its configured
        // pose without an activation.
        const reference = createCameraLoader({
          container: h.slot({ left: 900 }),
          config: configB,
        });
        const baseline = reference.getCameraPose();
        reference.destroy();
        const same = (a, b) =>
          a.zoom === b.zoom &&
          a.orientation.every((v, i) => v === b.orientation[i]);
        const aCodes = (a) => [
          h.code(() => a.transitionCamera({ target, durationMs: 0 })),
          h.code(() => a.transitionCamera({})),
          h.code(() => a.holdCamera()),
          h.code(() => a.getCameraPose()),
        ];
        const out = { baseline };

        // Running and held owners: destroy cancels the owner's wake before
        // the replacement exists; synchronous calls on the old handle fail
        // without touching the new owner.
        for (const kind of ["running", "held"]) {
          const slot = h.slot({ top: kind === "held" ? 170 : 0 });
          const a = createCameraLoader({ container: slot, config: configA });
          a.show();
          await h.until(a, ["submitted", "failed"]);
          a.transitionCamera({
            target,
            durationMs: kind === "running" ? 60_000 : 0,
          });
          await h.frames(3);
          const outstanding = h.outstanding();
          const mark = h.journal.length;
          const firedBefore = h.journal.filter((e) => e.op === "fire").length;
          a.destroy();
          const replacement = h.journal.slice(mark);
          const b = createCameraLoader({ container: slot, config: configB });
          const codes = aCodes(a);
          const dormant = b.getCameraPose();
          b.show();
          await h.until(b, ["submitted", "failed"]);
          await h.frames(3);
          out[kind] = {
            outstanding,
            firedBefore,
            replacement,
            later: h.journal.slice(mark + replacement.length),
            codes,
            state: a.getState(),
            dormant,
            shown: b.getCameraPose(),
            held: b.holdCamera(),
            status: b.getState().status,
            idle: h.outstanding(),
          };
          b.destroy();
        }

        // Pending owner: its gated initialization resolves after the
        // replacement and creates no instance, surface or frame. A live
        // sibling under the same gate publishes (control).
        {
          const slot = h.slot({ left: 250 });
          test.hold();
          const a = createCameraLoader({ container: slot, config: configA });
          a.show();
          await h.until(a, ["pending", "failed"]);
          const queued = a.transitionCamera({ target, durationMs: 1000 });
          const shadows = h.shadows.length;
          a.destroy();
          const b = createCameraLoader({ container: slot, config: configB });
          b.show();
          const sibling = createCameraLoader({
            container: h.slot({ left: 250, top: 170 }),
            config: configA,
          });
          sibling.show();
          await h.sleep(100);
          const gated = [
            a.getState().status,
            b.getState().status,
            sibling.getState().status,
          ];
          test.release();
          await h.until(b, ["submitted", "failed"]);
          await h.until(sibling, ["submitted", "failed"]);
          await h.frames(3);
          out.pending = {
            queued,
            gated,
            surfaces: h.shadows.length - shadows,
            state: a.getState(),
            codes: aCodes(a),
            shown: b.getCameraPose(),
            status: b.getState().status,
            sibling: sibling.getState().status,
          };
          b.destroy();
          sibling.destroy();
        }

        // Delayed owner: destroy cancels its timer; a sibling with the same
        // delay fires and publishes (control).
        {
          const slot = h.slot({ left: 500 });
          const a = createCameraLoader({
            container: slot,
            config: configA,
            delayMs: 2000,
          });
          const control = createCameraLoader({
            container: h.slot({ left: 500, top: 170 }),
            config: configA,
            delayMs: 2000,
          });
          a.show();
          control.show();
          const queued = a.transitionCamera({ target, durationMs: 0 });
          await h.frames(3);
          const outstanding = h.outstanding();
          const mark = h.journal.length;
          a.destroy();
          const cancelled = h.journal.slice(mark);
          const b = createCameraLoader({ container: slot, config: configB });
          b.show();
          await h.until(b, ["submitted", "failed"]);
          await h.sleep(2300);
          const later = h.journal.slice(mark + cancelled.length);
          out.delayed = {
            queued,
            outstanding,
            cancelled,
            later,
            state: a.getState(),
            codes: aCodes(a),
            shown: b.getCameraPose(),
            status: b.getState().status,
            control: control.getState().status,
            idle: h.outstanding(),
          };
          b.destroy();
          control.destroy();
        }

        // Lost container: detected by the owner's next wake (invalid-container);
        // ownership is released only then; the reattached container accepts a
        // replacement that starts from its own configuration.
        {
          const slot = h.slot({ left: 750 });
          const a = createCameraLoader({ container: slot, config: configA });
          a.show();
          await h.until(a, ["submitted", "failed"]);
          a.transitionCamera({ target, durationMs: 60_000 });
          await h.frames(2);
          // A synchronous detach and reattach is never observed: the owner
          // keeps the container and its transition (control).
          slot.remove();
          document.body.append(slot);
          const owned = h.code(() =>
            createCameraLoader({ container: slot, config: configB }),
          );
          await h.frames(2);
          const kept = a.getState().status;
          const mark = h.journal.length;
          slot.remove();
          await h.frames(3);
          const state = a.getState();
          document.body.append(slot);
          let b;
          const created = h.code(() => {
            b = createCameraLoader({ container: slot, config: configB });
          });
          b?.show();
          if (b) await h.until(b, ["submitted", "failed"]);
          out.lost = {
            owned,
            kept,
            state,
            journal: h.journal.slice(mark),
            created,
            codes: aCodes(a),
            shown: b?.getCameraPose(),
            status: b?.getState().status,
          };
          b?.destroy();
        }
        out.errors = h.errors.slice();
        out.checks = {
          baselines: [
            out.running.dormant,
            out.running.shown,
            out.running.held,
            out.held.dormant,
            out.held.shown,
            out.pending.shown,
            out.delayed.shown,
            out.lost.shown,
          ].map((pose) => pose !== undefined && same(pose, baseline)),
        };
        return out;
      }, camera);
      const { running, held, pending, delayed, lost } = result;
      expect(
        result.baseline.zoom === 0.7 &&
          result.checks.baselines.every(Boolean) &&
          [running, held, pending, delayed, lost].every(
            (o) => o.status === "submitted",
          ),
        "every replacement starts from its own configured baseline, before and after submission",
        result,
      );
      expect(
        running.firedBefore > 0 &&
          running.outstanding.length === 1 &&
          running.replacement.length === 1 &&
          running.replacement[0].op === "cancel" &&
          running.replacement[0].id === running.outstanding[0] &&
          [...running.later, ...held.later].every(
            (e) => e.id !== running.outstanding[0],
          ) &&
          held.outstanding.length === 0 &&
          held.replacement.length === 0 &&
          running.idle.length === 0 &&
          held.idle.length === 0,
        "destroy cancels the running owner's frame before the replacement; a held owner has no wake",
        { running, held },
      );
      expect(
        pending.queued === true &&
          pending.gated.join() === "destroyed,pending,pending" &&
          pending.surfaces === 2 &&
          pending.sibling === "submitted",
        "a retired pending owner's initialization creates no surface; the gated sibling publishes (control)",
        pending,
      );
      expect(
        delayed.queued === true &&
          delayed.outstanding.length === 2 &&
          delayed.cancelled.length === 1 &&
          delayed.cancelled[0].op === "cancel" &&
          delayed.cancelled[0].kind === "timer" &&
          delayed.outstanding.includes(delayed.cancelled[0].id) &&
          delayed.later.every((e) => e.id !== delayed.cancelled[0].id) &&
          delayed.later.some(
            (e) =>
              e.op === "fire" &&
              e.kind === "timer" &&
              delayed.outstanding.includes(e.id),
          ) &&
          delayed.control === "submitted" &&
          delayed.idle.length === 0,
        "destroy cancels the delayed owner's timer; the sibling's timer fires and publishes (control)",
        delayed,
      );
      expect(
        lost.owned === "invalid-container" &&
          lost.kept === "submitted" &&
          lost.state.status === "destroyed" &&
          lost.state.error?.code === "invalid-container" &&
          lost.journal.some((e) => e.op === "cancel") &&
          lost.created === "accepted",
        "a lost container stays owned until detection, then retires with invalid-container and accepts a replacement",
        lost,
      );
      expect(
        [running, held, pending, delayed, lost].every((o) =>
          o.codes.every((code) => code === "destroyed"),
        ) &&
          [running, held, pending, delayed].every(
            (o) =>
              o.state.status === "destroyed" && o.state.error === undefined,
          ),
        "F03: every retired owner answers destroyed to valid, invalid and read camera calls",
        result,
      );
      expect(result.errors.length === 0, "page errors", result.errors);
      await page.close();
      return result.checks;
    },
  );
}
