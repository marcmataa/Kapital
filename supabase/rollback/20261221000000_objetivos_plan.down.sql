-- Rollback de 20261221000000_objetivos_plan.sql
--
-- ORDEN: los scripts down se ejecutan en orden inverso al de las migraciones.
-- Este va el PRIMERO; después, 20261212000001_filtro_varios_tipos.down.sql.
-- Ejecútalo entero en una transacción: psql -1 -v ON_ERROR_STOP=1 -f <este fichero>.
-- Revertir el esquema NO cambia el historial de migraciones: después del down,
-- repáralo (docs/despliegue.md §10.6) o un db push posterior no reaplicará nada.
-- Pierde solo la marca «aceptado desde el plan» (los objetivos se conservan). La web de esta
-- versión lee mes_plan: hay que desplegar antes la web anterior.

alter table objetivos drop constraint if exists objetivos_mes_plan_dia_1;
alter table objetivos drop column if exists mes_plan;
