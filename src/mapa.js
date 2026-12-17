// Mapa Leaflet: avenidas, reportes, mi ubicación, ruta dibujada y leyenda.
import L from 'leaflet';
import { AVENIDAS } from './avenidas.js';
import { CENTRO_HUANCAYO, LIMITES, TIPOS } from './config.js';
import { estado, escapar, haceCuanto, avisar } from './estado.js';
import { corredorDe } from './analisis.js';

const limites = L.latLngBounds(LIMITES);

export const mapa = L.map('mapa', {
  center: CENTRO_HUANCAYO,
  zoom: 15,
  minZoom: 12,
  maxZoom: 19,
  maxBounds: limites.pad(0.2),
  zoomControl: false,
});
L.control.zoom({ position: 'topright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(mapa);

L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
}).addTo(mapa);

// ---------- Avenidas ----------
const lineasAvenida = {};
for (const av of AVENIDAS) {
  L.polyline(av.lineas, { color: '#fff', weight: 10, opacity: 0.9, interactive: false }).addTo(mapa);
  lineasAvenida[av.nombre] = L.polyline(av.lineas, { color: av.color, weight: 6, opacity: 0.95 })
    .bindTooltip(av.nombre, { sticky: true })
    .addTo(mapa);
}

/** Muestra un corredor completo en el mapa. */
export function verCorredor(nombre) {
  const linea = lineasAvenida[nombre];
  if (!linea) return;
  mapa.fitBounds(linea.getBounds(), { paddingTopLeft: [20, 20], paddingBottomRight: [20, margenInferior()] });
  linea.openTooltip(linea.getCenter());
}

// ---------- Controles: leyenda y "centrar en mi ubicación" ----------
const Leyenda = L.Control.extend({
  onAdd() {
    const div = L.DomUtil.create('div', 'leyenda');
    div.innerHTML = `<details><summary>Leyenda</summary><ul>${
      AVENIDAS.map((a) => `<li><i class="linea" style="background:${a.color}"></i>${a.nombre}</li>`).join('') +
      Object.values(TIPOS).map((t) => `<li><i class="punto" style="background:${t.color}">${t.icono}</i>${t.nombre}</li>`).join('') +
      '<li class="solo-pasajero"><i class="punto paradero"></i>Paradero</li>' +
      '<li><i class="punto yo"></i>Tú</li>'
    }</ul></details>`;
    L.DomEvent.disableClickPropagation(div);
    L.DomEvent.disableScrollPropagation(div);
    return div;
  },
});
new Leyenda({ position: 'topleft' }).addTo(mapa);

const BotonGPS = L.Control.extend({
  onAdd() {
    const b = L.DomUtil.create('button', 'btn-gps');
    b.type = 'button';
    b.title = b.ariaLabel = 'Centrar en mi ubicación';
    b.innerHTML = '<span aria-hidden="true">◎</span>';
    L.DomEvent.disableClickPropagation(b);
    L.DomEvent.on(b, 'click', () => ubicarme({ centrar: true }));
    return b;
  },
});
new BotonGPS({ position: 'topright' }).addTo(mapa);

// ---------- Zona del mapa tapada por hojas inferiores (celular) ----------
export function zonaCubierta() {
  const caja = mapa.getContainer().getBoundingClientRect();
  const cx = caja.left + caja.width / 2;
  let cubierto = 0;
  for (const el of document.querySelectorAll('[data-cubre-mapa]')) {
    if (el.hidden) continue;
    const r = el.getBoundingClientRect();
    // Solo cuenta lo que tapa el centro horizontal del mapa (no el panel lateral de PC)
    if (r.height === 0 || r.left > cx || r.right < cx) continue;
    if (r.top < caja.bottom && r.bottom > caja.top) cubierto = Math.max(cubierto, caja.bottom - r.top);
  }
  return Math.max(0, Math.min(cubierto, caja.height - 120));
}

// Margen inferior al encuadrar: hojas que tapan el mapa + el botón "Reportar"
// (siempre deja al menos 180 px de mapa a la vista, si no Leaflet acerca al máximo)
const margenInferior = () => Math.max(0, Math.min(zonaCubierta() + 100, mapa.getSize().y - 180));

/** Centra un punto en la parte visible del mapa (no tapada por las hojas). */
export function centrarVisible(latlng, zoom = Math.max(mapa.getZoom(), 16)) {
  const p = mapa.project(latlng, zoom).add([0, zonaCubierta() / 2]);
  mapa.flyTo(mapa.unproject(p, zoom), zoom, { duration: 0.6 });
}

// ---------- Mi ubicación ----------
const puntoYo = L.circleMarker(CENTRO_HUANCAYO, {
  radius: 8, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1, interactive: false,
});

/** Marca mi posición en el mapa (GPS o simulación). */
export function ponerYo(p) {
  estado.miUbicacion = p;
  puntoYo.setLatLng(p).addTo(mapa);
}

/** Sigue mi posición (modo manejo): centra sin animaciones largas. */
export function seguir(p, zoom = 16) {
  ponerYo(p);
  const z = Math.max(mapa.getZoom(), zoom);
  const q = mapa.project(p, z).add([0, zonaCubierta() / 2]);
  mapa.setView(mapa.unproject(q, z), z, { animate: true, duration: 0.5 });
}

export const dentroDeHuancayo = (p) => limites.contains(p);

/** Pide el GPS. Devuelve [lat, lng] o null. */
export function ubicarme({ centrar = false, silencioso = false } = {}) {
  return new Promise((resolver) => {
    if (!('geolocation' in navigator)) {
      if (!silencioso) avisar('Tu navegador no permite usar el GPS.', 'error');
      return resolver(null);
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = [pos.coords.latitude, pos.coords.longitude];
        if (!limites.contains(p)) {
          if (!silencioso) avisar('Estás fuera de Huancayo: elige el lugar tocando el mapa.');
          return resolver(null);
        }
        ponerYo(p);
        if (centrar) centrarVisible(p, Math.max(mapa.getZoom(), 17));
        resolver(p);
      },
      () => {
        if (!silencioso) avisar('No pudimos usar tu GPS. Revisa el permiso de ubicación o toca el mapa.', 'error');
        resolver(null);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  });
}

// ---------- Reportes ----------
const capaReportes = L.layerGroup().addTo(mapa);
const marcadores = new Map();

const icono = (r) =>
  L.divIcon({
    className: '',
    html: `<div class="marcador${r.pendiente ? ' pendiente' : ''}" style="--c:${TIPOS[r.tipo].color}">${TIPOS[r.tipo].icono}</div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18],
  });

export function textoPopup(r) {
  const t = TIPOS[r.tipo];
  const etiqueta = r.pendiente ? '<span class="etiqueta">Pendiente de envío</span>' : r.ejemplo ? '<span class="etiqueta">Ejemplo</span>' : '';
  return `<b>${t.icono} ${t.nombre}</b> ${etiqueta}<br>${escapar(corredorDe(r) ?? 'Otra calle')}<br><small>${haceCuanto(r.created_at)}</small>`;
}

export function pintarReportes(reportes) {
  capaReportes.clearLayers();
  marcadores.clear();
  for (const r of reportes) {
    if (!TIPOS[r.tipo]) continue;
    const m = L.marker([r.lat, r.lng], { icon: icono(r), keyboard: false, title: TIPOS[r.tipo].nombre })
      .bindPopup(textoPopup(r))
      .addTo(capaReportes);
    marcadores.set(String(r.id), m);
  }
}

export function verReporte(id) {
  const m = marcadores.get(String(id));
  if (!m) return;
  centrarVisible(m.getLatLng(), Math.max(mapa.getZoom(), 17));
  mapa.once('moveend', () => m.openPopup());
}

// ---------- Ruta ----------
const capaRuta = L.layerGroup().addTo(mapa);

const pinRuta = (letra, color) =>
  L.divIcon({ className: '', html: `<div class="pin-ruta" style="--c:${color}">${letra}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] });

export function dibujarRuta(opcion) {
  capaRuta.clearLayers();
  const g = opcion.geometria;
  if (opcion.tipo === 'corredor') {
    const opts = { color: '#1c1917', weight: 4, dashArray: '6 8', opacity: 0.85 };
    L.polyline([g[0], g[1]], opts).addTo(capaRuta);
    L.polyline([g.at(-2), g.at(-1)], opts).addTo(capaRuta);
    L.polyline(g.slice(1, -1), { color: '#1c1917', weight: 12, opacity: 0.35 }).addTo(capaRuta);
    L.polyline(g.slice(1, -1), { color: '#facc15', weight: 6, opacity: 1 }).addTo(capaRuta);
  } else {
    L.polyline(g, { color: '#1c1917', weight: 5, dashArray: '2 10', lineCap: 'round' }).addTo(capaRuta);
  }
  L.marker(g[0], { icon: pinRuta('A', '#15803d'), interactive: false, zIndexOffset: 2000 }).addTo(capaRuta);
  L.marker(g.at(-1), { icon: pinRuta('B', '#b91c1c'), interactive: false, zIndexOffset: 2000 }).addTo(capaRuta);
  mapa.fitBounds(L.latLngBounds(g), { paddingTopLeft: [50, 50], paddingBottomRight: [50, margenInferior()] });
}

export const limpiarRuta = () => capaRuta.clearLayers();

/**
 * Dibuja un viaje por tramos (caminar / bus / auto) con pines A y B y paraderos.
 * tramos: [{ puntos, modo: 'caminar' | 'bus' | 'auto', color }]
 * paradas: [{ p, nombre, color }]
 */
export function dibujarTramos(tramos, paradas = [], { pines = true, enfocar = null } = {}) {
  capaRuta.clearLayers();
  for (const t of tramos) {
    if (t.modo === 'caminar') {
      L.polyline(t.puntos, { color: '#1c1917', weight: 5, dashArray: '1 10', lineCap: 'round', opacity: 0.9 }).addTo(capaRuta);
    } else {
      L.polyline(t.puntos, { color: '#1c1917', weight: 13, opacity: 0.35 }).addTo(capaRuta);
      L.polyline(t.puntos, { color: t.color, weight: 7, opacity: 1 }).addTo(capaRuta);
    }
  }
  for (const pa of paradas) {
    L.marker(pa.p, {
      icon: L.divIcon({ className: '', html: `<div class="pin-paradero" style="--c:${pa.color}">🚏</div>`, iconSize: [30, 30], iconAnchor: [15, 15] }),
      zIndexOffset: 1500,
    })
      .bindTooltip(escapar(pa.nombre), { direction: 'top', offset: [0, -14] })
      .addTo(capaRuta);
  }
  const todos = tramos.flatMap((t) => t.puntos);
  if (pines) {
    L.marker(todos[0], { icon: pinRuta('A', '#15803d'), interactive: false, zIndexOffset: 2000 }).addTo(capaRuta);
    L.marker(todos.at(-1), { icon: pinRuta('B', '#b91c1c'), interactive: false, zIndexOffset: 2000 }).addTo(capaRuta);
  }
  if (enfocar) return centrarVisible(enfocar, 17);
  mapa.fitBounds(L.latLngBounds(todos), { paddingTopLeft: [50, 50], paddingBottomRight: [50, margenInferior()] });
}

/** Encuadra una lista de puntos en la parte visible del mapa. */
export const encuadrar = (puntos) =>
  mapa.fitBounds(L.latLngBounds(puntos), { paddingTopLeft: [30, 30], paddingBottomRight: [30, margenInferior()] });

// ---------- Paraderos (módulo pasajero) ----------
const capaParaderos = L.layerGroup();
const ZOOM_PARADEROS = 14;

/** Muestra los paraderos de las líneas dadas (o los oculta con []). */
export function mostrarParaderos(lineas) {
  capaParaderos.clearLayers();
  for (const l of lineas) {
    for (const pa of l.paraderos) {
      L.circleMarker(pa.p, { radius: 6, color: l.color, weight: 3, fillColor: '#fff', fillOpacity: 1 })
        .bindTooltip(`🚏 ${escapar(pa.nombre)}<br><small>Línea ${l.codigo} · ${escapar(l.nombre)}</small>`, { direction: 'top' })
        .addTo(capaParaderos);
    }
  }
  actualizarParaderos();
}
const actualizarParaderos = () => {
  const ver = capaParaderos.getLayers().length && mapa.getZoom() >= ZOOM_PARADEROS;
  if (ver) capaParaderos.addTo(mapa);
  else capaParaderos.remove();
};
mapa.on('zoomend', actualizarParaderos);

// ---------- Toques en el mapa ----------
// Un solo "dueño" a la vez: el panel de reporte o la elección de origen/destino.
let alTocarMapa = null;
export const alTocar = (fn) => {
  alTocarMapa = fn;
  mapa.getContainer().classList.toggle('eligiendo', Boolean(fn));
};
mapa.on('click', (e) => alTocarMapa?.([e.latlng.lat, e.latlng.lng]));
