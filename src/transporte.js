// Transporte público (combis y cústers) y tarifas referenciales.
// Las líneas siguen los 3 corredores. Son recorridos REFERENCIALES: las rutas
// autorizadas de cada empresa se cargarán con la Municipalidad Provincial de Huancayo.
import { AVENIDAS } from './avenidas.js';
import { LUGARES } from './lugares.js';
import { TARIFAS, VEL_CAMINAR_KMH, MAX_CAMINAR_M } from './config.js';
import { distancia, proyectar, puntoEnS, tramo, largo } from './geo.js';
import { horaPunta, esNoche, recientes, estadoTramo } from './analisis.js';

const RODEO_A_PIE = 1.25;
const VEL_BUS = 20; // km/h con paradas incluidas, sin incidentes
// Demora que suma cada incidente reportado en el tramo (el resto del recorrido va normal)
const DEMORA_MIN = { trafico: 2, accidente: 5, bloqueo: 8 };
const DEMORA_MAX_MIN = 25;
const FACTOR_HORA_PUNTA = 1.3;
const ENTRE_PARADEROS_M = 450;

const zona = ([lat]) => (lat < -12.08 ? 'Chilca' : lat > -12.06 ? 'El Tambo' : 'Centro');

const DATOS = [
  { codigo: 'CR', corredor: 'Calle Real', tipo: 'Combi', frecuencia: [3, 5], horario: '05:00–22:30' },
  { codigo: 'FC', corredor: 'Av. Ferrocarril', tipo: 'Combi y cúster', frecuencia: [4, 6], horario: '05:00–23:00' },
  { codigo: 'HV', corredor: 'Av. Huancavelica', tipo: 'Combi', frecuencia: [4, 7], horario: '05:30–22:00' },
];

function crearParaderos(eje, codigo) {
  const total = largo(eje);
  const n = Math.max(2, Math.round(total / ENTRE_PARADEROS_M) + 1);
  const usados = new Set();
  return Array.from({ length: n }, (_, i) => {
    const s = (total * i) / (n - 1);
    const p = puntoEnS(eje, s);
    // Nombre del lugar conocido más cercano (a menos de 350 m), si no se repite
    const cerca = LUGARES.map((l) => ({ l, d: distancia(l.p, p) })).filter((x) => x.d < 350).sort((a, b) => a.d - b.d)[0];
    let nombre = cerca && !usados.has(cerca.l.nombre) ? cerca.l.nombre : null;
    if (nombre) usados.add(nombre);
    nombre ??= `${zona(p)} · paradero ${codigo}-${String(i + 1).padStart(2, '0')}`;
    return { id: `${codigo}-${i + 1}`, nombre, p, s };
  });
}

export const LINEAS = DATOS.map((d) => {
  const av = AVENIDAS.find((a) => a.nombre === d.corredor);
  const eje = av.eje;
  const desde = zona(eje[0]), hasta = zona(eje.at(-1));
  const paraderos = crearParaderos(eje, d.codigo);
  return {
    ...d,
    color: av.color,
    eje,
    lineas: av.lineas,
    metros: largo(eje),
    desde,
    hasta,
    nombre: `${d.corredor}`,
    sentidos: `${desde} ⇄ ${hasta}`,
    paraderos,
  };
});

export const lineaPorCodigo = (c) => LINEAS.find((l) => l.codigo === c);

const minCaminar = (m) => (m / 1000 / VEL_CAMINAR_KMH) * 60;
const redondear = (x, paso = 0.5) => Math.round(x / paso) * paso;
export const soles = (x) => `S/ ${x.toFixed(2).replace(/\.00$/, '')}`;

function paraderoCercano(linea, s) {
  return linea.paraderos.reduce((m, p) => (Math.abs(p.s - s) < Math.abs(m.s - s) ? p : m));
}

/** Tiempo de viaje en bus por un tramo, con tráfico actual y "normal" (sin reportes ni hora punta). */
function tiempoBus(linea, s1, s2, ventana, factor) {
  const metros = Math.abs(s2 - s1);
  const { enTramo, hayBloqueo, nivel } = estadoTramo(linea.eje, s1, s2, ventana);
  const normal = (metros / 1000 / VEL_BUS) * 60;
  const incidentes = Math.min(DEMORA_MAX_MIN, enTramo.reduce((t, r) => t + (DEMORA_MIN[r.tipo] || 0), 0));
  const ahora = normal * factor + incidentes;
  return { metros, enTramo, hayBloqueo, nivel, minutos: ahora, normal };
}

/** Estado de una línea completa ahora mismo (para el catálogo de líneas). */
export function estadoLinea(linea, reportes, ahora = Date.now()) {
  const factor = horaPunta(new Date(ahora)).activa ? FACTOR_HORA_PUNTA : 1;
  const t = tiempoBus(linea, 0, linea.metros, recientes(reportes, undefined, ahora), factor);
  return { ...t, minutos: Math.round(t.minutos), normal: Math.round(t.normal), demora: Math.max(0, Math.round(t.minutos - t.normal)) };
}

/**
 * Opciones en combi de origen a destino: caminar al paradero, esperar, viajar y caminar al destino.
 * Devuelve hasta 3 opciones ordenadas por tiempo total.
 */
export function viajesEnBus(origen, destino, reportes, ahora = Date.now()) {
  const hp = horaPunta(new Date(ahora)).activa;
  const factor = hp ? FACTOR_HORA_PUNTA : 1;
  const ventana = recientes(reportes, undefined, ahora);
  const opciones = [];

  for (const linea of LINEAS) {
    const a = proyectar(origen, linea.eje);
    const b = proyectar(destino, linea.eje);
    const subir = paraderoCercano(linea, a.s);
    const bajar = paraderoCercano(linea, b.s);
    if (subir === bajar) continue;
    const caminar1 = distancia(origen, subir.p) * RODEO_A_PIE;
    const caminar2 = distancia(bajar.p, destino) * RODEO_A_PIE;
    if (caminar1 > MAX_CAMINAR_M || caminar2 > MAX_CAMINAR_M) continue;
    const bus = tiempoBus(linea, subir.s, bajar.s, ventana, factor);
    if (bus.metros < 600) continue;

    const espera = ((linea.frecuencia[0] + linea.frecuencia[1]) / 2 / 2) * (hp ? 0.8 : 1);
    const aPie = minCaminar(caminar1 + caminar2);
    const total = Math.max(1, Math.round(aPie + espera + bus.minutos));
    const paradas = linea.paraderos.filter((p) => p.s > Math.min(subir.s, bajar.s) && p.s < Math.max(subir.s, bajar.s)).length;
    opciones.push({
      linea,
      subir,
      bajar,
      direccion: bajar.s > subir.s ? linea.hasta : linea.desde,
      caminar1,
      caminar2,
      minCaminar1: Math.max(1, Math.round(minCaminar(caminar1))),
      minCaminar2: Math.max(1, Math.round(minCaminar(caminar2))),
      espera: Math.round(espera),
      minBus: Math.max(1, Math.round(bus.minutos)),
      demora: Math.max(0, Math.round(bus.minutos - bus.normal)),
      nivel: bus.nivel,
      incidentes: bus.enTramo,
      hayBloqueo: bus.hayBloqueo,
      paradas,
      minutos: total,
      tarifa: bus.metros > 6000 ? TARIFAS.combiLargo : TARIFAS.combi,
      geometria: {
        caminar1: [origen, subir.p],
        bus: tramo(linea.eje, subir.s, bajar.s),
        caminar2: [bajar.p, destino],
      },
    });
  }
  return opciones.sort((x, y) => x.minutos - y.minutos).slice(0, 3);
}

/** Tarifa justa referencial de taxi: rango en soles para negociar antes de subir. */
export function tarifaTaxi(metros, fecha = new Date()) {
  const km = metros / 1000;
  let precio = TARIFAS.taxiBase + km * TARIFAS.taxiKm;
  const recargos = [];
  if (horaPunta(fecha).activa) {
    precio *= 1 + TARIFAS.recargoHoraPunta;
    recargos.push('hora punta');
  }
  if (esNoche(fecha)) {
    precio *= 1 + TARIFAS.recargoNoche;
    recargos.push('noche');
  }
  precio = Math.max(TARIFAS.taxiMinimo, precio);
  const min = Math.max(TARIFAS.taxiMinimo, redondear(precio * 0.92));
  const max = Math.max(min + 0.5, redondear(precio * 1.1));
  return { min, max, recargos, texto: `${soles(min)} – ${soles(max)}` };
}
