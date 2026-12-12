-- =====================================================================
--  Kapital · Filtro de la lista por VARIOS tipos de movimiento a la vez
--
--  Reglas:   docs/reglas-financieras.md (secciones 3 y 8; no cambia ningún cálculo).
--  Rollback: supabase/rollback/20261212000001_filtro_varios_tipos.down.sql
--  Tests:    tests/db/filtro-varios-tipos.test.ts (+ seguridad)
--
--  El panel de filtros de la web deja marcar varios tipos («Gastos» + «Devoluciones»).
--  Las funciones de la lista reciben un parámetro nuevo AL FINAL:
--
--    p_tipos tipo_movimiento[] default null   -- NULL o vacío = sin filtro de tipo
--
--  p_tipo (un solo tipo) se queda igual, con el mismo significado: las llamadas de
--  antes (con 7 argumentos, por posición o por nombre) siguen funcionando. Si llegan
--  los dos, se aplican los dos (intersección).
--
--  Funciones que cambian de firma (se borran y se vuelven a crear, mismo cuerpo):
--    1. movimientos_filtrados
--    2. subtotales_por_dia
--    3. resumen_filtro
--    4. entradas_salidas_filtro
--  totales_por_tipo no cambia: sigue sin filtro de tipo (son los totales de cada tipo)
--  y su llamada a movimientos_filtrados, con 7 argumentos, resuelve a la nueva.
--
--  Todas son security invoker (RLS + auth.uid()). Supabase concede EXECUTE a PUBLIC
--  y anon sobre toda función nueva: se revoca y se concede solo a authenticated.
-- =====================================================================

drop function entradas_salidas_filtro(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid);
drop function resumen_filtro(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid);
drop function subtotales_por_dia(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid);
drop function movimientos_filtrados(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid);


-- ---------------------------------------------------------------- 1. Filtros de la lista
create function movimientos_filtrados(
  p_q text default null, p_tipo tipo_movimiento default null, p_desde date default null, p_hasta date default null,
  p_categoria uuid default null, p_metodo metodo_pago default null, p_cuenta uuid default null,
  p_tipos tipo_movimiento[] default null)
returns setof movimientos
language sql stable security invoker set search_path = public as $$
  with b as (
    select '%' || replace(replace(replace(nullif(btrim(coalesce(p_q, '')), ''), '\', '\\'), '%', '\%'), '_', '\_') || '%' as patron
  )
  select m.*
  from movimientos m, b
  where m.user_id = auth.uid()
    and (b.patron is null or m.concepto ilike b.patron or m.comercio ilike b.patron)
    and (p_tipo is null or m.tipo = p_tipo)
    and (p_tipos is null or cardinality(p_tipos) = 0 or m.tipo = any(p_tipos))
    and (p_desde is null or m.fecha >= p_desde)
    and (p_hasta is null or m.fecha <= p_hasta)
    and (p_categoria is null or m.categoria_id = p_categoria)
    and (p_metodo is null or m.metodo = p_metodo)
    and (p_cuenta is null or m.cuenta_id = p_cuenta or m.cuenta_destino_id = p_cuenta)
$$;


-- ---------------------------------------------------------------- 2. Subtotal de cada día
-- Igual que en 20261024000001_movimientos_ux.sql, con p_tipos.
create function subtotales_por_dia(
  p_q text default null, p_tipo tipo_movimiento default null, p_desde date default null, p_hasta date default null,
  p_categoria uuid default null, p_metodo metodo_pago default null, p_cuenta uuid default null,
  p_tipos tipo_movimiento[] default null)
returns table (fecha date, n integer, balance numeric)
language sql stable security invoker set search_path = public as $$
  select f.fecha, count(*)::int,
         case when count(*) filter (where f.tipo in ('gasto', 'ingreso', 'devolucion')) > 0 then
           coalesce(sum(f.importe) filter (where f.tipo in ('ingreso', 'devolucion')), 0.00)
             - coalesce(sum(f.importe) filter (where f.tipo = 'gasto'), 0.00)
         end
  from movimientos_filtrados(p_q, p_tipo, p_desde, p_hasta, p_categoria, p_metodo, p_cuenta, p_tipos) f
  group by f.fecha
  order by f.fecha desc
$$;


-- ---------------------------------------------------------------- 3. Resumen del filtro activo
-- Igual que en 20261024000001_movimientos_ux.sql, con p_tipos.
create function resumen_filtro(
  p_q text default null, p_tipo tipo_movimiento default null, p_desde date default null, p_hasta date default null,
  p_categoria uuid default null, p_metodo metodo_pago default null, p_cuenta uuid default null,
  p_tipos tipo_movimiento[] default null)
returns table (n integer, ingresos numeric, gastos numeric, devoluciones numeric, gastos_netos numeric,
               balance numeric, ajustes numeric, dias integer, gasto_medio_diario numeric,
               categoria_id uuid, categoria_gasto numeric)
language sql stable security invoker set search_path = public as $$
  with
    f as (select * from movimientos_filtrados(p_q, p_tipo, p_desde, p_hasta, p_categoria, p_metodo, p_cuenta, p_tipos)),
    t as (
      select count(*)::int as n,
             coalesce(sum(f.importe) filter (where f.tipo = 'ingreso'), 0.00) as ingresos,
             coalesce(sum(f.importe) filter (where f.tipo = 'gasto'), 0.00) as gastos,
             coalesce(sum(f.importe) filter (where f.tipo = 'devolucion'), 0.00) as devoluciones,
             coalesce(sum(case f.sentido when 'resta' then -f.importe else f.importe end)
                      filter (where f.tipo = 'ajuste'), 0.00) as ajustes,
             coalesce(p_desde, min(f.fecha)) as desde,
             coalesce(p_hasta, greatest(max(f.fecha), hoy_usuario())) as hasta
      from f
    ),
    cat as (
      select f.categoria_id, sum(case when f.tipo = 'gasto' then f.importe else -f.importe end) as gasto
      from f
      where f.tipo in ('gasto', 'devolucion')
      group by f.categoria_id
      having sum(case when f.tipo = 'gasto' then f.importe else -f.importe end) > 0
      order by 2 desc, f.categoria_id
      limit 1
    )
  select t.n,
         case when t.n > 0 then t.ingresos end,
         case when t.n > 0 then t.gastos end,
         case when t.n > 0 then t.devoluciones end,
         case when t.n > 0 then t.gastos - t.devoluciones end,
         case when t.n > 0 then t.ingresos - (t.gastos - t.devoluciones) end,
         case when t.n > 0 then t.ajustes end,
         case when t.n > 0 and t.hasta >= t.desde then (t.hasta - t.desde + 1) end,
         case when t.n > 0 and t.hasta >= t.desde then (t.gastos - t.devoluciones) / (t.hasta - t.desde + 1) end,
         cat.categoria_id,
         cat.gasto
  from t
  left join cat on true
$$;


-- ---------------------------------------------------------------- 4. Entradas, salidas y neto del filtro
-- Igual que en 20261201000001_trazabilidad_devoluciones.sql, con p_tipos.
create function entradas_salidas_filtro(
  p_q text default null, p_tipo tipo_movimiento default null, p_desde date default null, p_hasta date default null,
  p_categoria uuid default null, p_metodo metodo_pago default null, p_cuenta uuid default null,
  p_tipos tipo_movimiento[] default null)
returns table (n integer, entradas numeric, ingresos numeric, devoluciones numeric, salidas numeric, neto numeric)
language sql stable security invoker set search_path = public as $$
  with t as (
    select count(*)::int as n,
           coalesce(sum(f.importe) filter (where f.tipo = 'ingreso'), 0.00)    as ingresos,
           coalesce(sum(f.importe) filter (where f.tipo = 'devolucion'), 0.00) as devoluciones,
           coalesce(sum(f.importe) filter (where f.tipo = 'gasto'), 0.00)      as salidas
    from movimientos_filtrados(p_q, p_tipo, p_desde, p_hasta, p_categoria, p_metodo, p_cuenta, p_tipos) f
    where f.tipo in ('ingreso', 'devolucion', 'gasto')
  )
  select t.n,
         case when t.n > 0 then t.ingresos + t.devoluciones end,
         case when t.n > 0 then t.ingresos end,
         case when t.n > 0 then t.devoluciones end,
         case when t.n > 0 then t.salidas end,
         case when t.n > 0 then t.ingresos + t.devoluciones - t.salidas end
  from t
$$;


-- ---------------------------------------------------------------- Permisos de funciones
revoke execute on function
  movimientos_filtrados(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid, tipo_movimiento[]),
  subtotales_por_dia(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid, tipo_movimiento[]),
  resumen_filtro(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid, tipo_movimiento[]),
  entradas_salidas_filtro(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid, tipo_movimiento[])
from public, anon, authenticated;

grant execute on function
  movimientos_filtrados(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid, tipo_movimiento[]),
  subtotales_por_dia(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid, tipo_movimiento[]),
  resumen_filtro(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid, tipo_movimiento[]),
  entradas_salidas_filtro(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid, tipo_movimiento[])
to authenticated;
