-- Plan del mes siguiente (Análisis v3): al aceptar un objetivo propuesto por la IA se crea o se
-- actualiza el objetivo activo del mismo tipo (y categoría), sin duplicarlo, y se marca el mes
-- para el que se aceptó. Inicio enseña el progreso de los aceptados del mes en curso.
-- No borra ni cambia datos: añade una columna opcional (null en todos los objetivos existentes).
-- RLS y permisos: los de la tabla objetivos (to authenticated, user_id = auth.uid()).

alter table objetivos
  add column mes_plan date,
  add constraint objetivos_mes_plan_dia_1 check (mes_plan is null or extract(day from mes_plan) = 1);

comment on column objetivos.mes_plan is
  'Mes (día 1) para el que se aceptó el objetivo desde el plan de un análisis; null si se creó a mano.';
