-- Rollback de 20261201000001_trazabilidad_devoluciones.sql
--
-- ORDEN: los scripts down se ejecutan en orden inverso; este va el primero.
-- No toca datos: la migración solo añadía funciones de lectura.

drop function if exists devoluciones_desplazadas_periodo(date, date);
drop function if exists conciliacion_gastos_netos(date, date);
drop function if exists entradas_salidas_filtro(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid);
