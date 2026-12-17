// Capa de datos: guarda y lee reportes en Supabase.
// - Sin variables de entorno: "modo demo" (localStorage + reportes de ejemplo).
// - Sin conexión: muestra lo último cargado y deja los reportes nuevos en cola.
import { createClient } from '@supabase/supabase-js';
import { HORAS_VISIBLES } from './config.js';
import { reportesEjemplo } from './ejemplos.js';

const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const TABLA = 'reportes';

const supabase =
  URL && KEY
    ? createClient(URL, KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      })
    : null;

export const modoDemo = !supabase;

const CLAVE_DEMO = 'rw-demo-reportes';
const CLAVE_COLA = 'rw-pendientes';
const CLAVE_CACHE = 'rw-cache-reportes';

function leerJSON(clave, defecto = []) {
  try {
    return JSON.parse(localStorage.getItem(clave)) ?? defecto;
  } catch {
    return defecto;
  }
}
const guardarJSON = (clave, valor) => localStorage.setItem(clave, JSON.stringify(valor));

const desde = () => Date.now() - HORAS_VISIBLES * 3600 * 1000;
const vigentes = (lista) => lista.filter((r) => new Date(r.created_at).getTime() > desde());
const masRecientePrimero = (a, b) => new Date(b.created_at) - new Date(a.created_at);

// Los ejemplos se generan una vez por sesión, con horas relativas a la apertura.
let ejemplos = null;

/**
 * Reportes de las últimas HORAS_VISIBLES horas.
 * @returns {Promise<{reportes: object[], origen: 'demo'|'vivo'|'cache', fecha: number|null}>}
 */
export async function listarReportes() {
  if (modoDemo) {
    ejemplos ??= reportesEjemplo();
    const reportes = vigentes([...leerJSON(CLAVE_DEMO), ...ejemplos]).sort(masRecientePrimero);
    return { reportes, origen: 'demo', fecha: Date.now() };
  }
  try {
    if (!navigator.onLine) throw new TypeError('offline');
    const { data, error } = await supabase
      .from(TABLA)
      .select('id, tipo, lat, lng, avenida, created_at')
      .gte('created_at', new Date(desde()).toISOString())
      .order('created_at', { ascending: false })
      .limit(300);
    if (error) throw error;
    guardarJSON(CLAVE_CACHE, { fecha: Date.now(), reportes: data });
    return { reportes: data, origen: 'vivo', fecha: Date.now() };
  } catch (e) {
    // Sin conexión (o Supabase caído): lo último que se cargó
    console.warn('Usando reportes guardados:', e?.message);
    const cache = leerJSON(CLAVE_CACHE, null);
    return { reportes: cache ? vigentes(cache.reportes) : [], origen: 'cache', fecha: cache?.fecha ?? null };
  }
}

async function insertar(reporte) {
  if (modoDemo) {
    const lista = leerJSON(CLAVE_DEMO);
    lista.unshift({ ...reporte, id: `demo-${Date.now()}`, created_at: new Date().toISOString() });
    guardarJSON(CLAVE_DEMO, vigentes(lista).slice(0, 300));
    return;
  }
  const { error } = await supabase.from(TABLA).insert(reporte);
  if (error) throw error;
}

// Errores de red (sin señal) frente a errores del servidor (datos rechazados).
const esErrorDeRed = (e) =>
  !navigator.onLine || e instanceof TypeError || /fetch|network|Failed/i.test(e?.message || '');

/**
 * Envía un reporte. Sin conexión lo deja en cola y devuelve 'en-cola'.
 * @returns {Promise<'enviado'|'en-cola'>}
 */
export async function enviarReporte(reporte) {
  if (!navigator.onLine && !modoDemo) {
    encolar(reporte);
    return 'en-cola';
  }
  try {
    await insertar(reporte);
    return 'enviado';
  } catch (e) {
    if (esErrorDeRed(e)) {
      encolar(reporte);
      return 'en-cola';
    }
    throw e;
  }
}

function encolar(reporte) {
  const cola = leerJSON(CLAVE_COLA);
  cola.push({ ...reporte, encolado: Date.now() });
  guardarJSON(CLAVE_COLA, cola);
}

/** Reportes en cola, con forma de reporte para poder mostrarlos en el mapa. */
export const reportesPendientes = () =>
  leerJSON(CLAVE_COLA).map(({ encolado, ...r }) => ({
    ...r,
    id: `pendiente-${encolado}`,
    created_at: new Date(encolado).toISOString(),
    pendiente: true,
  }));

export const pendientes = () => leerJSON(CLAVE_COLA).length;

/**
 * Intenta enviar la cola. Descarta reportes con más de 1 hora (ya no son útiles).
 * Una sola ejecución a la vez: si "online" y el reintento periódico coinciden,
 * ambos esperan el mismo envío en lugar de mandar los reportes dos veces.
 */
let envioEnCurso = null;
export function enviarPendientes() {
  envioEnCurso ??= vaciarCola().finally(() => (envioEnCurso = null));
  return envioEnCurso;
}

async function vaciarCola() {
  const cola = leerJSON(CLAVE_COLA).filter((r) => Date.now() - r.encolado < 3600 * 1000);
  const quedan = [];
  let enviados = 0;
  for (const { encolado, ...reporte } of cola) {
    try {
      await insertar(reporte);
      enviados++;
    } catch (e) {
      if (esErrorDeRed(e)) quedan.push({ ...reporte, encolado });
      // Si el servidor lo rechaza, se descarta: reintentar no lo arreglaría.
    }
  }
  guardarJSON(CLAVE_COLA, quedan);
  return enviados;
}
