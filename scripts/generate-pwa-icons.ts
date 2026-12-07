/**
 * Deterministic PWA icon generator (P4-S5).
 *
 * Writes the installed-app icons used by `public/manifest.webmanifest`. The artwork is the official
 * The Scenes mark: `public/brand/the-scenes-mark.svg` is the single source of truth, this script
 * parses its path, rasterises it with 4x4 supersampling and composes it over the brand indigo
 * gradient. PNG bytes are produced with the Node zlib module, so the repository adds no image
 * dependency and never ships a binary that cannot be rebuilt.
 *
 * Usage: bun scripts/generate-pwa-icons.ts
 */
import { deflateSync } from "node:zlib";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

type Rgb = readonly [number, number, number];
type Point = readonly [number, number];

const TOP: Rgb = [67, 56, 202]; // indigo-700
const BOTTOM: Rgb = [30, 27, 75]; // indigo-950
const MARK: Rgb = [255, 255, 255];

const SAMPLE = 4; // supersampling grid per pixel, per axis

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBytes = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])), 0);
  return Buffer.concat([length, typeBytes, data, crc]);
}

/** Encode an RGBA buffer as a PNG. */
function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // no filter
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }

  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * Flatten the mark path into polygons. The mark is authored as absolute `M`/`C`/`Z` only, which is
 * all this needs to support; anything else is a programming error worth failing loudly on.
 */
function flattenMark(path: string): { polygons: Point[][]; width: number; height: number } {
  const tokens = path.match(/[MCZ]|-?\d+(?:\.\d+)?/g) ?? [];
  const polygons: Point[][] = [];
  let current: Point[] = [];
  let command = "";
  let index = 0;
  let x = 0;
  let y = 0;

  const next = () => Number(tokens[index++]);

  while (index < tokens.length) {
    const token = tokens[index];
    if (/^[MCZ]$/.test(token)) {
      command = token;
      index += 1;
      if (command === "Z") {
        if (current.length > 2) polygons.push(current);
        current = [];
      } else if (command === "M") {
        x = next();
        y = next();
        current = [[x, y]];
      }
      continue;
    }
    if (command !== "C") {
      throw new Error(`Unsupported path command before coordinate ${token}`);
    }
    const c1x = next();
    const c1y = next();
    const c2x = next();
    const c2y = next();
    const endX = next();
    const endY = next();
    for (let step = 1; step <= 12; step += 1) {
      const t = step / 12;
      const u = 1 - t;
      current.push([
        u * u * u * x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * endX,
        u * u * u * y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * endY,
      ]);
    }
    x = endX;
    y = endY;
  }
  if (current.length > 2) polygons.push(current);

  const xs = polygons.flat().map((point) => point[0]);
  const ys = polygons.flat().map((point) => point[1]);
  return {
    polygons,
    width: Math.max(...xs),
    height: Math.max(...ys),
  };
}

/**
 * Compose one icon: brand gradient plate, official mark in white, centred.
 * `markHeight` is the share of the canvas the mark occupies, which the maskable target shrinks so
 * the mark stays inside the platform safe zone.
 */
function drawIcon(
  size: number,
  markHeight: number,
  mark: { polygons: Point[][]; width: number; height: number },
): Uint8Array {
  const rgba = new Uint8Array(size * size * 4);
  const scale = (size * markHeight) / mark.height;
  const offsetX = (size - mark.width * scale) / 2;
  const offsetY = (size - mark.height * scale) / 2;

  // Pre-flatten the polygons in device space so the inner loop stays cheap.
  const edges = mark.polygons.map((polygon) =>
    polygon.map((point): Point => [offsetX + point[0] * scale, offsetY + point[1] * scale]),
  );

  const step = 1 / SAMPLE;
  const scanLines: number[][] = [];

  for (let y = 0; y < size; y += 1) {
    const mix = y / (size - 1);
    const background: Rgb = [
      Math.round(TOP[0] + (BOTTOM[0] - TOP[0]) * mix),
      Math.round(TOP[1] + (BOTTOM[1] - TOP[1]) * mix),
      Math.round(TOP[2] + (BOTTOM[2] - TOP[2]) * mix),
    ];

    // One crossing list per sub-scanline, shared by every sub-column on this row.
    for (let sy = 0; sy < SAMPLE; sy += 1) {
      const scanY = y + (sy + 0.5) * step;
      const crossings: number[] = [];
      for (const polygon of edges) {
        for (let i = 0; i < polygon.length; i += 1) {
          const a = polygon[i];
          const b = polygon[(i + 1) % polygon.length];
          if ((a[1] <= scanY && b[1] > scanY) || (b[1] <= scanY && a[1] > scanY)) {
            crossings.push(a[0] + ((scanY - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
          }
        }
      }
      crossings.sort((left, right) => left - right);
      scanLines[sy] = crossings;
    }

    for (let x = 0; x < size; x += 1) {
      let hits = 0;
      for (let sy = 0; sy < SAMPLE; sy += 1) {
        const crossings = scanLines[sy];
        for (let sx = 0; sx < SAMPLE; sx += 1) {
          const sampleX = x + (sx + 0.5) * step;
          let inside = false;
          for (let k = 0; k + 1 < crossings.length; k += 2) {
            if (sampleX >= crossings[k] && sampleX < crossings[k + 1]) {
              inside = true;
              break;
            }
          }
          if (inside) hits += 1;
        }
      }
      const alpha = hits / (SAMPLE * SAMPLE);
      const offset = (y * size + x) * 4;
      rgba[offset] = Math.round(background[0] + (MARK[0] - background[0]) * alpha);
      rgba[offset + 1] = Math.round(background[1] + (MARK[1] - background[1]) * alpha);
      rgba[offset + 2] = Math.round(background[2] + (MARK[2] - background[2]) * alpha);
      rgba[offset + 3] = 255;
    }
  }
  return rgba;
}

const markSource = readFileSync(
  join(process.cwd(), "public", "brand", "the-scenes-mark.svg"),
  "utf8",
);
const pathData = markSource.match(/\sd="([^"]+)"/)?.[1];
if (!pathData) {
  throw new Error("public/brand/the-scenes-mark.svg has no path data");
}
const mark = flattenMark(pathData);

const outputDir = join(process.cwd(), "public", "icons");
mkdirSync(outputDir, { recursive: true });

const targets: ReadonlyArray<{ file: string; size: number; markHeight: number }> = [
  { file: "icon-192.png", size: 192, markHeight: 0.6 },
  { file: "icon-512.png", size: 512, markHeight: 0.6 },
  { file: "icon-512-maskable.png", size: 512, markHeight: 0.46 },
  { file: "apple-touch-icon.png", size: 180, markHeight: 0.6 },
];

for (const target of targets) {
  const png = encodePng(target.size, target.size, drawIcon(target.size, target.markHeight, mark));
  const path = join(outputDir, target.file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, png);
  console.info(`wrote ${path} (${png.length} bytes)`);
}
