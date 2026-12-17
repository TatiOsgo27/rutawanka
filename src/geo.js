// Geometría simple en metros (proyección local, suficiente para una ciudad).
import { AVENIDAS } from './avenidas.js';

const KY = 110540;
const KX = 111320 * Math.cos((12.07 * Math.PI) / 180);
const xy = ([lat, lng]) => [lng * KX, lat * KY];

export const distancia = (a, b) => {
  const [ax, ay] = xy(a), [bx, by] = xy(b);
  return Math.hypot(bx - ax, by - ay);
};

export const largo = (linea) => linea.slice(1).reduce((s, p, i) => s + distancia(linea[i], p), 0);

/** Punto de la línea más cercano a p: distancia, posición s (m desde el inicio) y el punto. */
export function proyectar(p, linea) {
  const [px, py] = xy(p);
  let mejor = { dist: Infinity, s: 0, punto: linea[0] };
  let acumulado = 0;
  for (let i = 1; i < linea.length; i++) {
    const [ax, ay] = xy(linea[i - 1]), [bx, by] = xy(linea[i]);
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, l = Math.sqrt(l2);
    const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
    const qx = ax + t * dx, qy = ay + t * dy;
    const d = Math.hypot(px - qx, py - qy);
    if (d < mejor.dist) mejor = { dist: d, s: acumulado + t * l, punto: [qy / KY, qx / KX] };
    acumulado += l;
  }
  return mejor;
}

/** Punto situado a s metros del inicio de la línea. */
export function puntoEnS(linea, s) {
  let acumulado = 0;
  for (let i = 1; i < linea.length; i++) {
    const l = distancia(linea[i - 1], linea[i]);
    if (acumulado + l >= s) {
      const t = l ? (s - acumulado) / l : 0;
      const [a, b] = [linea[i - 1], linea[i]];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    acumulado += l;
  }
  return linea.at(-1);
}

/** Tramo de la línea entre s1 y s2 (en el orden s1 -> s2). */
export function tramo(linea, s1, s2) {
  const [desde, hasta] = s1 <= s2 ? [s1, s2] : [s2, s1];
  const puntos = [puntoEnS(linea, desde)];
  let acumulado = 0;
  for (let i = 1; i < linea.length; i++) {
    acumulado += distancia(linea[i - 1], linea[i]);
    if (acumulado > desde && acumulado < hasta) puntos.push(linea[i]);
  }
  puntos.push(puntoEnS(linea, hasta));
  return s1 <= s2 ? puntos : puntos.reverse();
}

/** Nombre de la avenida principal a menos de maxMetros del punto, o null. */
export function avenidaCercana(p, maxMetros = 60) {
  let mejor = null, mejorDist = maxMetros;
  for (const av of AVENIDAS) {
    for (const linea of av.lineas) {
      const { dist } = proyectar(p, linea);
      if (dist < mejorDist) [mejor, mejorDist] = [av.nombre, dist];
    }
  }
  return mejor;
}
