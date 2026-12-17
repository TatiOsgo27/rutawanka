// Módulo conductor: tarjetas de inicio según el perfil y "modo manejo".
// Modo manejo: sigue tu GPS y AVISA POR VOZ los incidentes cercanos y el estado del
// corredor por el que vas, para no tocar el celular al volante (D.S. 016-2009-MTC).
import { TIPOS, PERFILES } from './config.js';
import { estado, suscribir, $, escapar, avisar } from './estado.js';
import { semaforo, recientes, horaPunta, TEXTO_NIVEL } from './analisis.js';
import { distancia, avenidaCercana, proyectar, puntoEnS } from './geo.js';
import { AVENIDAS } from './avenidas.js';
import { lineaPorCodigo, estadoLinea } from './transporte.js';
import { mapa, seguir, dentroDeHuancayo } from './mapa.js';
import { mostrarPanel, abrirPestana } from './panel.js';
import { modo, alCambiarModo } from './modo.js';

const LUZ = { verde: '🟢', amarillo: '🟡', rojo: '🔴' };

// ================= Tarjetas de inicio (pestaña Tránsito) =================
function tarjetaMiLinea() {
  const l = lineaPorCodigo(modo.linea);
  if (!l) {
    return `<article class="tarjeta tarjeta-linea">
      <h2>🚌 Tu línea</h2>
      <p>Elige la línea que manejas para ver su estado y la demora estimada.</p>
      <p><button type="button" class="btn-sec" data-ir="lineas">Elegir mi línea</button></p>
    </article>`;
  }
  const e = estadoLinea(l, estado.reportes);
  return `<article class="tarjeta tarjeta-linea" style="--c:${l.color}">
    <h2><span class="linea-codigo">${l.codigo}</span> Tu línea: ${escapar(l.nombre)}</h2>
    <p class="nivel-grande ${e.nivel}">${LUZ[e.nivel]} ${TEXTO_NIVEL[e.nivel]}</p>
    <p>Recorrido completo ≈ <b>${e.minutos} min</b>${e.demora ? ` · <b>+${e.demora} min</b> por tráfico. Avisa a tus pasajeros.` : ' · sin demoras reportadas.'}</p>
    <p class="nota">Tu ruta autorizada no cambia: si ves un incidente, repórtalo cuando estés detenido.</p>
  </article>`;
}

function tarjetaConsejo(sem) {
  const orden = { verde: 0, amarillo: 1, rojo: 2 };
  const mejor = [...sem].sort((a, b) => orden[a.nivel] - orden[b.nivel])[0];
  const peor = [...sem].sort((a, b) => orden[b.nivel] - orden[a.nivel])[0];
  const extra = {
    taxi: '<li>💰 En <b>Rutas</b> verás la <b>tarifa justa referencial</b> de cada viaje para cotizar al pasajero.</li>',
    reparto: '<li>📦 Agrupa tus entregas fuera de hora punta (07:00–08:30, 12:30–14:00 y 18:00–20:00).</li>',
    particular: '<li>🅿️ No estaciones en los corredores: es una de las causas principales de la congestión.</li>',
  }[modo.perfil] ?? '';
  return `<article class="tarjeta">
    <h2>🔀 Ahora te conviene</h2>
    <ul>
      ${peor.nivel !== 'verde' ? `<li>Evita <b>${escapar(peor.nombre)}</b>: ${TEXTO_NIVEL[peor.nivel].toLowerCase()}.</li>` : ''}
      <li>${mejor.nivel === 'verde' ? `<b>${escapar(mejor.nombre)}</b> está fluida.` : 'Los 3 corredores tienen reportes: prueba las vías colectoras.'} Calcula tu ruta en <button type="button" class="btn-enlace en-linea" data-ir="rutas">Rutas</button>.</li>
      ${extra}
    </ul>
  </article>`;
}

function pintarInicio() {
  if (modo.rol !== 'conductor') return;
  const sem = semaforo(estado.reportes);
  const perfil = PERFILES[modo.perfil] ?? PERFILES.particular;
  $('conductor-inicio').innerHTML = `
    <article class="tarjeta tarjeta-manejo">
      <div>
        <h2>🎧 Modo manejo</h2>
        <p>Te avisamos <b>por voz</b> de accidentes, bloqueos y tráfico cerca de ti. Sin tocar el celular.</p>
      </div>
      <button type="button" class="btn-principal" data-manejar>▶ Iniciar</button>
    </article>
    ${modo.perfil === 'publico' ? tarjetaMiLinea() : tarjetaConsejo(sem)}
    <p class="nota perfil-actual">${perfil.icono} Conductor · ${perfil.nombre} · <button type="button" class="btn-enlace en-linea" data-cambiar-modo>cambiar</button></p>`;
}

$('conductor-inicio').addEventListener('click', (e) => {
  if (e.target.closest('[data-manejar]')) iniciarManejo();
  const ir = e.target.closest('[data-ir]');
  if (ir) abrirPestana(ir.dataset.ir);
});
document.addEventListener('rw:manejar', () => iniciarManejo());
document.addEventListener('rw:mi-linea', pintarInicio);
suscribir(() => {
  pintarInicio();
  if (activo && ultimaPos) revisar(ultimaPos, null);
});
alCambiarModo(pintarInicio);

// ================= Modo manejo =================
const hoja = $('manejo');
let activo = false;
let vigilancia = null;
let simulacion = null;
let voz = true;
let anunciados = new Set();
let viaActual;
let ultimaPos = null;
let bloqueoPantalla = null;
let vistaPrevia = null; // para volver al mismo encuadre al salir

function hablar(texto) {
  if (!voz || !('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(texto);
  const voces = speechSynthesis.getVoices();
  u.voice = voces.find((v) => v.lang === 'es-PE') || voces.find((v) => v.lang?.startsWith('es')) || null;
  u.lang = u.voice?.lang || 'es-PE';
  u.rate = 1;
  speechSynthesis.speak(u);
}

const metrosRedondos = (m) => Math.max(50, Math.round(m / 50) * 50);

function revisar(p, velocidad) {
  ultimaPos = p;
  // Incidentes de los últimos 30 min a menos de 500 m
  const cerca = recientes(estado.reportes)
    .filter((r) => TIPOS[r.tipo])
    .map((r) => ({ r, d: distancia(p, [r.lat, r.lng]) }))
    .filter((x) => x.d < 500)
    .sort((a, b) => a.d - b.d);

  for (const { r, d } of cerca) {
    if (d > 400 || anunciados.has(r.id)) continue;
    anunciados.add(r.id);
    const via = r.avenida || avenidaCercana([r.lat, r.lng]);
    hablar(`Atención: ${TIPOS[r.tipo].nombre.toLowerCase()} a ${metrosRedondos(d)} metros${via ? ` en ${via}` : ''}.`);
  }

  // Corredor por el que vas
  const av = avenidaCercana(p, 80);
  const sem = av ? semaforo(estado.reportes).find((s) => s.nombre === av) : null;
  if (av !== viaActual) {
    viaActual = av;
    if (sem && sem.nivel !== 'verde') hablar(`Entras a ${av}: ${TEXTO_NIVEL[sem.nivel].toLowerCase()}.`);
  }

  const alerta = $('mj-alerta');
  if (cerca.length) {
    const { r, d } = cerca[0];
    alerta.className = `manejo-alerta ${r.tipo}`;
    alerta.textContent = `${TIPOS[r.tipo].icono} ${TIPOS[r.tipo].nombre} a ${metrosRedondos(d)} m`;
  } else {
    alerta.className = `manejo-alerta ${sem?.nivel ?? 'verde'}`;
    alerta.textContent = sem && sem.nivel !== 'verde' ? `${LUZ[sem.nivel]} ${TEXTO_NIVEL[sem.nivel]}` : '🟢 Sin incidentes cerca';
  }
  $('mj-via').textContent = av ? `Vas por ${av}${sem ? ` · ${TEXTO_NIVEL[sem.nivel]}` : ''}` : 'Fuera de los 3 corredores';
  if (velocidad !== null) $('mj-vel').innerHTML = velocidad === 'sim' ? '<b>SIM</b> recorrido de prueba' : `<b>${Math.round(velocidad)}</b> km/h`;
  const hp = horaPunta();
  $('mj-extra').textContent = hp.activa ? `⏰ Hora punta hasta ${hp.actual.hasta}` : '';
  seguir(p);
}

function alGPS(pos) {
  const p = [pos.coords.latitude, pos.coords.longitude];
  if (!dentroDeHuancayo(p)) {
    $('mj-alerta').textContent = 'Estás fuera de Huancayo';
    $('mj-simular').hidden = false;
    return;
  }
  const v = pos.coords.speed != null ? pos.coords.speed * 3.6 : null;
  revisar(p, v ?? 0);
}

async function iniciarManejo() {
  if (activo) return;
  activo = true;
  vistaPrevia = { centro: mapa.getCenter(), zoom: mapa.getZoom() };
  anunciados = new Set();
  viaActual = undefined;
  hoja.hidden = false;
  document.body.classList.add('manejando');
  mostrarPanel(false);
  $('mj-alerta').className = 'manejo-alerta';
  $('mj-alerta').textContent = 'Buscando tu ubicación…';
  $('mj-via').textContent = '';
  $('mj-vel').textContent = '—';
  $('mj-simular').hidden = estado.origenDatos !== 'demo';
  hablar('Modo manejo activado. Te avisaré de los incidentes cercanos.');

  try {
    bloqueoPantalla = await navigator.wakeLock?.request('screen');
  } catch {
    /* no disponible: la pantalla puede apagarse */
  }

  if ('geolocation' in navigator) {
    vigilancia = navigator.geolocation.watchPosition(alGPS, () => {
      $('mj-alerta').textContent = 'Sin GPS: revisa el permiso de ubicación';
      $('mj-simular').hidden = false;
    }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 });
  } else {
    $('mj-simular').hidden = false;
  }
}

function salirManejo() {
  activo = false;
  if (vigilancia !== null) navigator.geolocation.clearWatch(vigilancia);
  vigilancia = null;
  clearInterval(simulacion);
  simulacion = null;
  $('mj-simular').textContent = '▶ Simular recorrido';
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  bloqueoPantalla?.release?.().catch(() => {});
  bloqueoPantalla = null;
  hoja.hidden = true;
  document.body.classList.remove('manejando');
  mostrarPanel(true);
  if (vistaPrevia) setTimeout(() => mapa.setView(vistaPrevia.centro, vistaPrevia.zoom), 280);
}

// Simulación (modo demo / presentaciones): recorre Av. Ferrocarril de sur a norte
// pasando por los reportes de ejemplo, para escuchar las alertas sin salir a manejar.
function simular() {
  if (simulacion) {
    clearInterval(simulacion);
    simulacion = null;
    $('mj-simular').textContent = '▶ Simular recorrido';
    return;
  }
  if (vigilancia !== null) navigator.geolocation.clearWatch(vigilancia);
  vigilancia = null;
  const eje = AVENIDAS.find((a) => a.nombre === 'Av. Ferrocarril').eje;
  let s = proyectar([-12.0845, -75.213], eje).s;
  const fin = proyectar([-12.0555, -75.213], eje).s;
  $('mj-simular').textContent = '⏸ Pausar';
  avisar('Simulación: recorrido por Av. Ferrocarril (sur → norte).', 'info');
  simulacion = setInterval(() => {
    s += 18;
    if (s >= fin) {
      clearInterval(simulacion);
      simulacion = null;
      $('mj-simular').textContent = '▶ Simular recorrido';
      hablar('Fin del recorrido de prueba.');
      return;
    }
    revisar(puntoEnS(eje, s), 'sim');
  }, 350);
}

$('mj-salir').addEventListener('click', salirManejo);
$('mj-simular').addEventListener('click', simular);
$('mj-voz').addEventListener('click', (e) => {
  voz = !voz;
  e.currentTarget.setAttribute('aria-pressed', String(voz));
  e.currentTarget.textContent = voz ? '🔊 Voz' : '🔇 Sin voz';
  if (!voz && 'speechSynthesis' in window) speechSynthesis.cancel();
});
// Algunas voces se cargan tarde
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => {};
