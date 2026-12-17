// Genera los íconos PNG de la PWA sin dependencias (codificador PNG propio).
// Uso: npm run icons
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const FONDO = [0xc2, 0x41, 0x0c];
const PIN = [0xff, 0xff, 0xff];
const CENTRO = [0x1c, 0x19, 0x17];

const tablaCRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = tablaCRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function bloque(tipo, datos) {
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length);
  const td = Buffer.concat([Buffer.from(tipo), datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([largo, td, crc]);
}
function png(tam, pixeles) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(tam, 0);
  ihdr.writeUInt32BE(tam, 4);
  ihdr[8] = 8; // bits
  ihdr[9] = 6; // RGBA
  const filas = Buffer.alloc((tam * 4 + 1) * tam);
  for (let y = 0; y < tam; y++) pixeles.copy(filas, y * (tam * 4 + 1) + 1, y * tam * 4, (y + 1) * tam * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloque('IHDR', ihdr),
    bloque('IDAT', deflateSync(filas, { level: 9 })),
    bloque('IEND', Buffer.alloc(0)),
  ]);
}

// Coordenadas normalizadas 0..1. escala < 1 deja margen (zona segura "maskable").
function dibujar(tam, { redondeado, escala }) {
  const px = Buffer.alloc(tam * tam * 4);
  const cx = 0.5, cy = 0.5 - 0.08 * escala, r = 0.24 * escala;
  const punta = [0.5, 0.5 + 0.34 * escala];
  const d = punta[1] - cy, th = Math.acos(r / d);
  const t1 = [cx - r * Math.sin(th), cy + r * Math.cos(th)];
  const t2 = [cx + r * Math.sin(th), cy + r * Math.cos(th)];
  const lado = (p, a, b) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const enTriangulo = (p) => {
    const s1 = lado(p, punta, t1), s2 = lado(p, t1, t2), s3 = lado(p, t2, punta);
    return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
  };
  const radioEsquina = 0.22;
  const enFondo = (x, y) => {
    if (!redondeado) return true;
    const qx = Math.max(Math.abs(x - 0.5) - (0.5 - radioEsquina), 0);
    const qy = Math.max(Math.abs(y - 0.5) - (0.5 - radioEsquina), 0);
    return qx * qx + qy * qy <= radioEsquina * radioEsquina;
  };
  const color = (x, y) => {
    if (!enFondo(x, y)) return null;
    const dc = Math.hypot(x - cx, y - cy);
    if (dc <= r * 0.42) return CENTRO;
    if (dc <= r || enTriangulo([x, y])) return PIN;
    return FONDO;
  };
  const N = 4; // supermuestreo para bordes suaves
  for (let y = 0; y < tam; y++) {
    for (let x = 0; x < tam; x++) {
      let R = 0, G = 0, B = 0, A = 0;
      for (let sy = 0; sy < N; sy++) {
        for (let sx = 0; sx < N; sx++) {
          const c = color((x + (sx + 0.5) / N) / tam, (y + (sy + 0.5) / N) / tam);
          if (!c) continue;
          R += c[0]; G += c[1]; B += c[2]; A++;
        }
      }
      const i = (y * tam + x) * 4;
      if (A) {
        px[i] = R / A; px[i + 1] = G / A; px[i + 2] = B / A;
        px[i + 3] = Math.round((A / (N * N)) * 255);
      }
    }
  }
  return png(tam, px);
}

const destino = new URL('../public/', import.meta.url);
mkdirSync(destino, { recursive: true });
const salidas = {
  'icon-192.png': dibujar(192, { redondeado: true, escala: 1 }),
  'icon-512.png': dibujar(512, { redondeado: true, escala: 1 }),
  'icon-maskable-512.png': dibujar(512, { redondeado: false, escala: 0.78 }),
  'apple-touch-icon.png': dibujar(180, { redondeado: false, escala: 0.9 }),
};
for (const [nombre, buf] of Object.entries(salidas)) {
  writeFileSync(new URL(nombre, destino), buf);
  console.log(`public/${nombre}: ${(buf.length / 1024).toFixed(1)} KB`);
}
