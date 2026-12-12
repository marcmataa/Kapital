-- Rollback de 20261201000001_trazabilidad_devoluciones.sql
--
-- ORDEN: los scripts down se ejecutan en orden inverso al de las migraciones.
-- Va después de 20261212000000_realtime_movimientos.down.sql y antes de
-- 20261201000000_ajuste_pasivos.down.sql.
-- Ejecútalo entero en una transacción: psql -1 -v ON_ERROR_STOP=1 -f <este fichero>.
-- Revertir el esquema NO cambia el historial de migraciones: después de los dos
-- down, repáralo (docs/despliegue.md §10.6) o un db push posterior no reaplicará nada.
-- No toca datos: la migración solo añadía funciones de lectura.

drop function if exists devoluciones_desplazadas_periodo(date, date);
drop function if exists conciliacion_gastos_netos(date, date);
drop function if exists entradas_salidas_filtro(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid);
