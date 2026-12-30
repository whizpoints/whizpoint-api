/**
 * Generates the web/email/favicon/document brand assets from the source artwork.
 *
 * Sources:
 *  - logo.png   : full logo (circular W emblem + Whizpoint wordmark + tagline)
 *  - logo_w.png : standalone W emblem
 *
 * Usage: npm run brand:build
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fullSource = path.join(root, 'logo.png');
const emblemSource = path.join(root, 'logo_w.png');
const outDir = path.join(root, 'public', 'brand');
fs.mkdirSync(outDir, { recursive: true });

const fullMeta = await sharp(fullSource).metadata();
if (!fullMeta.width || !fullMeta.height) throw new Error('Could not read logo.png');

// Full logo, sized for website header / emails / login / footer / docs.
const logoWidth = 1200;
const logoHeight = Math.round((logoWidth * fullMeta.height) / fullMeta.width);
const fullLogo = await sharp(fullSource).resize(logoWidth, logoHeight).png({ compressionLevel: 9 }).toBuffer();
await fs.promises.writeFile(path.join(outDir, 'logo.png'), fullLogo);

// Dark-surface variant: keep the emblem intact, turn navy wordmark/tagline white.
// Measured from logo.png: emblem occupies x=99..628 of 2172; wordmark starts at x=656.
const { data, info } = await sharp(fullLogo).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const splitX = Math.round((650 / 2172) * logoWidth);
for (let y = 0; y < info.height; y++) {
  for (let x = splitX; x < info.width; x++) {
    const i = (y * info.width + x) * 4;
    const alpha = data[i + 3];
    if (!alpha) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const isGold = r > 120 && g > 80 && b < 120;
    if (!isGold) {
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
    }
  }
}
await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
  .png({ compressionLevel: 9 })
  .toFile(path.join(outDir, 'logo-light.png'));

// W emblem only (square, transparent background): favicon + WhatsApp documents.
const emblem = await sharp(emblemSource)
  .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png({ compressionLevel: 9 })
  .toBuffer();
await fs.promises.writeFile(path.join(outDir, 'emblem.png'), emblem);
for (const size of [180, 64, 32]) {
  await sharp(emblem).resize(size, size).png({ compressionLevel: 9 }).toFile(path.join(outDir, `emblem-${size}.png`));
}

// ICO with a 32x32 PNG payload (supported by all modern browsers).
const ico32 = await fs.promises.readFile(path.join(outDir, 'emblem-32.png'));
const header = Buffer.alloc(6 + 16);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(1, 4); // count
header.writeUInt8(32, 6); // width
header.writeUInt8(32, 7); // height
header.writeUInt8(0, 8); // palette
header.writeUInt8(0, 9); // reserved
header.writeUInt16LE(1, 10); // planes
header.writeUInt16LE(32, 12); // bpp
header.writeUInt32LE(ico32.length, 14);
header.writeUInt32LE(22, 18);
await fs.promises.writeFile(path.join(outDir, 'favicon.ico'), Buffer.concat([header, ico32]));

console.log('Generated brand assets in public/brand:', fs.readdirSync(outDir).join(', '));
