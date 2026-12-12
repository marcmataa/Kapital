-- =====================================================================
--  Kapital · Trazabilidad de los gastos netos en Movimientos (S4-01, S4-02)
--
--  Reglas:   docs/reglas-financieras.md, secciones 3 («Devoluciones: fecha
--            real e imputación»), 5 («Devoluciones desplazadas»), 8 («Lista de
--            movimientos») y 11.
--  Rollback: supabase/rollback/20261201000001_trazabilidad_devoluciones.down.sql
--  Tests:    tests/db/trazabilidad-devoluciones.test.ts (+ seguridad)
--
--  No cambia ningún cálculo existente: solo añade tres funciones de lectura.
--   1. entradas_salidas_filtro: totales de la lista como MOVIMIENTOS DE DINERO
--      por fecha real (sección 8): Entradas = ingresos + devoluciones,
--      Salidas = gastos, Neto = Entradas − Salidas. Mismos filtros que la
--      lista (movimientos_filtrados). Traspasos y ajustes no entran.
--   2. conciliacion_gastos_netos: gastos netos de un periodo por los dos
--      criterios, con sus piezas:
--        por fecha de compra = gastos − devoluciones imputadas al periodo
--                            (= resumen_periodo, lo que enseñan Inicio y
--                            Estadísticas);
--        por fecha de abono  = gastos − devoluciones con fecha real en el
--                            periodo (= resumen_filtro con solo las fechas,
--                            lo que suma la lista de Movimientos).
--      diferencia = compra − abono.
--   3. devoluciones_desplazadas_periodo: las devoluciones vinculadas que
--      explican esa diferencia, cada una con su compra:
--        'abonada_en_periodo': abono en el periodo y compra fuera
--                              (resta por abono, no por compra: +importe);
--        'comprada_en_periodo': compra en el periodo y abono fuera
--                              (resta por compra, no por abono: −importe).
--      Σ abonadas − Σ compradas = diferencia, al céntimo.
--
--  Todas son security invoker (RLS + auth.uid()). Supabase concede EXECUTE a
--  PUBLIC y anon sobre toda función nueva: se revoca y se concede solo a
--  authenticated.
-- =====================================================================


-- ---------------------------------------------------------------- 1. Entradas, salidas y neto del filtro
-- Sección 8: «Movimientos de dinero por su fecha real». Una devolución es una
-- entrada real de dinero pero no un ingreso: va dentro de Entradas con su
-- detalle aparte (`devoluciones`). Sin movimientos de esos tipos: n = 0 y el
-- resto NULL.
create function entradas_salidas_filtro(
  p_q text default null, p_tipo tipo_movimiento default null, p_desde date default null, p_hasta date default null,
  p_categoria uuid default null, p_metodo metodo_pago default null, p_cuenta uuid default null)
returns table (n integer, entradas numeric, ingresos numeric, devoluciones numeric, salidas numeric, neto numeric)
language sql stable security invoker set search_path = public as $$
  with t as (
    select count(*)::int as n,
           coalesce(sum(f.importe) filter (where f.tipo = 'ingreso'), 0.00)    as ingresos,
           coalesce(sum(f.importe) filter (where f.tipo = 'devolucion'), 0.00) as devoluciones,
           coalesce(sum(f.importe) filter (where f.tipo = 'gasto'), 0.00)      as salidas
    from movimientos_filtrados(p_q, p_tipo, p_desde, p_hasta, p_categoria, p_metodo, p_cuenta) f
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


-- ---------------------------------------------------------------- 2. Gastos netos por los dos criterios
-- Una fila; ninguna si falta una de las dos fechas. Los gastos son los mismos
-- en los dos criterios (un gasto se imputa a su propia fecha); solo cambian
-- las devoluciones.
create function conciliacion_gastos_netos(p_desde date, p_hasta date)
returns table (gastos numeric, devoluciones_compra numeric, gastos_netos_compra numeric,
               devoluciones_abono numeric, gastos_netos_abono numeric, diferencia numeric)
language sql stable security invoker set search_path = public as $$
  with t as (
    select
      coalesce(sum(m.importe) filter (where m.tipo = 'gasto' and m.fecha between p_desde and p_hasta), 0.00)
        as gastos,
      coalesce(sum(m.importe) filter (where m.tipo = 'devolucion' and m.fecha_imputada between p_desde and p_hasta), 0.00)
        as devoluciones_compra,
      coalesce(sum(m.importe) filter (where m.tipo = 'devolucion' and m.fecha between p_desde and p_hasta), 0.00)
        as devoluciones_abono
    from v_movimientos_imputados m
    where m.user_id = auth.uid() and m.tipo in ('gasto', 'devolucion')
      and (m.fecha between p_desde and p_hasta or m.fecha_imputada between p_desde and p_hasta)
  )
  select t.gastos,
         t.devoluciones_compra,
         t.gastos - t.devoluciones_compra,
         t.devoluciones_abono,
         t.gastos - t.devoluciones_abono,
         t.devoluciones_abono - t.devoluciones_compra
  from t
  where p_desde is not null and p_hasta is not null
$$;


-- ---------------------------------------------------------------- 3. Devoluciones desplazadas de un periodo
-- Solo devoluciones vinculadas cuya compra y cuyo abono caen a distinto lado
-- del periodo (sección 5). Las antiguas sin vincular restan en su fecha por
-- los dos criterios y nunca están aquí. El gasto se busca con el mismo
-- user_id (además de RLS).
create function devoluciones_desplazadas_periodo(p_desde date, p_hasta date)
returns table (id uuid, fecha date, importe numeric, concepto text, cuenta_id uuid,
               gasto_id uuid, gasto_fecha date, gasto_concepto text, gasto_importe numeric,
               efecto text)
language sql stable security invoker set search_path = public as $$
  select d.id, d.fecha, d.importe, d.concepto, d.cuenta_id,
         g.id, g.fecha, g.concepto, g.importe,
         case when d.fecha between p_desde and p_hasta then 'abonada_en_periodo' else 'comprada_en_periodo' end
  from movimientos d
  join movimientos g on g.id = d.devolucion_de and g.user_id = d.user_id
  where d.user_id = auth.uid() and d.tipo = 'devolucion'
    and p_desde is not null and p_hasta is not null
    and (d.fecha between p_desde and p_hasta) <> (g.fecha between p_desde and p_hasta)
  order by d.fecha, g.fecha, d.id
$$;


-- ---------------------------------------------------------------- Permisos de funciones
revoke execute on function entradas_salidas_filtro(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid)
  from public, anon, authenticated;
grant execute on function entradas_salidas_filtro(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid)
  to authenticated;
revoke execute on function conciliacion_gastos_netos(date, date) from public, anon, authenticated;
grant execute on function conciliacion_gastos_netos(date, date) to authenticated;
revoke execute on function devoluciones_desplazadas_periodo(date, date) from public, anon, authenticated;
grant execute on function devoluciones_desplazadas_periodo(date, date) to authenticated;
