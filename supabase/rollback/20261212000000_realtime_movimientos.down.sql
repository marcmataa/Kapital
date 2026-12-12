-- Rollback de 20261212000000_realtime_movimientos.sql
--
-- ORDEN: los scripts down se ejecutan en orden inverso al de las migraciones.
-- Este va el PRIMERO; después, 20261201000001_trazabilidad_devoluciones.down.sql.
-- Ejecútalo entero en una transacción: psql -1 -v ON_ERROR_STOP=1 -f <este fichero>.
-- Revertir el esquema NO cambia el historial de migraciones: después del down,
-- repáralo (docs/despliegue.md §10.6) o un db push posterior no reaplicará nada.
-- No toca datos: solo saca la tabla de la publicación de Realtime. La web sigue
-- funcionando (se refresca al volver a la app), pero deja de enterarse al momento.

do $$
begin
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'movimientos'
  ) then
    alter publication supabase_realtime drop table public.movimientos;
  end if;
end
$$;
