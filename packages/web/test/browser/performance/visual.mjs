import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { sha256 } from "./server.mjs";

const now = (page) => page.evaluate(() => performance.now());

async function bounds(page, selector) {
  return page.locator(selector).evaluate((node) => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return { x, y, width, height };
  });
}

async function capture(page, clip, kind) {
  const before = await now(page);
  const png = await page.screenshot({ clip, timeout: 5000 });
  const after = await now(page);
  const pixels = await page.evaluate(
    async ({ encoded, kind }) => {
      const binary = Uint8Array.from(atob(encoded), (character) =>
        character.charCodeAt(0),
      );
      const image = await createImageBitmap(
        new Blob([binary], { type: "image/png" }),
      );
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0);
      const data = context.getImageData(0, 0, image.width, image.height).data;
      image.close();
      let matching = 0;
      for (let index = 0; index < data.length; index += 4) {
        const r = data[index],
          g = data[index + 1],
          b = data[index + 2];
        if (
          kind === "svg"
            ? r < 160 && g > r + 20 && b > r + 20
            : Math.max(r, g, b) < 96
        ) {
          matching++;
        }
      }
      return { matching, size: [canvas.width, canvas.height] };
    },
    { encoded: png.toString("base64"), kind },
  );
  return { png, sample: { before, after, sha256: sha256(png), ...pixels } };
}

async function transition(page, { selector, kind, label, directory }, trigger) {
  const clip = await bounds(page, selector);
  const before = await capture(page, clip, kind);
  assert.equal(
    before.sample.matching,
    0,
    `Initial ${label} crop must be blank`,
  );
  const samples = [before.sample];
  let lastBlank = before;
  await trigger();
  for (let i = 0; i < 16; i++) {
    const item = await capture(page, clip, kind);
    samples.push(item.sample);
    if (item.sample.matching === 0) {
      lastBlank = item;
    } else {
      if (directory) {
        await writeFile(
          resolve(directory, `${label}-blank.png`),
          lastBlank.png,
        );
        await writeFile(resolve(directory, `${label}-nonblank.png`), item.png);
      }
      return {
        clip,
        samples,
        bracket: [lastBlank.sample.before, item.sample.after],
      };
    }
  }
  return { clip, samples, bracket: null };
}

export async function observeStartupVisuals(page, count, delay, directory) {
  const record = {};
  for (const phase of ["cold", "warm"]) {
    await page.evaluate(() => loadometryPerformance.destroy());
    record[phase] = await transition(
      page,
      {
        selector: ".slot:first-child",
        kind: "svg",
        label: `${phase}-svg`,
        directory,
      },
      () =>
        page.evaluate(
          ({ count, delay }) => {
            void loadometryPerformance.start("moving", count, delay);
          },
          { count, delay },
        ),
    );
    record[phase].startup = await page.evaluate(() =>
      loadometryPerformance.startup(),
    );
  }
  return record;
}

export async function observeInputVisuals(page, directory) {
  const record = {};
  const button = await bounds(page, "#finish");
  const input = await bounds(page, "#entry");
  for (const kind of ["typing", "button"]) {
    await page.evaluate(() => loadometryPerformance.clearResult());
    if (kind === "typing")
      await page.mouse.click(
        input.x + input.width / 2,
        input.y + input.height / 2,
      );
    record[kind] = await transition(
      page,
      {
        selector: "#result",
        kind: "text",
        label: kind,
        directory,
      },
      () =>
        kind === "typing"
          ? page.keyboard.press("a")
          : page.mouse.click(
              button.x + button.width / 2,
              button.y + button.height / 2,
            ),
    );
    record[kind].event = await page.evaluate(() =>
      loadometryPerformance.inputLog().at(-1),
    );
    assert.equal(record[kind].event?.kind, kind);
  }
  return record;
}

export async function observeVisuals(page, count, delay, directory) {
  const startup = await observeStartupVisuals(page, count, delay, directory);
  const input = await observeInputVisuals(page, directory);
  return { ...startup, ...input };
}
