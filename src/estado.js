// Estado compartido de la app y avisos de cambio.
import { TIPOS } from './config.js';

export const estado = {
  reportes: [], // últimos reportes (incluye pendientes de envío)
  origenDatos: 'demo', // 'demo' | 'vivo' | 'cache'
  fechaDatos: null,
  pendientes: 0,
  filtros: { tipos: new Set(Object.keys(TIPOS)), corredor: 'todos' },
  miUbicacion: null, // [lat, lng]
};

const oyentes = new Set();
export const suscribir = (fn) => oyentes.add(fn);
export const notificar = () => oyentes.forEach((fn) => fn(estado));

// ---------- Utilidades de texto ----------
export const $ = (id) => document.getElementById(id);

export const escapar = (t) =>
  String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function haceCuanto(fecha, ahora = Date.now()) {
  const min = Math.round((ahora - new Date(fecha).getTime()) / 60000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  return min % 60 ? `hace ${h} h ${min % 60} min` : `hace ${h} h`;
}

let temporizadorAviso;
/** Mensaje breve en pantalla. tipo: 'info' | 'ok' | 'error' */
export function avisar(texto, tipo = 'info', ms = 4000) {
  const el = $('aviso');
  el.textContent = texto;
  el.className = `aviso ${tipo}`;
  el.hidden = false;
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => (el.hidden = true), ms);
}
