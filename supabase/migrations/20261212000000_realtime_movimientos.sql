-- =====================================================================
--  Kapital · Movimientos en tiempo real (Supabase Realtime)
--
--  Rollback: supabase/rollback/20261212000000_realtime_movimientos.down.sql
--  Tests:    tests/db/realtime-movimientos.test.ts
--
--  Añade la tabla `movimientos` a la publicación `supabase_realtime` para que
--  la web reciba un aviso cuando entra un movimiento desde fuera (atajo del
--  iPhone vía registrar_movimiento, u otro dispositivo) y refresque sus datos
--  sin recargar la página (apps/web/src/shared/hooks/useSincronizacion.ts).
--
--  Seguridad:
--   - Realtime (postgres_changes) aplica la RLS de la tabla con el JWT de quien
--     se suscribe: solo `authenticated` y solo sus filas (user_id = auth.uid()).
--     `anon` no tiene select sobre movimientos, así que no recibe nada.
--   - La web solo escucha INSERT y UPDATE. Los DELETE no pasan por RLS en
--     Realtime; por eso no se escuchan (los cubre el refresco al volver a la app).
--   - No crea tablas ni funciones: no cambia permisos ni cálculos.
--
--  Idempotente: si la tabla ya está en la publicación (p. ej. se activó desde
--  el panel de Supabase), no hace nada.
-- =====================================================================

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'movimientos'
  ) then
    alter publication supabase_realtime add table public.movimientos;
  end if;
end
$$;
