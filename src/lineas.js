// Pestaña "Líneas" (pasajero) y "Mi línea" (conductor de combi o cúster):
// catálogo de líneas con paraderos, frecuencia, pasaje y demora por tráfico ahora.
import { TIPOS, contar } from './config.js';
import { estado, suscribir, $, escapar } from './estado.js';
import { TEXTO_NIVEL } from './analisis.js';
import { LINEAS, lineaPorCodigo, estadoLinea, soles } from './transporte.js';
import { TARIFAS } from './config.js';
import { dibujarTramos, mostrarParaderos, limpiarRuta } from './mapa.js';
import { ponerHoja, esPC } from './panel.js';
import { modo, alCambiarModo } from './modo.js';

const LUZ = { verde: '🟢', amarillo: '🟡', rojo: '🔴' };
const NIVEL_CORTO = { verde: 'Fluido', amarillo: 'Lento', rojo: 'Congestionado' };

const esChofer = () => modo.rol === 'conductor' && modo.perfil === 'publico';

function incidentes(lista) {
  if (!lista.length) return '';
  const cuenta = {};
  for (const r of lista) cuenta[r.tipo] = (cuenta[r.tipo] || 0) + 1;
  return Object.entries(cuenta).map(([t, n]) => `${TIPOS[t].icono} ${contar(t, n)}`).join(', ');
}

function tarjeta(l) {
  const e = estadoLinea(l, estado.reportes);
  const mia = esChofer() && modo.linea === l.codigo;
  const inc = incidentes(e.enTramo);
  return `<li class="linea-card${mia ? ' mia' : ''}" style="--c:${l.color}">
    <div class="linea-cab">
      <span class="linea-codigo">${l.codigo}</span>
      <div class="linea-nombre"><b>${escapar(l.nombre)}</b><small>${escapar(l.sentidos)} · ${l.tipo}</small></div>
      <span class="mini-luz ${e.nivel}" title="${TEXTO_NIVEL[e.nivel]}">${LUZ[e.nivel]} ${NIVEL_CORTO[e.nivel]}</span>
    </div>
    <dl class="linea-datos">
      <div><dt>Pasa cada</dt><dd>${l.frecuencia[0]}–${l.frecuencia[1]} min</dd></div>
      <div><dt>Pasaje</dt><dd>${soles(TARIFAS.combi)}</dd></div>
      <div><dt>Recorrido</dt><dd>≈ ${e.minutos} min${e.demora ? ` <span class="demora">+${e.demora}</span>` : ''}</dd></div>
      <div><dt>Horario</dt><dd>${l.horario}</dd></div>
    </dl>
    ${inc ? `<p class="linea-inc">${inc} en la ruta</p>` : ''}
    <div class="opcion-acciones">
      <button type="button" class="btn-sec" data-ver-linea="${l.codigo}">🗺️ Ver recorrido</button>
      ${esChofer() ? `<button type="button" class="btn-sec" data-mi-linea="${l.codigo}" aria-pressed="${mia}">${mia ? '★ Mi línea' : '☆ Es mi línea'}</button>` : ''}
    </div>
    <details class="paraderos">
      <summary>${l.paraderos.length} paraderos</summary>
      <ol>${l.paraderos.map((p) => `<li><button type="button" class="btn-paradero" data-paradero="${p.id}">${escapar(p.nombre)}</button></li>`).join('')}</ol>
    </details>
  </li>`;
}

function pintar() {
  $('lineas-intro').innerHTML = esChofer()
    ? 'Marca <b>tu línea</b> para ver su estado arriba en <b>Tránsito</b>. Tu ruta autorizada no cambia: úsalo para avisar demoras a tus pasajeros.'
    : 'Combis y cústers que recorren los 3 corredores. Toca una línea para ver su recorrido y paraderos.';
  const orden = esChofer() && modo.linea ? [...LINEAS].sort((a, b) => (b.codigo === modo.linea) - (a.codigo === modo.linea)) : LINEAS;
  $('lista-lineas').innerHTML = orden.map(tarjeta).join('');
}

export function verLinea(codigo) {
  const l = lineaPorCodigo(codigo);
  if (!l) return;
  if (!esPC()) ponerHoja('mini');
  setTimeout(
    () => dibujarTramos([{ puntos: l.eje, modo: 'bus', color: l.color }], [l.paraderos[0], l.paraderos.at(-1)].map((p) => ({ ...p, color: l.color })), { pines: false }),
    esPC() ? 0 : 280
  );
}

$('lista-lineas').addEventListener('click', (e) => {
  const ver = e.target.closest('[data-ver-linea]');
  const mia = e.target.closest('[data-mi-linea]');
  const par = e.target.closest('[data-paradero]');
  if (ver) verLinea(ver.dataset.verLinea);
  if (mia) {
    modo.linea = modo.linea === mia.dataset.miLinea ? null : mia.dataset.miLinea;
    localStorage.setItem('rw-modo', JSON.stringify(modo));
    pintar();
    document.dispatchEvent(new CustomEvent('rw:mi-linea'));
  }
  if (par) {
    const l = LINEAS.find((x) => x.paraderos.some((p) => p.id === par.dataset.paradero));
    const p = l.paraderos.find((x) => x.id === par.dataset.paradero);
    if (!esPC()) ponerHoja('mini');
    setTimeout(() => dibujarTramos([{ puntos: l.eje, modo: 'bus', color: l.color }], [{ ...p, color: l.color }], { pines: false, enfocar: p.p }), esPC() ? 0 : 280);
  }
});

suscribir(pintar);
alCambiarModo((m) => {
  limpiarRuta(); // la ruta del otro módulo ya no aplica
  // Paraderos en el mapa: todos para el pasajero, solo tu línea para el chofer
  const mia = lineaPorCodigo(m.linea);
  mostrarParaderos(m.rol === 'pasajero' ? LINEAS : m.perfil === 'publico' && mia ? [mia] : []);
  pintar();
});
document.addEventListener('rw:mi-linea', () => {
  const mia = lineaPorCodigo(modo.linea);
  mostrarParaderos(mia ? [mia] : []);
});
