// Independent test reference. Build the up vector by a cross product and
// intersect the logical boxes with orthographic rays, without any face sorting.
const eye = [3, 2, 4].map((value) => value / Math.hypot(3, 2, 4));
const right = [4 / Math.hypot(4, 3), 0, -3 / Math.hypot(4, 3)];
const up = [
  eye[1] * right[2],
  eye[2] * right[0] - eye[0] * right[2],
  -eye[1] * right[0],
];
const signs = [-1, 1];
const octants = signs.flatMap((x) =>
  signs.flatMap((y) => signs.map((z) => [x, y, z])),
);
const palette = [
  [22, 139, 133],
  [85, 199, 173],
  [35, 99, 117],
];
const white = [255, 255, 255];
const side = 160;

export async function comparePixels(page, png, rho) {
  const image = await page.evaluate(async (encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
    const image = await createImageBitmap(
      new Blob([bytes], { type: "image/png" }),
    );
    const context = new OffscreenCanvas(image.width, image.height).getContext(
      "2d",
    );
    context.drawImage(image, 0, 0);
    return {
      width: image.width,
      height: image.height,
      pixels: Array.from(
        context.getImageData(0, 0, image.width, image.height).data,
      ),
    };
  }, png.toString("base64"));
  if (image.width !== side || image.height !== side)
    throw new Error("Expected the DPR-1 reference crop");
  const half = 0.5;
  const boxes =
    rho === half
      ? [{ center: [0, 0, 0], half: 1 }]
      : octants.map((sign) => ({ center: sign.map((s) => s * rho), half }));
  const scale =
    0.9 *
    Math.min(
      ...[right, up].map(
        (vector) =>
          side / (2 * 1.75 * vector.map(Math.abs).reduce((a, b) => a + b)),
      ),
    );
  function hit(x, y) {
    const u = (x - side / 2) / scale;
    const v = (side / 2 - y) / scale;
    const start = right.map((value, axis) => value * u + up[axis] * v);
    let best = -Infinity;
    let face = -1;
    boxes.forEach(({ center, half }, index) => {
      const enter = Math.max(
        ...center.map(
          (value, axis) => (value - half - start[axis]) / eye[axis],
        ),
      );
      const exits = center.map(
        (value, axis) => (value + half - start[axis]) / eye[axis],
      );
      const exit = Math.min(...exits);
      if (enter < exit && exit > best) {
        best = exit;
        face = 3 * index + exits.indexOf(exit);
      }
    });
    return face;
  }

  let masked = 0;
  let checked = 0;
  let ink = 0;
  let wrong = 0;
  for (let y = 0; y < side; y += 2) {
    for (let x = 0; x < side; x += 2) {
      const face = hit(x + 0.5, y + 0.5);
      // Exclude a 1.25 CSS px neighborhood around face transitions.
      if (
        [-1.25, 0, 1.25].some((dy) =>
          [-1.25, 0, 1.25].some(
            (dx) => hit(x + 0.5 + dx, y + 0.5 + dy) !== face,
          ),
        )
      ) {
        masked++;
        continue;
      }
      checked++;
      if (face !== -1) ink++;
      const expected = face < 0 ? white : palette[face % 3];
      const offset = (y * side + x) * 4;
      if (
        expected.some(
          (value, c) => Math.abs(value - image.pixels[offset + c]) > 2,
        )
      )
        wrong++;
    }
  }
  return { checked, masked, ink, wrong };
}
