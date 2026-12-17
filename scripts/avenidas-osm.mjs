// Genera src/avenidas.js con el trazo real de las avenidas desde OpenStreetMap.
// Uso:
//   node scripts/avenidas-osm.mjs              (descarga de la API Overpass)
//   node scripts/avenidas-osm.mjs ruta/ways.json  (usa una descarga previa)
// Datos © colaboradores de OpenStreetMap, licencia ODbL.
import { readFile, writeFile } from 'node:fs/promises';

const AVENIDAS = [
  { nombre: 'Calle Real', color: '#2563eb', osm: ['Calle Real'] },
  { nombre: 'Av. Ferrocarril', color: '#0d9488', osm: ['Avenida Ferrocarril', 'Av. Ferrocarril'] },
  { nombre: 'Av. Huancavelica', color: '#9333ea', osm: ['Avenida Huancavelica', 'Av. Huancavelica'] },
];
const CAJA = '-12.14,-75.27,-11.98,-75.15'; // Huancayo, El Tambo y Chilca
const TOLERANCIA_M = 4;

async function descargar() {
  const nombres = AVENIDAS.flatMap((a) => a.osm).map((n) => n.replace('.', '\\.')).join('|');
  const consulta = `[out:json][timeout:90];way["highway"]["name"~"^(${nombres})$"](${CAJA});out tags geom;`;
  for (let intento = 0, espera = 5000; intento < 6; intento++, espera *= 2) {
    const r = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: new URLSearchParams({ data: consulta }),
    });
    if (r.ok) return r.json();
    console.warn(`Overpass respondió ${r.status}; reintento en ${espera / 1000} s`);
    await new Promise((ok) => setTimeout(ok, espera));
  }
  throw new Error('Overpass no respondió');
}

const igual = (a, b) => a[0] === b[0] && a[1] === b[1];

// Une tramos que comparten extremos en líneas continuas.
function unir(tramos) {
  const libres = tramos.map((t) => [...t]);
  const lineas = [];
  while (libres.length) {
    let linea = libres.pop();
    let cambio = true;
    while (cambio) {
      cambio = false;
      for (let i = 0; i < libres.length; i++) {
        const t = libres[i];
        const ini = linea[0], fin = linea.at(-1);
        if (igual(fin, t[0])) linea = linea.concat(t.slice(1));
        else if (igual(fin, t.at(-1))) linea = linea.concat([...t].reverse().slice(1));
        else if (igual(ini, t.at(-1))) linea = t.slice(0, -1).concat(linea);
        else if (igual(ini, t[0])) linea = [...t].reverse().slice(0, -1).concat(linea);
        else continue;
        libres.splice(i, 1);
        cambio = true;
        break;
      }
    }
    lineas.push(linea);
  }
  return lineas;
}

// Douglas-Peucker en metros (proyección local equirectangular).
function simplificar(puntos, tol) {
  if (puntos.length < 3) return puntos;
  const kx = 111320 * Math.cos((puntos[0][0] * Math.PI) / 180), ky = 110540;
  const xy = puntos.map(([lat, lng]) => [lng * kx, lat * ky]);
  const marcar = new Uint8Array(puntos.length);
  marcar[0] = marcar[puntos.length - 1] = 1;
  const pila = [[0, puntos.length - 1]];
  while (pila.length) {
    const [a, b] = pila.pop();
    const [ax, ay] = xy[a], [bx, by] = xy[b];
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1;
    let max = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * xy[i][0] - dx * xy[i][1] + bx * ay - by * ax) / l;
      if (d > max) [max, idx] = [d, i];
    }
    if (max > tol) {
      marcar[idx] = 1;
      pila.push([a, idx], [idx, b]);
    }
  }
  return puntos.filter((_, i) => marcar[i]);
}

// Eje central de un corredor: proyecta todos los puntos sobre su dirección principal,
// los agrupa cada PASO_EJE_M metros y promedia. Une calzadas dobles y tramos sueltos
// en una sola línea continua, que se usa para estimar rutas y ubicar reportes.
const PASO_EJE_M = 120;
function calcularEje(tramos) {
  const lat0 = tramos[0][0][0];
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110540;
  // Densifica cada 15 m para que todos los grupos tengan puntos
  const pts = [];
  for (const t of tramos) {
    for (let i = 1; i < t.length; i++) {
      const [a, b] = [t[i - 1], t[i]];
      const n = Math.max(1, Math.ceil(Math.hypot((b[1] - a[1]) * kx, (b[0] - a[0]) * ky) / 15));
      for (let k = 0; k < n; k++) pts.push([(a[1] + ((b[1] - a[1]) * k) / n) * kx, (a[0] + ((b[0] - a[0]) * k) / n) * ky]);
    }
  }
  const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length, my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const [x, y] of pts) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const [ux, uy] = [Math.cos(ang), Math.sin(ang)];
  const grupos = new Map();
  for (const [x, y] of pts) {
    const g = Math.floor(((x - mx) * ux + (y - my) * uy) / PASO_EJE_M);
    const acc = grupos.get(g) || [0, 0, 0];
    grupos.set(g, [acc[0] + x, acc[1] + y, acc[2] + 1]);
  }
  const eje = [...grupos.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, [x, y, n]]) => [+(y / n / ky).toFixed(5), +(x / n / kx).toFixed(5)]);
  // Orden sur -> norte para que todos los ejes vayan en el mismo sentido
  if (eje[0][0] > eje.at(-1)[0]) eje.reverse();
  return simplificar(eje, 10);
}

const datos = process.argv[2] ? JSON.parse(await readFile(process.argv[2], 'utf8')) : await descargar();

const salida = AVENIDAS.map(({ nombre, color, osm }) => {
  const tramos = datos.elements
    .filter((w) => osm.includes(w.tags?.name))
    .map((w) => w.geometry.map((g) => [+g.lat.toFixed(5), +g.lon.toFixed(5)]));
  const lineas = unir(tramos).map((l) => simplificar(l, TOLERANCIA_M)).filter((l) => l.length > 1);
  const eje = calcularEje(tramos);
  console.log(`${nombre}: ${tramos.length} tramos OSM -> ${lineas.length} líneas, ${lineas.flat().length} puntos; eje ${eje.length} puntos`);
  return { nombre, color, lineas, eje };
});

const js =
  '// Generado por scripts/avenidas-osm.mjs. No editar a mano.\n' +
  '// Datos © colaboradores de OpenStreetMap (ODbL): https://www.openstreetmap.org/copyright\n' +
  `export const AVENIDAS = ${JSON.stringify(salida)};\n`;
await writeFile(new URL('../src/avenidas.js', import.meta.url), js);
console.log(`src/avenidas.js: ${(js.length / 1024).toFixed(1)} KB`);
