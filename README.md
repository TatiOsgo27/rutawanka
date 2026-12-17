# RUTA WANKA

PWA de movilidad para Huancayo con **dos módulos** que se eligen al abrir la app, sin DNI, placa ni cuenta:

### 🧍 Pasajero
- **¿A dónde vas?** (estilo app de viajes): origen por GPS, lista de lugares o tocando el mapa, y **destinos frecuentes** (UNCP, Real Plaza, Terminal, Mercado Modelo…).
- Compara **combi**, **taxi** y **a pie** con tiempo total, hora de llegada y precio:
  - **Combi:** camina al paradero → línea y dirección → paraderos → baja y camina. Incluye la **demora por tráfico** según los reportes de los últimos 30 min y la hora punta.
  - **Taxi · tarifa justa:** rango de precio **referencial** para negociar antes de subir (recargo en hora punta y de noche) y la ruta más rápida.
- Consejo de **hora punta** ("si sales después, el viaje sería X min más corto").
- **Compartir mi viaje** por WhatsApp o el menú de compartir del celular.
- Pestaña **Líneas**: líneas de combi por los 3 corredores con paraderos, frecuencia, pasaje, horario y estado actual (🟢🟡🔴).

### 🚗 Conductor (perfil: particular, taxi, reparto o combi/cúster)
- **Tránsito:** semáforo por corredor, línea del día con las horas punta y "ahora te conviene" (qué corredor evitar).
- **🎧 Modo manejo:** sigue tu GPS y **avisa por voz** accidentes, bloqueos y tráfico a menos de 400 m y el estado del corredor al que entras. No hace falta tocar el celular (D.S. 016-2009-MTC). Mantiene la pantalla encendida. En modo demo trae **Simular recorrido** por Av. Ferrocarril para presentaciones.
- **Rutas:** ruta sugerida o **alterna** con tiempo estimado; el perfil **taxi** ve además la **tarifa justa** del viaje.
- **Combi o cúster:** en vez de rutas alternas (su ruta autorizada es fija) tiene **Mi línea**: estado y demora de su línea para avisar a sus pasajeros.
- **Reportes** y botón **⚠ Reportar** en 3 toques (ambos módulos pueden reportar).

### General
- Mapa Leaflet + OpenStreetMap con las 3 avenidas, reportes, paraderos (pasajero) y leyenda.
- Botón de módulo en la barra superior para cambiar entre pasajero y conductor; la elección se guarda **solo en el celular**. También `/?modo=pasajero` o `/?modo=conductor` (y accesos directos al mantener presionado el ícono instalado).
- Supabase para los reportes; **sin conexión** muestra lo último cargado y envía la cola al volver la señal.
- Peso total de la app compilada: **~300 KB** (el límite es 1.5 MB y se verifica en cada `npm run build`).

> Las **líneas y paraderos** son recorridos **referenciales** sobre los 3 corredores (paradero cada ~450 m), y los **pasajes y tarifas de taxi** son valores de referencia en `src/config.js` (`TARIFAS`). Antes de publicar, valídalos con la Municipalidad Provincial de Huancayo y los gremios de transporte.

---

## 1. Requisitos

- [Node.js](https://nodejs.org/) 20 o superior (incluye `npm`).
- Una cuenta gratuita en [Supabase](https://supabase.com/) (opcional: sin ella funciona en modo demo).

## 2. Instalar dependencias

```bash
cd app
npm install
```

## 3. Configurar Supabase

1. En Supabase crea un proyecto nuevo (**New project**).
2. Abre **SQL Editor → New query**, pega el contenido de [`supabase/schema.sql`](supabase/schema.sql) y pulsa **Run**.
   Esto crea la tabla `reportes` con seguridad RLS: el público solo puede **crear** reportes y **leer** los del día; no puede editarlos ni borrarlos.
3. Ve a **Project Settings → API** y copia:
   - **Project URL**
   - La clave pública **anon** / **publishable** (⚠ nunca la `service_role`).
4. Copia el archivo de ejemplo y completa los datos:

   ```bash
   cp .env.example .env        # en Windows PowerShell: Copy-Item .env.example .env
   ```

   ```ini
   VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
   VITE_SUPABASE_ANON_KEY=tu-clave-anon-publica
   ```

   Opcional: agrega `VITE_CONTACTO_CORREO` y/o `VITE_CONTACTO_WHATSAPP` (ej. `51987654321`) para mostrar un contacto en la pestaña **Info**.

> Sin `.env` la app arranca en **modo demo**: muestra reportes de ejemplo sobre las 3 avenidas (para ver los semáforos en verde, amarillo y rojo) y los reportes que envíes se guardan solo en el navegador. Arriba aparece "Modo demo".

## 4. Ejecutar en la computadora

```bash
npm run dev
```

Abre <http://localhost:5173>. En Chrome puedes simular un celular con **F12 → ícono de dispositivo móvil**.

## 5. Compilar y probar la versión final

```bash
npm run build     # compila en dist/ y verifica que pese menos de 1.5 MB
npm run preview   # sirve dist/ en http://localhost:4173
```

El service worker (modo sin conexión e instalación) solo funciona con la versión compilada (`build` + `preview`), no con `npm run dev`.

## 6. Publicar e instalar en el celular

El GPS y la instalación **solo funcionan con HTTPS** (o en `localhost`). Si abres la app en el celular por `http://192.168.x.x`, el mapa carga pero no podrás instalarla ni usar el GPS. Lo más simple es publicarla gratis:

**Netlify / Vercel / Cloudflare Pages**
1. Sube la carpeta `app` a un repositorio de GitHub.
2. Importa el repositorio en el servicio que elijas, con:
   - Comando de build: `npm run build`
   - Carpeta de publicación: `dist`
   - (Si el repositorio contiene más carpetas, indica `app` como **Root/Base directory**.)
3. Agrega las variables de entorno `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en la configuración del sitio y vuelve a publicar.

**Instalar en el celular** (abre la URL `https://…` publicada):
- **Android (Chrome):** toca el botón **Instalar** de la barra superior (o menú ⋮ → *Instalar aplicación*).
- **iPhone (Safari):** toca **Compartir ⬆ → Agregar a inicio**.

## 7. Cómo se usa

**Reportar (3 toques):**
1. **⚠ Reportar**: aparece un pin en tu ubicación (GPS).
2. **🚗 Tráfico / 💥 Accidente / 🚧 Bloqueo**.
3. **Enviar**. Si el pin no está exacto, toca el mapa o arrástralo antes de enviar.

Para evitar spam, cada celular puede enviar un reporte por minuto.

**En celular**, el panel es una hoja inferior: tócala o arrástrala para abrirla a media pantalla o completa. El botón ☰ de arriba la oculta para ver todo el mapa.

**Semáforo (pestaña Estado):** cada tipo suma puntos (tráfico 1, accidente 2, bloqueo 3) con los reportes de los últimos 30 min. 🟢 sin reportes · 🟡 1 a 3 puntos · 🔴 4 o más puntos, o cualquier bloqueo. Hora punta: 07:00–08:30, 12:30–14:00 y 18:00–20:00 (hora de Perú).

**Rutas:** para cada corredor se calcula el acceso desde el origen, el tramo por la avenida y la salida al destino, más una opción "por calles internas". La velocidad baja si hay reportes en el tramo, un bloqueo agrega un desvío, y en hora punta los tiempos suben un 30%. Si la ruta más corta tiene incidentes, se sugiere una **ruta alterna**. Es una **estimación aproximada**; cada opción tiene un enlace para abrirla en Google Maps.

---

## Estructura

```
app/
├── index.html              Interfaz (barra, mapa, botón y hoja de reporte)
├── vite.config.js          Vite + PWA (manifest, service worker, caché de teselas)
├── src/
│   ├── main.js             Arranque: carga de datos, indicador, instalación, service worker
│   ├── config.js           Tipos, horas punta, perfiles, tarifas, límites del mapa, contacto
│   ├── mapa.js             Mapa, avenidas, marcadores, leyenda, GPS, dibujo de rutas
│   ├── modo.js             Bienvenida y módulos (pasajero / conductor y perfil)
│   ├── pasajero.js         Pasajero: ¿a dónde vas?, combi / taxi / a pie, compartir
│   ├── lineas.js           Pestaña Líneas / Mi línea
│   ├── transporte.js       Líneas, paraderos, viajes en combi y tarifa justa de taxi
│   ├── conductor.js        Conductor: tarjetas de inicio y modo manejo (voz)
│   ├── panel.js            Panel/hoja inferior, pestañas Tránsito y Reportes
│   ├── rutas.js            Pestaña Rutas (conductor)
│   ├── reporte.js          Panel de reporte en 3 toques y confirmación
│   ├── analisis.js         Semáforo, hora punta y estimación de rutas
│   ├── datos.js            Supabase, modo demo, caché y cola sin conexión
│   ├── ejemplos.js         Reportes de ejemplo del modo demo
│   ├── geo.js              Distancias y proyecciones en metros
│   ├── estado.js           Estado compartido y utilidades
│   ├── lugares.js          Lugares conocidos de Huancayo (origen/destino)
│   ├── avenidas.js         Trazo y eje de las 3 avenidas (generado desde OpenStreetMap)
│   └── style.css
├── public/                 Íconos y favicon
├── supabase/schema.sql     Tabla, RLS y permisos
└── scripts/
    ├── avenidas-osm.mjs    Regenera src/avenidas.js desde OpenStreetMap
    ├── generate-icons.mjs  Regenera los íconos PNG
    └── check-size.mjs      Falla el build si dist/ supera 1.5 MB
```

## Comandos útiles

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo (también accesible en tu red local) |
| `npm run build` | Compila en `dist/` y verifica el peso |
| `npm run preview` | Sirve la versión compilada |
| `npm run size` | Solo muestra el peso de `dist/` |
| `npm run icons` | Regenera los íconos |
| `node scripts/avenidas-osm.mjs` | Actualiza el trazo de las avenidas desde OpenStreetMap |

## Privacidad

La tabla guarda solo **tipo, latitud, longitud, avenida y hora**. No hay registro, ni DNI, ni placa, ni nombre. Los permisos de `schema.sql` impiden que alguien falsee la hora o modifique reportes ajenos. El GPS se usa solo en el celular; el cálculo de rutas también se hace en el celular. Solo si escribes una dirección que no está en la lista se consulta Nominatim (OpenStreetMap).

## Notas para producción

- **Teselas del mapa:** se usan los servidores públicos de OpenStreetMap, que tienen una [política de uso](https://operations.osmfoundation.org/policies/tiles/) pensada para tráfico bajo. Si la app crece, cambia la URL en `src/main.js` por un proveedor con plan propio (MapTiler, Stadia, Carto, etc.).
- **Spam:** el límite de 1 reporte por minuto está en el celular. Para un control más fuerte, agrega en Supabase un límite por IP (Edge Function) o un captcha invisible como Cloudflare Turnstile.
- **Limpieza:** al final de `schema.sql` hay una tarea opcional (`pg_cron`) que borra los reportes de más de 7 días.

Mapa y datos de avenidas © colaboradores de [OpenStreetMap](https://www.openstreetmap.org/copyright).
