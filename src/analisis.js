// Semáforo por corredor, hora punta y estimación de rutas.
import { AVENIDAS } from './avenidas.js';
import { TIPOS, HORAS_PUNTA, VENTANA_SEMAFORO_MIN, ZONA_HORARIA } from './config.js';
import { distancia, proyectar, tramo, avenidaCercana } from './geo.js';

// ---------- Hora punta ----------
const aMinutos = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

const formatoHora = new Intl.DateTimeFormat('es-PE', {
  timeZone: ZONA_HORARIA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** Hora "HH:MM" en Perú. */
export const horaPeru = (fecha = new Date()) => formatoHora.format(fecha);

export function horaPunta(fecha = new Date()) {
  const ahora = aMinutos(horaPeru(fecha));
  const franjas = HORAS_PUNTA.map(([a, b]) => ({ desde: a, hasta: b, ini: aMinutos(a), fin: aMinutos(b) }));
  const actual = franjas.find((f) => ahora >= f.ini && ahora < f.fin);
  const proxima = franjas.find((f) => f.ini > ahora) || franjas[0];
  return { activa: Boolean(actual), actual, proxima, franjas };
}

// ---------- Semáforo ----------
export const recientes = (reportes, minutos = VENTANA_SEMAFORO_MIN, ahora = Date.now()) =>
  reportes.filter((r) => ahora - new Date(r.created_at).getTime() <= minutos * 60000);

export const corredorDe = (r) => r.avenida || avenidaCercana([r.lat, r.lng]);

function nivelPorPuntos(puntos, hayBloqueo) {
  if (hayBloqueo || puntos >= 4) return 'rojo';
  if (puntos >= 1) return 'amarillo';
  return 'verde';
}

export const TEXTO_NIVEL = {
  verde: 'Fluido',
  amarillo: 'Tránsito lento',
  rojo: 'Congestionado o bloqueado',
};

export function semaforo(reportes, ahora = Date.now()) {
  const ventana = recientes(reportes, VENTANA_SEMAFORO_MIN, ahora);
  return AVENIDAS.map((av) => {
    const propios = ventana.filter((r) => corredorDe(r) === av.nombre);
    const cuenta = { trafico: 0, accidente: 0, bloqueo: 0 };
    for (const r of propios) cuenta[r.tipo]++;
    const puntos = propios.reduce((s, r) => s + (TIPOS[r.tipo]?.peso || 0), 0);
    const ultimo = propios.reduce((m, r) => Math.max(m, new Date(r.created_at).getTime()), 0);
    return {
      nombre: av.nombre,
      color: av.color,
      nivel: nivelPorPuntos(puntos, cuenta.bloqueo > 0),
      total: propios.length,
      cuenta,
      ultimo: ultimo || null,
    };
  });
}

/**
 * Reportes recientes sobre un tramo de un eje (entre s1 y s2 metros) y su nivel de semáforo.
 * `ventana` son reportes ya filtrados por tiempo (ver `recientes`).
 */
export function estadoTramo(eje, s1, s2, ventana) {
  const [sMin, sMax] = [Math.min(s1, s2) - 100, Math.max(s1, s2) + 100];
  const enTramo = ventana.filter((r) => {
    const pr = proyectar([r.lat, r.lng], eje);
    return pr.dist < 80 && pr.s >= sMin && pr.s <= sMax;
  });
  const puntos = enTramo.reduce((s, r) => s + (TIPOS[r.tipo]?.peso || 0), 0);
  const hayBloqueo = enTramo.some((r) => r.tipo === 'bloqueo');
  return { enTramo, hayBloqueo, nivel: nivelPorPuntos(puntos, hayBloqueo) };
}

/** Entre las 22:00 y las 05:00 (hora de Perú). */
export const esNoche = (fecha = new Date()) => {
  const m = aMinutos(horaPeru(fecha));
  return m >= 22 * 60 || m < 5 * 60;
};

/** Hora de Perú dentro de `minutos` (para "llegas a las 08:42"). */
export const horaLlegada = (minutos, ahora = Date.now()) => horaPeru(new Date(ahora + minutos * 60000));

// ---------- Rutas ----------
const VEL_CALLES = 16; // km/h por calles internas
const VEL_CORREDOR = { verde: 24, amarillo: 14, rojo: 7 };
const DESVIO_BLOQUEO_MIN = 8;
const FACTOR_HORA_PUNTA = 1.3;
const RODEO = 1.3; // las calles no van en línea recta

/**
 * Estima el tiempo de ir de origen a destino por cada corredor y por calles internas.
 * Es una aproximación: distancia + reportes de los últimos 30 min en el tramo + hora punta.
 */
export function estimarRutas(origen, destino, reportes, ahora = Date.now()) {
  const factor = horaPunta(new Date(ahora)).activa ? FACTOR_HORA_PUNTA : 1;
  const ventana = recientes(reportes, VENTANA_SEMAFORO_MIN, ahora);
  const minutos = (metros, kmh) => (metros / 1000 / kmh) * 60;

  const opciones = [];
  for (const av of AVENIDAS) {
    const a = proyectar(origen, av.eje);
    const b = proyectar(destino, av.eje);
    const recorrido = Math.abs(b.s - a.s);
    if (recorrido < 400) continue; // el corredor casi no ayuda en este viaje
    const acceso = (a.dist + b.dist) * RODEO;
    const { enTramo, hayBloqueo, nivel } = estadoTramo(av.eje, a.s, b.s, ventana);
    const t = (minutos(acceso, VEL_CALLES) + minutos(recorrido, VEL_CORREDOR[nivel])) * factor
      + (hayBloqueo ? DESVIO_BLOQUEO_MIN : 0);
    opciones.push({
      tipo: 'corredor',
      nombre: av.nombre,
      color: av.color,
      nivel,
      incidentes: enTramo,
      metros: acceso + recorrido,
      minutos: Math.max(1, Math.round(t)),
      entrada: a.punto,
      salida: b.punto,
      geometria: [origen, a.punto, ...tramo(av.eje, a.s, b.s), b.punto, destino],
    });
  }

  const metrosCalles = distancia(origen, destino) * RODEO;
  opciones.push({
    tipo: 'calles',
    nombre: 'Por calles internas',
    color: '#57534e',
    nivel: null,
    incidentes: [],
    metros: metrosCalles,
    minutos: Math.max(1, Math.round(minutos(metrosCalles, VEL_CALLES) * factor)),
    geometria: [origen, destino],
  });

  opciones.sort((x, y) => x.minutos - y.minutos);

  // El corredor "obvio" es el más corto; si la sugerida es otro, es una ruta alterna.
  const corredores = opciones.filter((o) => o.tipo === 'corredor');
  const masCorto = corredores.reduce((m, o) => (!m || o.metros < m.metros ? o : m), null);
  const sugerida = opciones[0];
  const esAlterna = Boolean(masCorto && sugerida !== masCorto && masCorto.incidentes.length);

  return { opciones, sugerida, masCorto, esAlterna, horaPunta: factor > 1 };
}
