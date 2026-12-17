// Reportes de ejemplo para el modo demo (se recalculan con la hora actual).
import { AVENIDAS } from './avenidas.js';
import { proyectar, puntoEnS } from './geo.js';

// [avenida, tipo, punto de referencia, metros a lo largo del eje, minutos atrás]
const EJEMPLOS = [
  ['Av. Ferrocarril', 'accidente', [-12.06748, -75.20488], 0, 6], // Real Plaza
  ['Av. Ferrocarril', 'bloqueo', [-12.07304, -75.20502], 0, 12], // Mercado Mayorista
  ['Av. Ferrocarril', 'trafico', [-12.06113, -75.20889], 0, 19], // Terminal Los Andes
  ['Calle Real', 'trafico', [-12.06805, -75.21007], -250, 4], // cerca de la Plaza
  ['Calle Real', 'trafico', [-12.06805, -75.21007], -900, 26],
  ['Av. Huancavelica', 'trafico', [-12.07029, -75.21417], 0, 48], // Hospital El Carmen
  [null, 'accidente', [-12.0728, -75.2205], 0, 37], // Jr. Cuzco
  ['Av. Huancavelica', 'bloqueo', [-12.0868, -75.2084], 0, 95], // Chilca
];

export function reportesEjemplo(ahora = Date.now()) {
  return EJEMPLOS.map(([avenida, tipo, ref, desplazamiento, minutos], i) => {
    let [lat, lng] = ref;
    if (avenida) {
      const eje = AVENIDAS.find((a) => a.nombre === avenida).eje;
      [lat, lng] = puntoEnS(eje, proyectar(ref, eje).s + desplazamiento);
    }
    return {
      id: `ejemplo-${i + 1}`,
      tipo,
      lat: +lat.toFixed(6),
      lng: +lng.toFixed(6),
      avenida,
      created_at: new Date(ahora - minutos * 60000).toISOString(),
      ejemplo: true,
    };
  });
}
