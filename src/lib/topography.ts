/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Contour lines for the "topography" backdrop: a slowly shifting 3D noise field sampled
// on a coarse grid, traced into lines of equal height with marching squares.

const CELL = 16; // px between height samples
const FEATURE_SIZE = 360; // px, roughly the width of a hill
const LEVEL_STEP = 0.085; // height between neighbouring lines
const MAJOR_EVERY = 4; // every nth line is drawn heavier, like a printed map
const CURSOR_REACH = 120; // px, width of the hill raised under the cursor
const CURSOR_HEIGHT = 0.24;
const RIPPLE_WIDTH = 26;
const RIPPLE_HEIGHT = 0.16;

interface Point {
  x: number;
  y: number;
}

interface Ripple extends Point {
  radius: number;
  alpha: number;
}

// Shuffled per page load, so every new tab opens on different terrain
const PERM = (() => {
  const base = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [base[i], base[j]] = [base[j], base[i]];
  }
  return Uint8Array.from([...base, ...base]);
})();

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function grad(hash: number, x: number, y: number, z: number): number {
  const h = hash & 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
}

// Classic Perlin noise, about -0.8 to 0.8
function noise(x: number, y: number, z: number): number {
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  const fz = Math.floor(z);
  const xi = fx & 255;
  const yi = fy & 255;
  const zi = fz & 255;
  x -= fx;
  y -= fy;
  z -= fz;
  const u = fade(x);
  const v = fade(y);
  const w = fade(z);
  const a = PERM[xi] + yi;
  const b = PERM[xi + 1] + yi;
  const aa = PERM[a] + zi;
  const ab = PERM[a + 1] + zi;
  const ba = PERM[b] + zi;
  const bb = PERM[b + 1] + zi;
  return lerp(
    lerp(
      lerp(grad(PERM[aa], x, y, z), grad(PERM[ba], x - 1, y, z), u),
      lerp(grad(PERM[ab], x, y - 1, z), grad(PERM[bb], x - 1, y - 1, z), u),
      v,
    ),
    lerp(
      lerp(
        grad(PERM[aa + 1], x, y, z - 1),
        grad(PERM[ba + 1], x - 1, y, z - 1),
        u,
      ),
      lerp(
        grad(PERM[ab + 1], x, y - 1, z - 1),
        grad(PERM[bb + 1], x - 1, y - 1, z - 1),
        u,
      ),
      v,
    ),
    w,
  );
}

let heights = new Float32Array(0);

// Traces the terrain at time `t` (seconds). The cursor raises a hill beneath it
// (`cursorStrength` 0-1 eases that in and out) and click ripples travel through as a
// ridge, so the lines bend around both.
export function traceContours(
  width: number,
  height: number,
  t: number,
  cursor: Point,
  cursorStrength: number,
  ripples: Ripple[],
): { minor: Path2D; major: Path2D } {
  const cols = Math.ceil(width / CELL) + 1;
  const rows = Math.ceil(height / CELL) + 1;
  if (heights.length < cols * rows) heights = new Float32Array(cols * rows);

  const drift = t * 0.008;
  const morph = t * 0.022;
  for (let r = 0; r < rows; r++) {
    const y = r * CELL;
    for (let c = 0; c < cols; c++) {
      const x = c * CELL;
      const nx = x / FEATURE_SIZE + drift;
      const ny = y / FEATURE_SIZE;
      let h =
        noise(nx, ny, morph) + 0.3 * noise(nx * 2.3, ny * 2.3, morph * 1.4 + 9);

      if (cursorStrength > 0.01) {
        const d2 = (x - cursor.x) ** 2 + (y - cursor.y) ** 2;
        h +=
          CURSOR_HEIGHT *
          cursorStrength *
          Math.exp(-d2 / (CURSOR_REACH * CURSOR_REACH));
      }
      for (const ripple of ripples) {
        const off =
          (Math.hypot(x - ripple.x, y - ripple.y) - ripple.radius) /
          RIPPLE_WIDTH;
        if (Math.abs(off) < 3)
          h += RIPPLE_HEIGHT * ripple.alpha * Math.exp(-off * off);
      }
      heights[r * cols + c] = h;
    }
  }

  const minor = new Path2D();
  const major = new Path2D();
  // Crossing points of the current line on the cell's top, right, bottom, left edges
  const px = [0, 0, 0, 0];
  const py = [0, 0, 0, 0];

  for (let r = 0; r < rows - 1; r++) {
    const y = r * CELL;
    for (let c = 0; c < cols - 1; c++) {
      const x = c * CELL;
      const i = r * cols + c;
      const tl = heights[i];
      const tr = heights[i + 1];
      const bl = heights[i + cols];
      const br = heights[i + cols + 1];
      const first = Math.ceil(Math.min(tl, tr, bl, br) / LEVEL_STEP);
      const last = Math.floor(Math.max(tl, tr, bl, br) / LEVEL_STEP);

      for (let n = first; n <= last; n++) {
        const level = n * LEVEL_STEP;
        let count = 0;
        if (tl < level !== tr < level) {
          px[count] = x + (CELL * (level - tl)) / (tr - tl);
          py[count++] = y;
        }
        if (tr < level !== br < level) {
          px[count] = x + CELL;
          py[count++] = y + (CELL * (level - tr)) / (br - tr);
        }
        if (bl < level !== br < level) {
          px[count] = x + (CELL * (level - bl)) / (br - bl);
          py[count++] = y + CELL;
        }
        if (tl < level !== bl < level) {
          px[count] = x;
          py[count++] = y + (CELL * (level - tl)) / (bl - tl);
        }
        const path = n % MAJOR_EVERY === 0 ? major : minor;
        // Two crossings make one segment; a saddle has four and makes two
        for (let k = 0; k + 1 < count; k += 2) {
          path.moveTo(px[k], py[k]);
          path.lineTo(px[k + 1], py[k + 1]);
        }
      }
    }
  }
  return { minor, major };
}
