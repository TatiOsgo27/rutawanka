-- RUTA WANKA: tabla de reportes anónimos.
-- Ejecutar en Supabase > SQL Editor > New query > Run.
-- No guarda DNI, placa, nombre, correo ni IP: solo tipo, lugar y hora.

create table if not exists public.reportes (
  id          bigint generated always as identity primary key,
  tipo        text not null check (tipo in ('trafico', 'accidente', 'bloqueo')),
  lat         double precision not null check (lat between -12.20 and -11.95),  -- solo Huancayo metropolitano
  lng         double precision not null check (lng between -75.35 and -75.10),
  avenida     text check (avenida in ('Calle Real', 'Av. Ferrocarril', 'Av. Huancavelica')),
  created_at  timestamptz not null default now()
);

create index if not exists reportes_created_at_idx on public.reportes (created_at desc);

-- Seguridad a nivel de fila (RLS)
alter table public.reportes enable row level security;

drop policy if exists "cualquiera puede reportar" on public.reportes;
create policy "cualquiera puede reportar"
  on public.reportes for insert
  to anon, authenticated
  with check (created_at > now() - interval '1 minute');

drop policy if exists "ver reportes del dia" on public.reportes;
create policy "ver reportes del dia"
  on public.reportes for select
  to anon, authenticated
  using (created_at > now() - interval '24 hours');

-- Permisos mínimos: el público solo puede insertar estas 4 columnas y leer.
-- No puede editar ni borrar reportes, ni falsear la fecha (created_at).
revoke all on public.reportes from anon, authenticated;
grant insert (tipo, lat, lng, avenida) on public.reportes to anon, authenticated;
grant select on public.reportes to anon, authenticated;

-- (Opcional) Limpieza automática: borrar reportes de más de 7 días cada noche.
-- Requiere activar la extensión pg_cron en Database > Extensions.
-- select cron.schedule('limpiar-reportes', '0 4 * * *',
--   $$delete from public.reportes where created_at < now() - interval '7 days'$$);
