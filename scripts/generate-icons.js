// Generates PWA icons (public/icon-192.png, public/icon-512.png) by
// rasterizing the same design as app/icon.svg:
//   - Red (#C21807) rounded-square background (2-unit margin, 14-unit radius)
//   - White play-button triangle M26 20 L46 32 L26 44 Z (in 64-unit space)
// Uses the pure-JS fast-png encoder already present in node_modules.
const fs = require('fs');
const path = require('path');
const { encode } = require('fast-png');

const RED = [194, 24, 7, 255];
const WHITE = [255, 255, 255, 255];

// Triangle vertices in 64-unit SVG space.
const A = { x: 26, y: 20 };
const B = { x: 46, y: 32 };
const C = { x: 26, y: 44 };

function sign(px, py, ax, ay, bx, by) {
    return (px - bx) * (ay - by) - (ax - bx) * (py - by);
}

function inTriangle(px, py) {
    const d1 = sign(px, py, A.x, A.y, B.x, B.y);
    const d2 = sign(px, py, B.x, B.y, C.x, C.y);
    const d3 = sign(px, py, C.x, C.y, A.x, A.y);
    const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
    const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(hasNeg && hasPos);
}

// Rounded-rect test: rect x:[2,62] y:[2,62], corner radius 14 in 64-space.
function inRoundedRect(px, py) {
    const cx = 32;
    const cy = 32;
    const half = 30;
    const r = 14;
    const dx = Math.max(Math.abs(px - cx) - (half - r), 0);
    const dy = Math.max(Math.abs(py - cy) - (half - r), 0);
    return dx * dx + dy * dy <= r * r;
}

function generate(size) {
    const scale = size / 64;
    const data = new Uint8ClampedArray(size * size * 4);
    const SS = 3; // 3x supersampling for smooth edges.

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            let r = 0;
            let g = 0;
            let b = 0;
            let a = 0;
            for (let sy = 0; sy < SS; sy++) {
                for (let sx = 0; sx < SS; sx++) {
                    const px = (x + (sx + 0.5) / SS) / scale;
                    const py = (y + (sy + 0.5) / SS) / scale;
                    if (!inRoundedRect(px, py)) continue; // transparent outside bg
                    const col = inTriangle(px, py) ? WHITE : RED;
                    r += col[0];
                    g += col[1];
                    b += col[2];
                    a += 255;
                }
            }
            const n = SS * SS;
            const idx = (y * size + x) * 4;
            data[idx] = Math.round(r / n);
            data[idx + 1] = Math.round(g / n);
            data[idx + 2] = Math.round(b / n);
            data[idx + 3] = Math.round(a / n);
        }
    }

    const png = encode({ width: size, height: size, data: Buffer.from(data) });
    const outDir = path.join(__dirname, '..', 'public');
    fs.mkdirSync(outDir, { recursive: true });
    const out = path.join(outDir, `icon-${size}.png`);
    fs.writeFileSync(out, Buffer.from(png));
    console.log(`Wrote ${out}`);
}

generate(192);
generate(512);
