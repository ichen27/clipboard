import assert from "node:assert/strict";
import { test } from "node:test";
import jsQR from "jsqr";
import { QUIET, qrCells, qrSvg } from "../app/parts/qr.js";

const ADDRESS = "https://clipboard.sliceos.app/open/form?f=3f0c9d2e-7b1a-4c55-9e0d-2a6f1b8c4d10";

/** The cells as a phone's camera would be handed them: a picture, 8 pixels a cell. */
function read(cells) {
  const scale = 8;
  const side = cells.length * scale;
  const pixels = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y += 1)
    for (let x = 0; x < side; x += 1) {
      const shade = cells[Math.floor(y / scale)][Math.floor(x / scale)] ? 0 : 255;
      pixels.set([shade, shade, shade, 255], (y * side + x) * 4);
    }
  return jsQR(pixels, side, side)?.data ?? null;
}

test("the code for a form's address reads back as that exact address", () => {
  assert.equal(read(qrCells(ADDRESS)), ADDRESS);
});

test("the code for a member's link reads back too", () => {
  const address = "https://clipboard.sliceos.app/fill?f=k3v9x2m7q1";
  assert.equal(read(qrCells(address)), address);
});

test("the cells are a square with four light cells of quiet margin on every side", () => {
  const cells = qrCells(ADDRESS);
  assert.equal(QUIET, 4);
  assert.ok(cells.every((row) => row.length === cells.length));
  const light = (row) => row.every((cell) => cell === false);
  assert.ok(cells.slice(0, 4).every(light) && cells.slice(-4).every(light));
  assert.ok(cells.every((row) => light(row.slice(0, 4)) && light(row.slice(-4))));
  // Just inside the margin is the dark corner of a finder square.
  assert.equal(cells[4][4], true);
  // Error correction M: this address fits a 37-cell code (version 5), and not a smaller one.
  assert.equal(cells.length, 37 + 8);
});

test("the picture is one svg of a white square and one black path", () => {
  const svg = qrSvg(ADDRESS);
  const side = qrCells(ADDRESS).length;
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" [^>]*>.*<\/svg>$/s);
  assert.equal(svg.match(/<svg/g).length, 1);
  assert.ok(svg.includes(`viewBox="0 0 ${side} ${side}"`));
  assert.deepEqual(svg.match(/<rect [^>]*>/g), [`<rect width="${side}" height="${side}" fill="#ffffff"/>`]);
  const paths = svg.match(/<path [^>]*>/g);
  assert.equal(paths.length, 1);
  assert.match(paths[0], /^<path fill="#000000" d="(M\d+ \d+h\d+v1h-\d+z)+"\/>$/);
  // Nothing in the picture comes from the text itself.
  assert.ok(!svg.includes("clipboard"));
});

test("the path draws exactly the dark cells", () => {
  const cells = qrCells(ADDRESS);
  const drawn = cells.map((row) => row.map(() => false));
  for (const [, x, y, length] of qrSvg(ADDRESS).matchAll(/M(\d+) (\d+)h(\d+)v1/g))
    for (let at = 0; at < Number(length); at += 1) drawn[Number(y)][Number(x) + at] = true;
  assert.deepEqual(drawn, cells);
});

test("text too long for any QR code is refused", () => {
  assert.throws(() => qrCells("x".repeat(8000)), /too long for a QR code/);
});
