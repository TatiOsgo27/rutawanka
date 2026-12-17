// Lugares conocidos para los campos de origen y destino (funcionan sin conexión).
// Coordenadas de OpenStreetMap / Nominatim (© colaboradores de OpenStreetMap, ODbL).
import { LIMITES } from './config.js';

export const LUGARES = [
  { nombre: 'Plaza de la Constitución', p: [-12.06805, -75.21007] },
  { nombre: 'Plaza Huamanmarca', p: [-12.07085, -75.20832] },
  { nombre: 'C.C. Real Plaza', p: [-12.06748, -75.20488] },
  { nombre: 'Mercado Modelo', p: [-12.07182, -75.20524] },
  { nombre: 'Mercado Mayorista', p: [-12.07304, -75.20502] },
  { nombre: 'Estadio Huancayo', p: [-12.0727, -75.20196] },
  { nombre: 'Coliseo Wanka', p: [-12.07789, -75.211] },
  { nombre: 'Terminal Terrestre Los Andes', p: [-12.06113, -75.20889] },
  { nombre: 'Hospital Daniel Alcides Carrión', p: [-12.07301, -75.22175] },
  { nombre: 'Hospital El Carmen', p: [-12.07029, -75.21417] },
  { nombre: 'Hospital Ramiro Prialé (EsSalud)', p: [-12.05171, -75.22866] },
  { nombre: 'Universidad Nacional del Centro (UNCP)', p: [-12.03341, -75.23871] },
  { nombre: 'Universidad Continental', p: [-12.04799, -75.19868] },
  { nombre: 'Universidad Peruana Los Andes', p: [-12.04262, -75.18991] },
  { nombre: 'Parque de la Identidad Huanca', p: [-12.04922, -75.19782] },
  { nombre: 'Parque de los Sombreros', p: [-12.0563, -75.21355] },
  { nombre: 'Parque Peñaloza', p: [-12.07219, -75.18934] },
  { nombre: 'Torre Torre', p: [-12.05912, -75.18382] },
  { nombre: 'Municipalidad de El Tambo', p: [-12.05713, -75.21766] },
  { nombre: 'Municipalidad de Chilca', p: [-12.08683, -75.2084] },
];

const normalizar = (t) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').trim();

/** Busca un lugar conocido por nombre (sin importar tildes ni mayúsculas). */
export function buscarLugar(texto) {
  const q = normalizar(texto);
  if (!q) return null;
  return (
    LUGARES.find((l) => normalizar(l.nombre) === q) ||
    LUGARES.find((l) => normalizar(l.nombre).includes(q) || q.includes(normalizar(l.nombre)))
  );
}

// Destinos frecuentes (accesos rápidos del pasajero)
export const FRECUENTES = [
  ['🎓', 'UNCP', 'Universidad Nacional del Centro (UNCP)'],
  ['🛍️', 'Real Plaza', 'C.C. Real Plaza'],
  ['🚌', 'Terminal', 'Terminal Terrestre Los Andes'],
  ['🥬', 'Mercado Modelo', 'Mercado Modelo'],
  ['🏥', 'Hosp. Carrión', 'Hospital Daniel Alcides Carrión'],
  ['🎓', 'Continental', 'Universidad Continental'],
  ['⛪', 'Plaza', 'Plaza de la Constitución'],
];

/** Busca una dirección en OpenStreetMap (Nominatim), limitada a Huancayo. */
export async function geocodificar(texto) {
  if (!navigator.onLine) return null;
  const [[s, o], [n, e]] = LIMITES;
  const url =
    'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=pe&bounded=1&accept-language=es' +
    `&viewbox=${o},${n},${e},${s}&q=${encodeURIComponent(`${texto}, Huancayo`)}`;
  try {
    const [d] = await (await fetch(url)).json();
    return d ? { nombre: d.display_name.split(',').slice(0, 2).join(','), p: [+d.lat, +d.lon] } : null;
  } catch {
    return null;
  }
}

/** Texto escrito → {nombre, p}: primero la lista de lugares, luego OpenStreetMap. */
export async function resolverTexto(texto) {
  const t = texto.trim();
  if (!t) return null;
  const l = buscarLugar(t);
  return l ? { nombre: l.nombre, p: l.p } : geocodificar(t);
}
