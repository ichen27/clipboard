// The QR code for a form's address. The encoding is Project Nayuki's library (qrcodegen.js);
// what is here is how the app draws it. Nothing here touches the page, so all of it is tested
// (tests/qr.test.mjs).
import { qrcodegen } from "./qrcodegen.js";

/** Light cells around the code. A phone needs four to find it. */
export const QUIET = 4;

/**
 * The code as rows of cells, margin included: cells[y][x] is true for a dark cell.
 * Error correction M: about 15% of the code can be covered or damaged and still read.
 */
export function qrCells(text) {
  let made;
  try {
    made = qrcodegen.QrCode.encodeText(text, qrcodegen.QrCode.Ecc.MEDIUM);
  } catch (error) {
    // The library's one refusal: more data than the largest code holds.
    if (error instanceof RangeError) throw new RangeError("That is too long for a QR code.");
    throw error;
  }
  const side = made.size + QUIET * 2;
  return Array.from({ length: side }, (_, y) =>
    Array.from({ length: side }, (_, x) => made.getModule(x - QUIET, y - QUIET)),
  );
}

/** The code as an SVG file's text: black on white, each run of dark cells in a row one bar. */
export function qrSvg(text) {
  const cells = qrCells(text);
  const side = cells.length;
  let path = "";
  cells.forEach((row, y) => {
    for (let x = 0; x < side; x += 1) {
      if (!row[x]) continue;
      let length = 1;
      while (row[x + length]) length += 1;
      path += `M${x} ${y}h${length}v1h-${length}z`;
      x += length;
    }
  });
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${side * 8}" height="${side * 8}" viewBox="0 0 ${side} ${side}" shape-rendering="crispEdges">` +
    `<rect width="${side}" height="${side}" fill="#ffffff"/>` +
    `<path fill="#000000" d="${path}"/></svg>`
  );
}
