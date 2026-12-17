// Pestaña Rutas: origen y destino → ruta sugerida con tiempo estimado.
import { TIPOS, contar } from './config.js';
import { estado, $, escapar, avisar } from './estado.js';
import { estimarRutas, TEXTO_NIVEL } from './analisis.js';
import { avenidaCercana } from './geo.js';
import { LUGARES, buscarLugar, resolverTexto } from './lugares.js';
import { alTocar, ubicarme, dibujarRuta, limpiarRuta } from './mapa.js';
import { ponerHoja, esPC } from './panel.js';
import { tarifaTaxi } from './transporte.js';

const campos = {
  origen: { input: $('origen'), valor: null },
  destino: { input: $('destino'), valor: null },
};
const resultado = $('resultado-ruta');
let ultima = null;

$('lugares').innerHTML = LUGARES.map((l) => `<option value="${escapar(l.nombre)}"></option>`).join('');

function fijar(cual, valor) {
  campos[cual].valor = valor;
  campos[cual].input.value = valor?.nombre ?? '';
}

for (const [cual, c] of Object.entries(campos)) {
  c.input.addEventListener('input', () => {
    const l = buscarLugar(c.input.value);
    c.valor = l && l.nombre === c.input.value ? { nombre: l.nombre, p: l.p } : null;
  });
  c.input.addEventListener('focus', () => !esPC() && ponerHoja('lleno'));
  c.input.dataset.cual = cual;
}

// ---------- "Usar mi ubicación" y "Tocar en el mapa" ----------
$('form-ruta').addEventListener('click', async (e) => {
  const gps = e.target.closest('[data-gps]');
  const elegir = e.target.closest('[data-elegir]');
  if (gps) {
    gps.disabled = true;
    const p = await ubicarme();
    gps.disabled = false;
    if (p) fijar(gps.dataset.gps, { nombre: 'Mi ubicación', p });
  } else if (elegir) {
    const cual = elegir.dataset.elegir;
    if (!esPC()) ponerHoja('mini');
    avisar(`Toca el mapa para elegir el ${cual}.`, 'info', 6000);
    alTocar((p) => {
      alTocar(null);
      const av = avenidaCercana(p);
      fijar(cual, { nombre: `Punto en el mapa${av ? ` (${av})` : ''}`, p });
      if (!esPC()) ponerHoja('medio');
      if (campos.origen.valor && campos.destino.valor) calcular();
    });
  }
});

$('btn-intercambiar').addEventListener('click', () => {
  const [o, d] = [campos.origen.valor, campos.destino.valor];
  const [to, td] = [campos.origen.input.value, campos.destino.input.value];
  campos.origen.valor = d;
  campos.destino.valor = o;
  campos.origen.input.value = td;
  campos.destino.input.value = to;
});

// ---------- Buscar texto libre ----------
async function resolver(cual) {
  const c = campos[cual];
  if (c.valor) return c.valor;
  const texto = c.input.value.trim();
  if (!texto) return null;
  const valor = await resolverTexto(texto);
  if (valor) fijar(cual, valor);
  return valor;
}

$('form-ruta').addEventListener('submit', async (e) => {
  e.preventDefault();
  resultado.innerHTML = '<p class="nota">Buscando…</p>';
  const [o, d] = [await resolver('origen'), await resolver('destino')];
  const falta = !o ? 'origen' : !d ? 'destino' : null;
  if (falta) {
    const texto = campos[falta].input.value.trim();
    resultado.innerHTML = `<p class="error">${
      texto
        ? `No encontramos “${escapar(texto)}”. Elige un lugar de la lista, usa tu ubicación o tócalo en el mapa.`
        : `Falta el ${falta}. Escríbelo, usa tu ubicación o tócalo en el mapa.`
    }</p>`;
    campos[falta].input.focus();
    return;
  }
  calcular();
});

// ---------- Resultado ----------
const km = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

function resumenIncidentes(op) {
  if (op.tipo === 'calles') return 'Sin datos de reportes para calles internas';
  if (!op.incidentes.length) return '🟢 Sin reportes en el tramo';
  const cuenta = {};
  for (const r of op.incidentes) cuenta[r.tipo] = (cuenta[r.tipo] || 0) + 1;
  const luz = { verde: '🟢', amarillo: '🟡', rojo: '🔴' }[op.nivel];
  return `${luz} ${Object.entries(cuenta).map(([t, n]) => `${TIPOS[t].icono} ${contar(t, n)}`).join(', ')} en el tramo`;
}

const porDonde = (op) => (op.tipo === 'corredor' ? `por ${op.nombre}` : 'por calles internas');

const enlaceMaps = (o, d, op) => {
  const f = ([a, b]) => `${a.toFixed(5)},${b.toFixed(5)}`;
  const paradas = op.tipo === 'corredor' ? `&waypoints=${encodeURIComponent(`${f(op.entrada)}|${f(op.salida)}`)}` : '';
  return `https://www.google.com/maps/dir/?api=1&origin=${f(o)}&destination=${f(d)}${paradas}&travelmode=driving`;
};

function calcular() {
  const o = campos.origen.valor, d = campos.destino.valor;
  if (!o || !d) return;
  const r = estimarRutas(o.p, d.p, estado.reportes);
  ultima = { o, d, r };

  const cabecera = r.esAlterna
    ? `<p class="ruta-titulo alterna">🔀 <b>Ruta alterna sugerida: ${escapar(porDonde(r.sugerida))}</b> (≈ ${r.sugerida.minutos} min). Evita ${escapar(r.masCorto.nombre)}: ${TEXTO_NIVEL[r.masCorto.nivel].toLowerCase()}.</p>`
    : `<p class="ruta-titulo">✅ <b>Ruta sugerida: ${escapar(porDonde(r.sugerida))}</b> (≈ ${r.sugerida.minutos} min).</p>`;

  const tarifa = document.body.dataset.perfil === 'taxi'
    ? `<p class="tarifa-linea">💰 Tarifa justa referencial para este viaje: <b>${tarifaTaxi(r.sugerida.metros).texto}</b></p>`
    : '';

  resultado.innerHTML = `
    ${cabecera}
    ${r.horaPunta ? '<p class="aviso-punta">⏰ Hora punta: los tiempos ya incluyen un 30% extra.</p>' : ''}
    ${tarifa}
    <button type="button" class="btn-principal btn-manejar" data-manejar>🎧 Manejar con alertas por voz</button>
    <ol class="opciones">
      ${r.opciones
        .map(
          (op, i) => `<li class="opcion${op === r.sugerida ? ' sugerida' : ''}">
            <div class="opcion-cabecera">
              <i class="linea" style="background:${op.color}"></i>
              <b>${op.tipo === 'corredor' ? `Por ${op.nombre}` : op.nombre}</b>
              <span class="minutos">≈ ${op.minutos} min</span>
            </div>
            <p class="opcion-detalle">${km(op.metros)} · ${resumenIncidentes(op)}</p>
            <div class="opcion-acciones">
              <button type="button" class="btn-sec" data-opcion="${i}">Ver en el mapa</button>
              <a class="btn-enlace" href="${enlaceMaps(o.p, d.p, op)}" target="_blank" rel="noopener">Abrir en Google Maps ↗</a>
            </div>
          </li>`
        )
        .join('')}
    </ol>
    <p class="nota">Tiempo aproximado según distancia, reportes de los últimos 30 min y hora punta. No reemplaza a un navegador GPS.</p>
    <button type="button" class="btn-enlace" id="btn-limpiar-ruta">✕ Borrar ruta del mapa</button>`;

  // En celular baja la hoja a media pantalla para que se vea la ruta
  if (!esPC()) {
    ponerHoja('medio');
    setTimeout(() => dibujarRuta(r.sugerida), 280);
  } else dibujarRuta(r.sugerida);
}

resultado.addEventListener('click', (e) => {
  if (e.target.closest('[data-manejar]')) document.dispatchEvent(new CustomEvent('rw:manejar'));
  const b = e.target.closest('[data-opcion]');
  if (b && ultima) {
    if (!esPC()) ponerHoja('mini');
    setTimeout(() => dibujarRuta(ultima.r.opciones[+b.dataset.opcion]), esPC() ? 0 : 280);
  }
  if (e.target.id === 'btn-limpiar-ruta') {
    limpiarRuta();
    resultado.innerHTML = '';
    ultima = null;
  }
});
