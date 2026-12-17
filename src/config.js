// Configuración general de RUTA WANKA.

export const CENTRO_HUANCAYO = [-12.068, -75.21]; // Plaza de la Constitución
export const LIMITES = [[-12.16, -75.32], [-11.97, -75.1]]; // Huancayo, El Tambo y Chilca
export const ZONA_HORARIA = 'America/Lima';

export const TIPOS = {
  trafico: { nombre: 'Tráfico', icono: '🚗', color: '#f59e0b', peso: 1, uno: 'reporte de tráfico', varios: 'reportes de tráfico' },
  accidente: { nombre: 'Accidente', icono: '💥', color: '#dc2626', peso: 2, uno: 'accidente', varios: 'accidentes' },
  bloqueo: { nombre: 'Bloqueo', icono: '🚧', color: '#374151', peso: 3, uno: 'bloqueo', varios: 'bloqueos' },
};

/** "1 accidente", "2 bloqueos", "3 reportes de tráfico" */
export const contar = (tipo, n) => `${n} ${n === 1 ? TIPOS[tipo].uno : TIPOS[tipo].varios}`;

// Franjas de hora punta (hora de Perú)
export const HORAS_PUNTA = [
  ['07:00', '08:30'],
  ['12:30', '14:00'],
  ['18:00', '20:00'],
];

export const VENTANA_SEMAFORO_MIN = 30; // el semáforo mira los últimos 30 min
export const HORAS_VISIBLES = 3; // reportes que se muestran en mapa y lista
export const ESPERA_ENTRE_REPORTES_MS = 60 * 1000; // 1 reporte por minuto por celular
export const REFRESCO_MS = 60 * 1000;

// ---------- Módulos: pasajero y conductor ----------
// Perfiles de conductor según la segmentación del proyecto:
// alta elasticidad de ruta (particular, taxi, reparto) e informativo (transporte público, rutas fijas).
export const PERFILES = {
  particular: { icono: '🚗', nombre: 'Auto particular', detalle: 'Rutas alternas para llegar antes' },
  taxi: { icono: '🚕', nombre: 'Taxi', detalle: 'Rutas alternas y tarifa justa para cotizar' },
  reparto: { icono: '🛵', nombre: 'Reparto', detalle: 'Evita colas entre entrega y entrega' },
  publico: { icono: '🚌', nombre: 'Combi o cúster', detalle: 'Ruta fija: estado de tu línea y reportes' },
};

// Tarifas REFERENCIALES (soles). Ajustarlas con la Municipalidad / gremios antes de publicar.
export const TARIFAS = {
  combi: 1.5, // pasaje urbano
  combiLargo: 2, // viajes de más de 6 km
  taxiBase: 2.5,
  taxiKm: 1.1,
  taxiMinimo: 5,
  recargoHoraPunta: 0.15,
  recargoNoche: 0.2, // 22:00 a 05:00
};

export const VEL_CAMINAR_KMH = 4.5;
export const MAX_CAMINAR_M = 1200; // caminata máxima hasta o desde un paradero

// Contacto opcional (se muestra en la pestaña Info). Configurable en .env
export const CONTACTO = {
  correo: import.meta.env.VITE_CONTACTO_CORREO || '',
  whatsapp: import.meta.env.VITE_CONTACTO_WHATSAPP || '',
};
