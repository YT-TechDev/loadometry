import assert from "node:assert/strict";
import { test } from "node:test";
import { orbitPreparation, ownOrbitFrame } from "../dist/src/orbit.js";

const geometry = { count: 2, radius: 1.5, size: 0.3 };

test("Orbit owns the checked centers and preserves their painter order", () => {
  const frame = [
    [0.5, 0.25, -1],
    [-0.5, -0.25, 1],
  ];
  const owned = ownOrbitFrame(frame, geometry);
  frame[0][0] = 0;
  frame.reverse();
  assert.deepEqual(owned, [
    [0.5, 0.25, -1],
    [-0.5, -0.25, 1],
  ]);
  assert.throws(() => ownOrbitFrame(frame, geometry), /order/);
  assert.throws(() => ownOrbitFrame(frame.slice(0, 1), geometry), /count/);
  for (const value of [NaN, Infinity, -2, "1"]) {
    assert.throws(
      () =>
        ownOrbitFrame(
          [
            [value, 0, -1],
            [0, 0, 1],
          ],
          geometry,
        ),
      /bounds/,
    );
  }
});

test("Orbit CSS staging centers uniform discs and keeps fit stable across poses", () => {
  const prepare = orbitPreparation(geometry);
  const vertical = [
    [0, -1.5, 0],
    [0, 1.5, 0],
  ];
  const horizontal = [
    [-1.5, 0, 0],
    [1.5, 0, 0],
  ];
  // A 90px fitted envelope across 3.6 world units gives 25px per unit.
  const wide = { width: 200, height: 100, theme: "" };
  assert.deepEqual(
    JSON.parse(prepare(vertical, wide)),
    [200, 100, 15, 92.5, 80, 92.5, 5],
  );
  assert.deepEqual(
    JSON.parse(prepare(horizontal, wide)),
    [200, 100, 15, 55, 42.5, 130, 42.5],
  );
  assert.deepEqual(
    JSON.parse(prepare(horizontal, { width: 100, height: 250, theme: "" })),
    [100, 250, 15, 5, 117.5, 80, 117.5],
  );
  assert.throws(
    () => prepare(horizontal, { ...wide, height: 2 ** 24 }),
    /extent/,
  );
});
