// Panel de reporte: tipo → lugar (GPS automático o tocando el mapa) → enviar.
// Con GPS son 3 toques en total: "Reportar", el tipo y "Enviar".
import L from 'leaflet';
import { TIPOS, ESPERA_ENTRE_REPORTES_MS } from './config.js';
import { estado, $, avisar } from './estado.js';
import { avenidaCercana } from './geo.js';
import { horaPeru } from './analisis.js';
import { mapa, alTocar, centrarVisible, ubicarme, zonaCubierta } from './mapa.js';
import { enviarReporte } from './datos.js';
import { ponerHoja } from './panel.js';

const hoja = $('hoja-reporte');
const btnReportar = $('btn-reportar');
const btnEnviar = $('rep-enviar');

let tipo = null;
let punto = null;
let fuente = null; // 'gps' | 'mapa' | 'centro'
let buscandoGPS = false;
let pin = null;
let cierreAuto;
let alEnviar = () => {};

const iconoPin = L.divIcon({ className: '', html: '<div class="pin-reporte"></div>', iconSize: [40, 52], iconAnchor: [20, 50] });

function moverPin(p, origen, { centrar = false } = {}) {
  punto = p;
  fuente = origen;
  if (!pin) {
    pin = L.marker(p, { icon: iconoPin, draggable: true, autoPan: true, zIndexOffset: 1000, title: 'Lugar del reporte' })
      .on('dragend', (e) => {
        const ll = e.target.getLatLng();
        punto = [ll.lat, ll.lng];
        fuente = 'mapa';
        actualizar();
      })
      .addTo(mapa);
  } else {
    pin.setLatLng(p);
  }
  if (centrar) centrarVisible(p, Math.max(mapa.getZoom(), 17));
  actualizar();
}

function actualizar() {
  for (const b of hoja.querySelectorAll('.tipo')) b.setAttribute('aria-pressed', String(b.dataset.tipo === tipo));
  $('paso-tipo').classList.toggle('hecho', Boolean(tipo));
  $('paso-lugar').classList.toggle('hecho', Boolean(punto));
  $('paso-enviar').classList.toggle('activo', Boolean(tipo && punto));

  const av = punto ? avenidaCercana(punto) : null;
  const donde = {
    gps: '📍 <b>Tu ubicación actual</b> (GPS)',
    mapa: '📍 <b>El punto que marcaste</b> en el mapa',
    centro: buscandoGPS ? '📍 Buscando tu GPS…' : '📍 <b>Centro del mapa</b>. Toca el mapa para marcar el lugar exacto.',
  }[fuente] || '📍 Toca el mapa para marcar el lugar.';
  $('rep-lugar').innerHTML = `${donde}<br><span class="lugar-av">${av ? `En ${av}` : 'Fuera de los 3 corredores principales'}</span>`;

  btnEnviar.disabled = !(tipo && punto);
  btnEnviar.textContent = tipo ? `Enviar: ${TIPOS[tipo].icono} ${TIPOS[tipo].nombre}` : 'Elige qué pasa ↑';
}

async function pedirGPS() {
  buscandoGPS = true;
  actualizar();
  // Si ya teníamos GPS solo se refresca en silencio; si no, avisamos si falla
  const p = await ubicarme({ silencioso: fuente === 'gps' });
  buscandoGPS = false;
  // No pisar un punto que la persona eligió a mano mientras esperaba
  if (p && !hoja.hidden && fuente !== 'mapa') moverPin(p, 'gps', { centrar: true });
  else actualizar();
}

export function abrirReporte() {
  const espera = ESPERA_ENTRE_REPORTES_MS - (Date.now() - Number(localStorage.getItem('rw-ultimo') || 0));
  if (espera > 0) {
    avisar(`Gracias por reportar. Podrás enviar otro en ${Math.ceil(espera / 1000)} s.`);
    return;
  }
  tipo = null;
  $('rep-formulario').hidden = false;
  $('rep-confirmacion').hidden = true;
  $('rep-titulo').textContent = 'Nuevo reporte';
  ponerHoja('mini');
  hoja.hidden = false;
  btnReportar.hidden = true;
  alTocar((p) => moverPin(p, 'mapa'));

  if (estado.miUbicacion) {
    moverPin(estado.miUbicacion, 'gps', { centrar: true });
    pedirGPS(); // refresca la posición por si te moviste
  } else {
    requestAnimationFrame(() => {
      const t = mapa.getSize();
      const centro = mapa.containerPointToLatLng([t.x / 2, (t.y - zonaCubierta()) / 2]);
      moverPin([centro.lat, centro.lng], 'centro');
      pedirGPS();
    });
  }
  hoja.querySelector('.tipo').focus({ preventScroll: true });
}

export function cerrarReporte() {
  clearTimeout(cierreAuto);
  hoja.hidden = true;
  btnReportar.hidden = false;
  alTocar(null);
  pin?.remove();
  pin = null;
  punto = null;
  fuente = null;
  btnReportar.focus({ preventScroll: true });
}

async function enviar() {
  if (!tipo || !punto) return;
  const reporte = {
    tipo,
    lat: +punto[0].toFixed(6),
    lng: +punto[1].toFixed(6),
    avenida: avenidaCercana(punto),
  };
  btnEnviar.disabled = true;
  btnEnviar.textContent = 'Enviando…';
  try {
    const resultado = await enviarReporte(reporte);
    localStorage.setItem('rw-ultimo', String(Date.now()));
    mostrarConfirmacion(reporte, resultado);
    alEnviar();
  } catch (e) {
    console.error(e);
    avisar('No se pudo enviar el reporte. Inténtalo de nuevo.', 'error');
    actualizar();
  }
}

function mostrarConfirmacion(r, resultado) {
  const t = TIPOS[r.tipo];
  const enviado = resultado === 'enviado';
  alTocar(null);
  pin?.remove();
  pin = null;
  $('rep-formulario').hidden = true;
  $('rep-confirmacion').hidden = false;
  $('rep-confirmacion').className = `confirmacion ${enviado ? 'ok' : 'cola'}`;
  $('rep-titulo').textContent = enviado ? 'Listo' : 'Guardado';
  $('conf-icono').textContent = enviado ? '✔' : '📥';
  $('conf-titulo').textContent = enviado ? '¡Reporte enviado!' : 'Guardado sin conexión';
  $('conf-detalle').textContent = `${t.icono} ${t.nombre} · ${r.avenida ?? 'Otra calle'} · ${horaPeru()}`;
  $('conf-nota').textContent = enviado
    ? 'Ya aparece en el mapa para otros conductores. ¡Gracias por ayudar a Huancayo!'
    : 'Se enviará solo cuando vuelva la señal. Mientras tanto lo ves en tu mapa.';
  $('conf-listo').focus({ preventScroll: true });
  cierreAuto = setTimeout(cerrarReporte, 8000);
}

// ---------- Eventos ----------
btnReportar.addEventListener('click', abrirReporte);
$('rep-cerrar').addEventListener('click', cerrarReporte);
$('conf-listo').addEventListener('click', cerrarReporte);
$('rep-gps').addEventListener('click', () => {
  fuente = fuente === 'mapa' ? 'centro' : fuente; // permite que el GPS reemplace el punto manual
  pedirGPS();
});
btnEnviar.addEventListener('click', enviar);
for (const b of hoja.querySelectorAll('.tipo')) {
  b.addEventListener('click', () => {
    tipo = b.dataset.tipo;
    actualizar();
  });
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !hoja.hidden) cerrarReporte();
});

/** Función a llamar después de enviar (para refrescar mapa y panel). */
export const despuesDeEnviar = (fn) => (alEnviar = fn);
