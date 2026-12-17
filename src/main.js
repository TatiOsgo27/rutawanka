import 'leaflet/dist/leaflet.css';
import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { REFRESCO_MS } from './config.js';
import { estado, notificar, suscribir, $, avisar } from './estado.js';
import { listarReportes, enviarPendientes, reportesPendientes, pendientes, modoDemo } from './datos.js';
import { horaPeru } from './analisis.js';
import { ubicarme } from './mapa.js';
import './panel.js';
import './rutas.js';
import { despuesDeEnviar } from './reporte.js';
import { iniciarModo } from './modo.js';
import './lineas.js';
import './pasajero.js';
import './conductor.js';

// ---------- Datos ----------
let cargando = null;
async function actualizar() {
  cargando ??= (async () => {
    const { reportes, origen, fecha } = await listarReportes();
    estado.reportes = [...reportesPendientes(), ...reportes];
    estado.origenDatos = origen;
    estado.fechaDatos = fecha;
    estado.pendientes = pendientes();
    notificar();
  })().finally(() => (cargando = null));
  return cargando;
}

let sincronizando = null;
function sincronizar() {
  if (!navigator.onLine || !pendientes()) return Promise.resolve();
  sincronizando ??= (async () => {
    const n = await enviarPendientes();
    if (n) avisar(`✔ Se enviaron ${n} reporte${n > 1 ? 's' : ''} que estaba${n > 1 ? 'n' : ''} pendiente${n > 1 ? 's' : ''}.`, 'ok');
    await actualizar();
  })().finally(() => (sincronizando = null));
  return sincronizando;
}

despuesDeEnviar(actualizar);

// ---------- Indicador "Modo demo" / "En vivo" / "Sin conexión" ----------
suscribir(({ origenDatos, fechaDatos, pendientes: n }) => {
  const el = $('indicador');
  const texto = {
    demo: 'Modo demo',
    vivo: 'En vivo',
    cache: fechaDatos ? `Sin conexión · ${horaPeru(new Date(fechaDatos))}` : 'Sin conexión',
  }[origenDatos];
  el.className = `indicador ${origenDatos}`;
  el.textContent = n ? `${texto} · ${n} por enviar` : texto;
  el.title =
    origenDatos === 'demo'
      ? 'Sin Supabase configurado: reportes de ejemplo guardados solo en este celular'
      : origenDatos === 'vivo'
        ? 'Conectado: ves los reportes de todos en tiempo real'
        : 'Sin conexión: mostrando lo último cargado';
});

window.addEventListener('online', () => sincronizar().then(actualizar));
window.addEventListener('offline', actualizar);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') actualizar().then(sincronizar);
});

// ---------- Instalación (PWA) ----------
let eventoInstalar = null;
const btnInstalar = $('btn-instalar');
const yaInstalada = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  eventoInstalar = e;
  btnInstalar.hidden = false;
});
window.addEventListener('appinstalled', () => (btnInstalar.hidden = true));
if (esIOS && !yaInstalada) btnInstalar.hidden = false;

btnInstalar.addEventListener('click', async () => {
  if (eventoInstalar) {
    eventoInstalar.prompt();
    await eventoInstalar.userChoice;
    eventoInstalar = null;
    btnInstalar.hidden = true;
  } else if (esIOS) {
    avisar('En iPhone: toca Compartir ⬆ y luego "Agregar a inicio".', 'info', 7000);
  }
});

registerSW({ immediate: true });

// ---------- Inicio ----------
iniciarModo(); // pasajero o conductor (la primera vez muestra la bienvenida)
if (modoDemo) console.info('RUTA WANKA en modo demo: configura .env para usar Supabase.');
actualizar().then(sincronizar);
ubicarme({ silencioso: true });
// Refresca datos y "hace X min"; reintenta la cola (el evento "online" no siempre llega en celulares)
setInterval(() => actualizar().then(sincronizar), REFRESCO_MS);
