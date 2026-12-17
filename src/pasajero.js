// Módulo pasajero: "¿A dónde vas?" → opciones en combi, taxi (tarifa justa) o a pie,
// con tiempos que incluyen el tráfico reportado y la hora punta. Se puede compartir el viaje.
import { TIPOS, contar, VEL_CAMINAR_KMH } from './config.js';
import { estado, $, escapar, avisar } from './estado.js';
import { estimarRutas, horaPunta, horaLlegada, horaPeru, TEXTO_NIVEL } from './analisis.js';
import { distancia, avenidaCercana } from './geo.js';
import { FRECUENTES, buscarLugar, resolverTexto } from './lugares.js';
import { viajesEnBus, tarifaTaxi, soles } from './transporte.js';
import { alTocar, ubicarme, dibujarTramos, dibujarRuta, limpiarRuta } from './mapa.js';
import { ponerHoja, esPC } from './panel.js';
import { verLinea } from './lineas.js';

const campos = {
  origen: { input: $('v-origen'), valor: null },
  destino: { input: $('v-destino'), valor: null },
};
const resultado = $('v-resultado');
let viaje = null; // { o, d, opciones, elegida }

const km = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
const LUZ = { verde: '🟢', amarillo: '🟡', rojo: '🔴' };

function saludo() {
  const h = +horaPeru().slice(0, 2);
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
}
$('v-saludo').textContent = `${saludo()}, ¿a dónde vas?`;

function fijar(cual, valor) {
  campos[cual].valor = valor;
  campos[cual].input.value = valor?.nombre ?? '';
}

for (const c of Object.values(campos)) {
  c.input.addEventListener('input', () => {
    const l = buscarLugar(c.input.value);
    c.valor = l && l.nombre === c.input.value ? { nombre: l.nombre, p: l.p } : null;
    // Elegir de la lista de sugerencias busca al instante
    if (c.valor && c === campos.destino) buscar();
  });
  c.input.addEventListener('focus', () => !esPC() && ponerHoja('lleno'));
}

// ---------- Destinos frecuentes ----------
$('v-frecuentes').innerHTML = FRECUENTES.map(
  ([icono, corto, nombre]) => `<button type="button" class="chip-lugar" data-lugar="${escapar(nombre)}"><span aria-hidden="true">${icono}</span>${escapar(corto)}</button>`
).join('');
$('v-frecuentes').addEventListener('click', (e) => {
  const b = e.target.closest('[data-lugar]');
  if (!b) return;
  const l = buscarLugar(b.dataset.lugar);
  fijar('destino', { nombre: l.nombre, p: l.p });
  buscar();
});

// ---------- Origen por GPS / tocando el mapa ----------
$('form-viaje').addEventListener('click', async (e) => {
  const gps = e.target.closest('[data-v-gps]');
  const elegir = e.target.closest('[data-v-elegir]');
  if (gps) {
    gps.disabled = true;
    const p = await ubicarme();
    gps.disabled = false;
    if (p) fijar('origen', { nombre: 'Mi ubicación', p });
  } else if (elegir) {
    const cual = elegir.dataset.vElegir;
    if (!esPC()) ponerHoja('mini');
    avisar(cual === 'origen' ? 'Toca el mapa donde estás.' : 'Toca el mapa a donde vas.', 'info', 6000);
    alTocar((p) => {
      alTocar(null);
      const av = avenidaCercana(p);
      fijar(cual, { nombre: `Punto en el mapa${av ? ` (${av})` : ''}`, p });
      if (!esPC()) ponerHoja('medio');
      if (campos.destino.valor) buscar();
    });
  }
});

async function origenActual() {
  const c = campos.origen;
  if (c.valor) return c.valor;
  if (c.input.value.trim()) {
    const v = await resolverTexto(c.input.value);
    if (v) fijar('origen', v);
    return v;
  }
  // Vacío = "Mi ubicación"
  const p = estado.miUbicacion ?? (await ubicarme());
  if (p) fijar('origen', { nombre: 'Mi ubicación', p });
  return p ? campos.origen.valor : null;
}

$('form-viaje').addEventListener('submit', (e) => {
  e.preventDefault();
  buscar();
});

async function buscar() {
  resultado.innerHTML = '<p class="nota">Buscando las mejores opciones…</p>';
  const d = campos.destino.valor ?? (campos.destino.input.value.trim() ? await resolverTexto(campos.destino.input.value) : null);
  if (d && !campos.destino.valor) fijar('destino', d);
  if (!d) {
    resultado.innerHTML = `<p class="error">${
      campos.destino.input.value.trim()
        ? `No encontramos “${escapar(campos.destino.input.value)}”. Elige un lugar de la lista o tócalo en el mapa.`
        : 'Escribe a dónde vas, elige un destino frecuente o tócalo en el mapa.'
    }</p>`;
    campos.destino.input.focus();
    return;
  }
  const o = await origenActual();
  if (!o) {
    resultado.innerHTML = '<p class="error">No sabemos desde dónde sales. Activa tu GPS, escribe el lugar o tócalo en el mapa (👆).</p>';
    return;
  }
  if (distancia(o.p, d.p) < 120) {
    resultado.innerHTML = '<p class="error">El origen y el destino están casi en el mismo lugar.</p>';
    return;
  }
  calcular(o, d);
}

// ---------- Opciones ----------
function calcular(o, d) {
  const ahora = Date.now();
  const opciones = [];

  for (const b of viajesEnBus(o.p, d.p, estado.reportes, ahora)) opciones.push({ modo: 'bus', ...b });

  const auto = estimarRutas(o.p, d.p, estado.reportes, ahora);
  const taxi = auto.sugerida;
  opciones.push({ modo: 'taxi', ruta: taxi, minutos: taxi.minutos + 3, tarifa: tarifaTaxi(taxi.metros), esAlterna: auto.esAlterna, evita: auto.masCorto });

  const aPie = distancia(o.p, d.p) * 1.25;
  if (aPie < 2500) opciones.push({ modo: 'pie', metros: aPie, minutos: Math.max(1, Math.round((aPie / 1000 / VEL_CAMINAR_KMH) * 60)) });

  // Sugerida: la más rápida; si la combi tarda poco más que el taxi, se prefiere por precio
  const masRapida = opciones.reduce((m, x) => (x.minutos < m.minutos ? x : m));
  const bus = opciones.find((x) => x.modo === 'bus');
  const sugerida = bus && bus.minutos - masRapida.minutos <= 10 ? bus : masRapida;
  sugerida.sugerida = true;

  viaje = { o, d, opciones, elegida: opciones.indexOf(sugerida), ahora };
  pintar();
  dibujar(sugerida);
}

function tarjetaOpcion(op, i) {
  const llegas = `llegas ${horaLlegada(op.minutos, viaje.ahora)}`;
  let icono, titulo, linea1, linea2 = '', precio;
  if (op.modo === 'bus') {
    icono = '🚌';
    titulo = `Combi <span class="codigo" style="--c:${op.linea.color}">${op.linea.codigo}</span> ${escapar(op.linea.nombre)}`;
    linea1 = `🚶 ${op.minCaminar1} min · sube en ${escapar(op.subir.nombre)}`;
    linea2 = op.demora ? `<span class="demora-txt ${op.nivel}">${LUZ[op.nivel]} +${op.demora} min por tráfico</span>` : `<span class="demora-txt verde">🟢 Sin demoras reportadas</span>`;
    precio = soles(op.tarifa);
  } else if (op.modo === 'taxi') {
    icono = '🚕';
    titulo = 'Taxi · <span class="justa">tarifa justa</span>';
    linea1 = op.ruta.tipo === 'corredor' ? `por ${escapar(op.ruta.nombre)}` : 'por calles internas';
    linea2 = op.esAlterna ? `<span class="demora-txt amarillo">🔀 evita ${escapar(op.evita.nombre)}</span>` : '';
    precio = op.tarifa.texto;
  } else {
    icono = '🚶';
    titulo = 'A pie';
    linea1 = `${km(op.metros)} · gratis y sin tráfico`;
    precio = 'S/ 0';
  }
  return `<li><button type="button" class="op-viaje${op.sugerida ? ' sugerida' : ''}" data-op="${i}" aria-pressed="${i === viaje.elegida}">
    <span class="op-icono" aria-hidden="true">${icono}</span>
    <span class="op-texto"><b>${titulo}</b><small>${linea1}</small>${linea2 ? `<small>${linea2}</small>` : ''}</span>
    <span class="op-lado"><b>${op.minutos} min</b><small class="precio">${precio}</small><small>${llegas}</small></span>
  </button></li>`;
}

function consejoHoraPunta() {
  const hp = horaPunta();
  if (!hp.activa) {
    const [h, m] = hp.proxima.desde.split(':').map(Number);
    const [ah, am] = horaPeru().split(':').map(Number);
    const faltan = (h * 60 + m - (ah * 60 + am) + 1440) % 1440;
    return faltan <= 40 ? `<p class="aviso-punta">⏰ La hora punta empieza a las ${hp.proxima.desde}: si sales ya, evitas la cola.</p>` : '';
  }
  const op = viaje.opciones[viaje.elegida];
  const ahorro = Math.round(op.minutos - op.minutos / 1.3);
  return `<p class="aviso-punta">⏰ Hora punta hasta las ${hp.actual.hasta}. ${
    ahorro >= 3 && op.modo !== 'pie' ? `Si puedes salir después, el viaje sería ≈ ${ahorro} min más corto.` : 'Los tiempos ya incluyen el tráfico extra.'
  }</p>`;
}

function detalle(op) {
  if (op.modo === 'bus') {
    const inc = op.incidentes.length
      ? (() => {
          const c = {};
          for (const r of op.incidentes) c[r.tipo] = (c[r.tipo] || 0) + 1;
          return `<p class="linea-inc">${Object.entries(c).map(([t, n]) => `${TIPOS[t].icono} ${contar(t, n)}`).join(', ')} en el tramo · ${TEXTO_NIVEL[op.nivel].toLowerCase()}</p>`;
        })()
      : '';
    return `<ol class="pasos-viaje" style="--c:${op.linea.color}">
        <li class="pie">🚶 Camina ${km(op.caminar1)} (${op.minCaminar1} min) hasta el paradero <b>${escapar(op.subir.nombre)}</b></li>
        <li class="bus">🚌 Toma la combi <b>${op.linea.codigo} · ${escapar(op.linea.nombre)}</b> dirección <b>${escapar(op.direccion)}</b><br>
          <small>Pasa cada ${op.linea.frecuencia[0]}–${op.linea.frecuencia[1]} min (espera ≈ ${op.espera} min) · ${op.paradas} paraderos · ${op.minBus} min a bordo · ${soles(op.tarifa)}</small></li>
        <li class="pie">🚏 Baja en <b>${escapar(op.bajar.nombre)}</b> y camina ${km(op.caminar2)} (${op.minCaminar2} min)</li>
        <li class="fin">📍 Llegas a <b>${escapar(viaje.d.nombre)}</b> a las <b>${horaLlegada(op.minutos, viaje.ahora)}</b></li>
      </ol>${inc}
      <div class="opcion-acciones">
        <button type="button" class="btn-sec" data-compartir>📤 Compartir mi viaje</button>
        <button type="button" class="btn-sec" data-linea="${op.linea.codigo}">🗺️ Ver línea completa</button>
      </div>`;
  }
  if (op.modo === 'taxi') {
    const r = op.tarifa.recargos.length ? ` (incluye ${op.tarifa.recargos.join(' y ')})` : '';
    return `<div class="tarifa-justa">
        <p class="tarifa-monto">${op.tarifa.texto}</p>
        <p class="nota">Tarifa justa <b>referencial</b> para ${km(op.ruta.metros)}${r}. Úsala para negociar.</p>
        <ul>
          <li>Acuerda el precio <b>antes de subir</b>.</li>
          <li>Ruta sugerida ${op.ruta.tipo === 'corredor' ? `por <b>${escapar(op.ruta.nombre)}</b>` : 'por calles internas'} · ≈ ${op.ruta.minutos} min de viaje.</li>
          <li>Prefiere taxis formales y <b>comparte tu viaje</b> con alguien de confianza.</li>
        </ul>
      </div>
      <div class="opcion-acciones">
        <button type="button" class="btn-sec" data-compartir>📤 Compartir mi viaje</button>
      </div>`;
  }
  return `<p class="nota">🚶 ${km(op.metros)} caminando (≈ ${op.minutos} min). Usa las veredas y cruza por las esquinas.</p>
    <div class="opcion-acciones"><button type="button" class="btn-sec" data-compartir>📤 Compartir mi viaje</button></div>`;
}

function pintar() {
  const { o, d, opciones, elegida } = viaje;
  resultado.innerHTML = `
    <p class="viaje-cabecera"><span>${escapar(o.nombre)}</span> → <b>${escapar(d.nombre)}</b></p>
    ${consejoHoraPunta()}
    <ul class="opciones-viaje">${opciones.map(tarjetaOpcion).join('')}</ul>
    <div id="v-detalle" class="v-detalle">${detalle(opciones[elegida])}</div>
    <p class="nota">Tiempos aproximados según distancia, reportes de los últimos 30 min y hora punta. Pasajes y tarifas referenciales.</p>
    <button type="button" class="btn-enlace" data-limpiar>✕ Nuevo viaje</button>`;
}

function dibujar(op) {
  const { o, d } = viaje;
  const ir = () => {
    if (op.modo === 'bus') {
      const g = op.geometria;
      dibujarTramos(
        [
          { puntos: g.caminar1, modo: 'caminar' },
          { puntos: g.bus, modo: 'bus', color: op.linea.color },
          { puntos: g.caminar2, modo: 'caminar' },
        ],
        [{ ...op.subir, color: op.linea.color }, { ...op.bajar, color: op.linea.color }]
      );
    } else if (op.modo === 'taxi') {
      dibujarRuta(op.ruta);
    } else {
      dibujarTramos([{ puntos: [o.p, d.p], modo: 'caminar' }]);
    }
  };
  if (!esPC()) {
    ponerHoja('medio');
    setTimeout(ir, 280);
  } else ir();
}

async function compartir() {
  const { o, d, opciones, elegida, ahora } = viaje;
  const op = opciones[elegida];
  const como =
    op.modo === 'bus'
      ? `en la combi ${op.linea.codigo} (${op.linea.nombre}), subo en ${op.subir.nombre}`
      : op.modo === 'taxi'
        ? 'en taxi'
        : 'a pie';
  const texto = `🚦 Voy de ${o.nombre} a ${d.nombre} ${como}. Llego aprox. a las ${horaLlegada(op.minutos, ahora)}. (RUTA WANKA · Huancayo)`;
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Mi viaje', text: texto, url: location.origin });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${texto} ${location.origin}`)}`, '_blank', 'noopener');
}

resultado.addEventListener('click', (e) => {
  const b = e.target.closest('[data-op]');
  if (b && viaje) {
    viaje.elegida = +b.dataset.op;
    pintar();
    dibujar(viaje.opciones[viaje.elegida]);
    return;
  }
  if (e.target.closest('[data-compartir]')) compartir();
  const l = e.target.closest('[data-linea]');
  if (l) verLinea(l.dataset.linea);
  if (e.target.closest('[data-limpiar]')) {
    limpiarRuta();
    resultado.innerHTML = '';
    viaje = null;
    fijar('destino', null);
    campos.destino.input.focus();
  }
});
