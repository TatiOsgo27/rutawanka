// Módulos de la app: pasajero o conductor (con su perfil). Se elige al inicio
// y se guarda solo en este celular. Cada módulo tiene sus propias pestañas.
import { PERFILES } from './config.js';
import { $ } from './estado.js';
import { configurarPestanas, abrirPestana, ponerHoja, esPC } from './panel.js';

const CLAVE = 'rw-modo';

function leer() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE)) || {};
  } catch {
    return {};
  }
}

/** { rol: 'pasajero' | 'conductor' | undefined, perfil, linea } */
export const modo = leer();
const guardar = () => localStorage.setItem(CLAVE, JSON.stringify(modo));

const oyentes = new Set();
export const alCambiarModo = (fn) => oyentes.add(fn);

// Pestañas de cada módulo (en orden) y nombres especiales
function pestanasDe({ rol, perfil }) {
  if (rol === 'pasajero') return { ids: ['viaje', 'lineas', 'estado', 'info'], etiquetas: { lineas: 'Líneas' }, inicio: 'viaje' };
  if (perfil === 'publico') return { ids: ['estado', 'lineas', 'reportes', 'info'], etiquetas: { lineas: 'Mi línea' }, inicio: 'estado' };
  return { ids: ['estado', 'rutas', 'reportes', 'info'], etiquetas: {}, inicio: 'estado' };
}

function aplicar({ abrir = true } = {}) {
  const cuerpo = document.body;
  const m = { ...modo, rol: modo.rol ?? 'pasajero' };
  cuerpo.dataset.rol = m.rol;
  if (m.rol === 'conductor') cuerpo.dataset.perfil = m.perfil;
  else delete cuerpo.dataset.perfil;

  const p = pestanasDe(m);
  configurarPestanas(p.ids, p.etiquetas);
  if (abrir) {
    abrirPestana(p.inicio, { expandir: false });
    if (!esPC()) ponerHoja(m.rol === 'pasajero' ? 'medio' : 'mini');
  }

  const perfil = PERFILES[m.perfil];
  const [icono, texto] = m.rol === 'pasajero' ? ['🧍', 'Pasajero'] : [perfil?.icono ?? '🚗', `Conductor · ${perfil?.nombre ?? ''}`];
  $('modo-icono').textContent = icono;
  $('modo-texto').textContent = texto;
  $('btn-modo').ariaLabel = `Módulo actual: ${texto}. Cambiar de módulo`;
  oyentes.forEach((fn) => fn(m));
}

// ---------- Bienvenida ----------
const bienvenida = $('bienvenida');

$('bv-perfiles').innerHTML = Object.entries(PERFILES)
  .map(
    ([id, p]) => `<button type="button" class="bv-perfil" data-perfil="${id}">
      <span class="bv-perfil-icono" aria-hidden="true">${p.icono}</span>
      <b>${p.nombre}</b><span>${p.detalle}</span>
    </button>`
  )
  .join('');

function paso(cual) {
  $('bv-paso-rol').hidden = cual !== 'rol';
  $('bv-paso-perfil').hidden = cual !== 'perfil';
  bienvenida.querySelector(cual === 'rol' ? '.bv-rol' : '.bv-perfil').focus({ preventScroll: true });
}

export function abrirBienvenida() {
  bienvenida.hidden = false;
  document.body.classList.add('con-bienvenida');
  paso('rol');
  // Marca la opción actual
  for (const b of bienvenida.querySelectorAll('.bv-rol')) b.classList.toggle('actual', b.dataset.rol === modo.rol);
  for (const b of bienvenida.querySelectorAll('.bv-perfil')) b.classList.toggle('actual', modo.rol === 'conductor' && b.dataset.perfil === modo.perfil);
}

function cerrarBienvenida() {
  bienvenida.hidden = true;
  document.body.classList.remove('con-bienvenida');
}

/** Cambia de módulo desde código (p. ej. accesos directos del manifiesto). */
export function elegir(rol, perfil) {
  modo.rol = rol;
  if (perfil) modo.perfil = perfil;
  guardar();
  cerrarBienvenida();
  aplicar();
}

bienvenida.addEventListener('click', (e) => {
  // Clases propias: <body> también lleva data-rol / data-perfil
  const rol = e.target.closest('.bv-rol');
  const perfil = e.target.closest('.bv-perfil');
  if (rol?.dataset.rol === 'pasajero') elegir('pasajero');
  else if (rol) paso('perfil');
  else if (perfil) elegir('conductor', perfil.dataset.perfil);
});
$('bv-volver').addEventListener('click', () => paso('rol'));
document.addEventListener('keydown', (e) => {
  // Escape cierra la bienvenida solo si ya hay un módulo elegido
  if (e.key === 'Escape' && !bienvenida.hidden && modo.rol) cerrarBienvenida();
});

$('btn-modo').addEventListener('click', abrirBienvenida);
document.addEventListener('click', (e) => e.target.closest('[data-cambiar-modo]') && abrirBienvenida());

/** Arranque: aplica el módulo guardado o muestra la bienvenida. ?modo=pasajero|conductor lo fuerza. */
export function iniciarModo() {
  const pedido = new URLSearchParams(location.search).get('modo');
  if (pedido === 'pasajero' || pedido === 'conductor') {
    modo.rol = pedido;
    if (pedido === 'conductor') modo.perfil ??= 'particular';
    guardar();
  }
  if (modo.rol === 'conductor' && !PERFILES[modo.perfil]) modo.perfil = 'particular';
  if (modo.rol) aplicar();
  else {
    aplicar({ abrir: false }); // pestañas de pasajero detrás de la bienvenida
    abrirBienvenida();
  }
}
