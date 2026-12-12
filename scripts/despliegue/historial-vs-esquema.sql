-- Comprobación previa al `db push` de 20261201000000 y 20261201000001 (docs/despliegue.md §10.1).
-- Solo lee: no crea ni cambia nada.
--
-- Compara las firmas de pg_proc con el historial de migraciones de la CLI
-- (supabase_migrations.schema_migrations). Cada migración debe estar en uno de dos estados:
--   pendiente: sin fila en el historial, con las firmas ANTIGUAS y sin las nuevas;
--   aplicada:  con fila en el historial, con las firmas NUEVAS y sin las antiguas.
-- Cualquier otra combinación es una DISCREPANCIA (p. ej., aplicada a mano en el SQL Editor
-- sin registrar: el `db push` fallaría con 42723 «function … already exists»; o una fila en
-- el historial sin las funciones: el `db push` diría «up to date» y no la aplicaría).
-- Con una discrepancia, el script termina con ERROR «PARAR: …» y el despliegue NO sigue.
--
-- Uso:
--   SQL Editor de Supabase (rol postgres): pegar el fichero entero y ejecutar.
--   psql:  psql "<cadena de conexión>" -X -v ON_ERROR_STOP=1 -f scripts/despliegue/historial-vs-esquema.sql
--          (exit 0 = sin discrepancias; exit 3 = PARAR)

do $$
declare
  v_hist   text[] := array(select version from supabase_migrations.schema_migrations
                           where version in ('20261201000000', '20261201000001'));
  v_nuevas_0  int := (to_regprocedure('public.calcular_ajuste(uuid,text,date,text)') is not null)::int
                   + (to_regprocedure('public.crear_ajuste(uuid,text,text,text,date,text)') is not null)::int;
  v_antiguas_0 int := (to_regprocedure('public.calcular_ajuste(uuid,text,date)') is not null)::int
                   + (to_regprocedure('public.crear_ajuste(uuid,text,text,text,date)') is not null)::int;
  v_nuevas_1  int := (to_regprocedure('public.entradas_salidas_filtro(text,public.tipo_movimiento,date,date,uuid,public.metodo_pago,uuid)') is not null)::int
                   + (to_regprocedure('public.conciliacion_gastos_netos(date,date)') is not null)::int
                   + (to_regprocedure('public.devoluciones_desplazadas_periodo(date,date)') is not null)::int;
  v_en_0 boolean := '20261201000000' = any(v_hist);
  v_en_1 boolean := '20261201000001' = any(v_hist);
  v_estado_0 text;
  v_estado_1 text;
begin
  v_estado_0 := case
    when not v_en_0 and v_nuevas_0 = 0 and v_antiguas_0 = 2 then 'pendiente'
    when v_en_0 and v_nuevas_0 = 2 and v_antiguas_0 = 0 then 'aplicada'
    else 'DISCREPANCIA' end;
  v_estado_1 := case
    when not v_en_1 and v_nuevas_1 = 0 then 'pendiente'
    when v_en_1 and v_nuevas_1 = 3 then 'aplicada'
    else 'DISCREPANCIA' end;
  if 'DISCREPANCIA' in (v_estado_0, v_estado_1) then
    raise exception 'PARAR: el historial de migraciones no coincide con el esquema. 20261201000000: % (historial=%, firmas nuevas=%/2, antiguas=%/2). 20261201000001: % (historial=%, firmas nuevas=%/3).',
      v_estado_0, v_en_0, v_nuevas_0, v_antiguas_0, v_estado_1, v_en_1, v_nuevas_1
      using hint = 'No lances db push ni apliques nada a mano. Escala (docs/despliegue.md §10.0).';
  end if;
end $$;

-- Sin discrepancias: estado de cada migración (pendiente / aplicada).
select v.version,
       exists (select 1 from supabase_migrations.schema_migrations s where s.version = v.version) as en_historial,
       v.firmas_nuevas_presentes,
       v.firmas_antiguas_presentes
from (values
  ('20261201000000',
   (to_regprocedure('public.calcular_ajuste(uuid,text,date,text)') is not null)::int
     + (to_regprocedure('public.crear_ajuste(uuid,text,text,text,date,text)') is not null)::int,
   (to_regprocedure('public.calcular_ajuste(uuid,text,date)') is not null)::int
     + (to_regprocedure('public.crear_ajuste(uuid,text,text,text,date)') is not null)::int),
  ('20261201000001',
   (to_regprocedure('public.entradas_salidas_filtro(text,public.tipo_movimiento,date,date,uuid,public.metodo_pago,uuid)') is not null)::int
     + (to_regprocedure('public.conciliacion_gastos_netos(date,date)') is not null)::int
     + (to_regprocedure('public.devoluciones_desplazadas_periodo(date,date)') is not null)::int,
   null::int)
) as v(version, firmas_nuevas_presentes, firmas_antiguas_presentes)
order by v.version;
