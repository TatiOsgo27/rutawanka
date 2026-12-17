// Panel con pestañas: lateral en computadora, hoja inferior deslizable en celular.
import { TIPOS, CONTACTO, HORAS_VISIBLES, contar } from './config.js';
import { estado, suscribir, $, escapar, haceCuanto } from './estado.js';
import { semaforo, horaPunta, horaPeru, corredorDe, TEXTO_NIVEL } from './analisis.js';
import { mapa, pintarReportes, verReporte, verCorredor } from './mapa.js';

const panel = $('panel');
const cuerpo = document.body;
const pc = window.matchMedia('(min-width: 900px)');
export const esPC = () => pc.matches;

// ================= Disposición =================
// Celular: 'mini' (solo pestañas) | 'medio' | 'lleno'.  Se puede ocultar del todo.
let posicion = 'mini';
let visible = true;

const alturas = () => {
  const total = window.innerHeight - $('mapa').getBoundingClientRect().top - 8;
  const mini = $('contenido').offsetTop;
  return { mini, medio: Math.max(mini + 160, Math.round(window.innerHeight * 0.55)), lleno: total };
};

function aplicar({ animar = true } = {}) {
  cuerpo.classList.toggle('panel-oculto', !visible);
  $('btn-panel').setAttribute('aria-expanded', String(visible));
  const textoPanel = visible ? 'Ocultar panel' : 'Mostrar panel';
  $('btn-panel-texto').textContent = textoPanel;
  $('btn-panel').ariaLabel = $('btn-panel').title = textoPanel;

  if (esPC()) {
    panel.style.transform = '';
    panel.style.height = '';
    cuerpo.style.setProperty('--hoja-visible', '0px');
    cuerpo.style.setProperty('--alto-mini', '0px');
    panel.style.removeProperty('--relleno-inferior');
    delete cuerpo.dataset.hoja;
  } else {
    const h = alturas();
    const actual = visible ? h[posicion] : 0;
    panel.style.transition = animar ? '' : 'none';
    panel.style.height = `${h.lleno}px`;
    panel.style.transform = `translateY(${h.lleno - actual}px)`;
    cuerpo.style.setProperty('--hoja-visible', `${actual}px`);
    cuerpo.style.setProperty('--alto-mini', `${visible ? h.mini : 0}px`);
    cuerpo.dataset.hoja = visible ? posicion : 'oculta';
    // La parte de la hoja que queda bajo el borde de la pantalla no se ve:
    // se agrega como relleno para poder desplazar el contenido hasta el final.
    panel.style.setProperty('--relleno-inferior', `${h.lleno - Math.max(actual, h.mini)}px`);
  }
  // El mapa cambia de tamaño: avisar a Leaflet cuando termine la animación
  setTimeout(() => mapa.invalidateSize({ pan: false }), animar ? 260 : 0);
}

/** Cambia la altura de la hoja (solo celular). */
export function ponerHoja(p) {
  if (esPC()) return;
  posicion = p;
  visible = true;
  aplicar();
}

export function mostrarPanel(si) {
  visible = si;
  aplicar();
}

export function alternarPanel() {
  visible = !visible;
  if (visible && !esPC() && posicion === 'mini') posicion = 'medio';
  aplicar();
}

$('btn-panel').addEventListener('click', alternarPanel);
pc.addEventListener('change', () => aplicar({ animar: false }));
window.addEventListener('resize', () => aplicar({ animar: false }));

// ----- Arrastrar la hoja (celular) -----
let arrastre = null;
const cabecera = $('panel-cabecera');

cabecera.addEventListener('pointerdown', (e) => {
  if (esPC() || e.target.closest('button[role="tab"]')) return;
  const h = alturas();
  arrastre = { y0: e.clientY, t0: performance.now(), alto0: h[posicion], h, movido: false };
  cabecera.setPointerCapture(e.pointerId);
  panel.style.transition = 'none';
});

cabecera.addEventListener('pointermove', (e) => {
  if (!arrastre) return;
  const dy = e.clientY - arrastre.y0;
  if (Math.abs(dy) > 6) arrastre.movido = true;
  const alto = Math.min(arrastre.h.lleno, Math.max(arrastre.h.mini, arrastre.alto0 - dy));
  panel.style.transform = `translateY(${arrastre.h.lleno - alto}px)`;
});

function soltar(e) {
  if (!arrastre) return;
  const { y0, t0, alto0, h, movido } = arrastre;
  arrastre = null;
  panel.style.transition = '';
  if (!movido) {
    // Toque: alterna entre mini y medio
    posicion = posicion === 'mini' ? 'medio' : 'mini';
    return aplicar();
  }
  const dy = e.clientY - y0;
  const velocidad = dy / (performance.now() - t0); // px/ms (+ hacia abajo)
  const alto = alto0 - dy;
  const orden = ['mini', 'medio', 'lleno'];
  if (Math.abs(velocidad) > 0.5) {
    const i = orden.indexOf(posicion) + (velocidad < 0 ? 1 : -1);
    posicion = orden[Math.max(0, Math.min(2, i))];
  } else {
    posicion = orden.reduce((m, p) => (Math.abs(h[p] - alto) < Math.abs(h[m] - alto) ? p : m));
  }
  aplicar();
}
cabecera.addEventListener('pointerup', soltar);
cabecera.addEventListener('pointercancel', soltar);

$('agarre').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    ponerHoja(posicion === 'mini' ? 'medio' : 'mini');
  }
});

// ================= Pestañas =================
// Cada módulo (pasajero / conductor) muestra sus propias 4 pestañas.
const pestanas = [...panel.querySelectorAll('[role="tab"]')];
const visibles = () => pestanas.filter((t) => !t.hidden).sort((a, b) => a.style.order - b.style.order);
export let pestanaActual = null;

/** Muestra solo las pestañas indicadas, en ese orden. etiquetas: { id: 'Texto' } opcional. */
export function configurarPestanas(ids, etiquetas = {}) {
  for (const t of pestanas) {
    const id = t.id.slice(4);
    const i = ids.indexOf(id);
    t.hidden = i < 0;
    t.style.order = i;
    const etiqueta = t.querySelector('.etiqueta-tab');
    etiqueta.textContent = etiquetas[id] ?? etiqueta.dataset.base ?? etiqueta.textContent;
    etiqueta.dataset.base ??= etiqueta.textContent;
  }
}

export function abrirPestana(id, { expandir = true } = {}) {
  pestanaActual = id;
  for (const t of pestanas) {
    const activa = t.id === `tab-${id}`;
    t.setAttribute('aria-selected', String(activa));
    t.tabIndex = activa ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = !activa;
  }
  $('contenido').scrollTop = 0;
  if (expandir && !esPC() && posicion === 'mini') ponerHoja('medio');
}

pestanas.forEach((t) => {
  t.addEventListener('click', () => abrirPestana(t.id.slice(4)));
  t.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    const lista = visibles();
    const sig = lista[(lista.indexOf(t) + d + lista.length) % lista.length];
    sig.focus();
    abrirPestana(sig.id.slice(4));
  });
});

// ================= Estado (semáforos + hora punta) =================
const LUZ = { verde: '🟢', amarillo: '🟡', rojo: '🔴' };

function detalleCorredor(s) {
  if (!s.total) return 'Sin reportes en los últimos 30 min';
  const partes = Object.entries(s.cuenta)
    .filter(([, n]) => n)
    .map(([t, n]) => contar(t, n));
  return `${partes.join(', ')} · último ${haceCuanto(s.ultimo)}`;
}

function pintarEstado() {
  const sem = semaforo(estado.reportes);
  const hp = horaPunta();

  // Resumen compacto (siempre visible arriba del panel)
  $('resumen').innerHTML =
    sem.map((s) => `<span class="mini-luz ${s.nivel}" title="${s.nombre}: ${TEXTO_NIVEL[s.nivel]}">${LUZ[s.nivel]} ${s.nombre.replace('Av. ', '')}</span>`).join('') +
    (hp.activa ? '<span class="mini-punta">⏰ Hora punta</span>' : '');

  $('hora-punta').className = `tarjeta hora-punta${hp.activa ? ' activa' : ''}`;
  // Línea del día de 05:00 a 23:00 con las franjas de hora punta y la hora actual
  const [ini, fin] = [5 * 60, 23 * 60];
  const pct = (m) => (Math.min(fin, Math.max(ini, m)) - ini) / (fin - ini) * 100;
  const [h, m] = horaPeru().split(':').map(Number);
  const dia = `<div class="dia" aria-hidden="true">${hp.franjas
    .map((f) => `<i style="left:${pct(f.ini)}%;width:${pct(f.fin) - pct(f.ini)}%"></i>`)
    .join('')}<b style="left:${pct(h * 60 + m)}%"></b></div>
    <div class="dia-horas" aria-hidden="true"><span>5:00</span><span>9:00</span><span>13:00</span><span>17:00</span><span>21:00</span><span>23:00</span></div>`;

  $('hora-punta').innerHTML = (hp.activa
    ? `<b>⏰ Ahora es hora punta</b> (${hp.actual.desde}–${hp.actual.hasta}).<br>Espera más tráfico y sal con tiempo.`
    : `<b>🕒 Fuera de hora punta</b> · son las ${horaPeru()}.<br>Próxima: ${hp.proxima.desde}–${hp.proxima.hasta}.`) + dia;

  $('semaforos').innerHTML = sem
    .map(
      (s) => `<li class="semaforo ${s.nivel}">
        <div class="luces" role="img" aria-label="Semáforo ${s.nivel}">
          <i class="luz rojo"></i><i class="luz amarillo"></i><i class="luz verde"></i>
        </div>
        <div class="semaforo-texto">
          <h3><i class="linea" style="background:${s.color}"></i>${s.nombre}</h3>
          <p class="nivel">${TEXTO_NIVEL[s.nivel]}</p>
          <p class="detalle">${detalleCorredor(s)}</p>
        </div>
        <button type="button" class="btn-sec" data-corredor="${s.nombre}">Ver</button>
      </li>`
    )
    .join('');

  const hora = estado.fechaDatos ? horaPeru(new Date(estado.fechaDatos)) : null;
  $('nota-datos').textContent =
    estado.origenDatos === 'demo'
      ? 'Modo demo: se muestran reportes de ejemplo.'
      : estado.origenDatos === 'cache'
        ? hora ? `Sin conexión: mostrando lo último cargado (${hora}).` : 'Sin conexión y sin datos guardados todavía.'
        : `Actualizado a las ${hora}.`;
}

$('semaforos').addEventListener('click', (e) => {
  const b = e.target.closest('[data-corredor]');
  if (!b) return;
  if (!esPC()) ponerHoja('mini');
  verCorredor(b.dataset.corredor);
});

// ================= Reportes (lista + filtros) =================
const pasaFiltros = (r) => {
  const { tipos, corredor } = estado.filtros;
  if (!tipos.has(r.tipo)) return false;
  if (corredor === 'todos') return true;
  const c = corredorDe(r);
  return corredor === 'otras' ? !c : c === corredor;
};

function pintarReportesPanel() {
  const visibles = estado.reportes.filter(pasaFiltros);
  pintarReportes(visibles); // el mapa muestra lo mismo que la lista

  const total = estado.reportes.length;
  $('conteo').textContent = total
    ? `Mostrando ${visibles.length} de ${total} reportes de las últimas ${HORAS_VISIBLES} horas.`
    : `No hay reportes en las últimas ${HORAS_VISIBLES} horas.`;

  $('lista-reportes').innerHTML = visibles.length
    ? visibles
        .map((r) => {
          const t = TIPOS[r.tipo];
          const etiqueta = r.pendiente ? '<span class="etiqueta">Pendiente de envío</span>' : r.ejemplo ? '<span class="etiqueta">Ejemplo</span>' : '';
          return `<li class="item-reporte">
            <span class="icono-tipo" style="--c:${t.color}" aria-hidden="true">${t.icono}</span>
            <div class="item-texto">
              <span class="item-titulo"><b>${t.nombre}</b> ${etiqueta}</span>
              <span>${escapar(corredorDe(r) ?? 'Otra calle')}</span>
              <span class="hora">${haceCuanto(r.created_at)} · ${horaPeru(new Date(r.created_at))}</span>
            </div>
            <button type="button" class="btn-sec" data-ver="${escapar(r.id)}">Ver en el mapa</button>
          </li>`;
        })
        .join('')
    : total
      ? '<li class="vacio">Ningún reporte coincide con los filtros.</li>'
      : '<li class="vacio">Todo tranquilo por ahora. 👍</li>';
}

$('lista-reportes').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ver]');
  if (!b) return;
  if (!esPC()) ponerHoja('mini');
  setTimeout(() => verReporte(b.dataset.ver), esPC() ? 0 : 280);
});

for (const chip of panel.querySelectorAll('.chip')) {
  chip.addEventListener('click', () => {
    const { tipos } = estado.filtros;
    const tipo = chip.dataset.tipo;
    tipos.has(tipo) ? tipos.delete(tipo) : tipos.add(tipo);
    chip.setAttribute('aria-pressed', String(tipos.has(tipo)));
    pintarReportesPanel();
  });
}
$('filtro-corredor').addEventListener('change', (e) => {
  estado.filtros.corredor = e.target.value;
  pintarReportesPanel();
});

// ================= Info: contacto =================
const contacto = [];
if (CONTACTO.correo) contacto.push(`<a class="btn-sec" href="mailto:${escapar(CONTACTO.correo)}">✉️ ${escapar(CONTACTO.correo)}</a>`);
if (CONTACTO.whatsapp) contacto.push(`<a class="btn-sec" href="https://wa.me/${escapar(CONTACTO.whatsapp.replace(/\D/g, ''))}" target="_blank" rel="noopener">💬 WhatsApp</a>`);
$('contacto').innerHTML = contacto.length
  ? `<p>¿Sugerencias o problemas con la app? Escríbenos:</p><p class="contacto-enlaces">${contacto.join(' ')}</p>`
  : '<p class="nota">Aún no se configuró un medio de contacto. Para emergencias, usa los números de arriba.</p>';

// ================= Inicio =================
let primeraVez = true;
suscribir(() => {
  pintarEstado();
  pintarReportesPanel();
  if (primeraVez) {
    primeraVez = false;
    aplicar({ animar: false }); // la cabecera ya tiene su alto definitivo
  }
});
aplicar({ animar: false });
