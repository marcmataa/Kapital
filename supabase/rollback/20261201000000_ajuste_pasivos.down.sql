-- Rollback de 20261201000000_ajuste_pasivos.sql
--
-- ORDEN: los scripts down se ejecutan en orden inverso al de las migraciones.
-- Este va el SEGUNDO (el último), después de 20261201000001_trazabilidad_devoluciones.down.sql.
-- Ejecútalo entero en una transacción: psql -1 -v ON_ERROR_STOP=1 -f <este fichero>.
-- Revertir el esquema NO cambia el historial de migraciones: después de los dos
-- down, repáralo (docs/despliegue.md §10.6) o un db push posterior no reaplicará nada.
-- Los ajustes ya creados son movimientos normales y se conservan. Vuelven
-- calcular_ajuste y crear_ajuste de 20261024000001_movimientos_ux.sql (sin
-- p_tipo_saldo): en un pasivo, el saldo vuelve a leerse con su signo.

drop function if exists crear_ajuste(uuid, text, text, text, date, text);
drop function if exists calcular_ajuste(uuid, text, date, text);

create function calcular_ajuste(p_cuenta uuid, p_saldo_real text, p_fecha date default null)
returns table (saldo_app numeric, saldo_real numeric, diferencia numeric, sentido sentido_ajuste)
language plpgsql stable security invoker set search_path = public as $$
declare
  v_fecha  date := coalesce(p_fecha, hoy_usuario());
  v_cuenta cuentas;
  v_texto  text := btrim(coalesce(p_saldo_real, ''));
  v_neg    boolean := false;
  v_real   numeric;
  v_app    numeric;
begin
  select * into v_cuenta from cuentas c where c.id = p_cuenta and c.user_id = auth.uid();
  if not found then
    raise exception 'cuenta_no_valida' using errcode = '22023';
  end if;
  if v_cuenta.fecha_cierre is not null then
    raise exception 'cuenta_cerrada' using errcode = '22023';
  end if;
  if v_cuenta.tipo = 'inversion' then
    raise exception 'cuenta_inversion' using errcode = '22023';
  end if;
  if v_fecha < v_cuenta.fecha_inicial or v_fecha > hoy_usuario() then
    raise exception 'fecha_no_valida' using errcode = '22023';
  end if;

  if left(v_texto, 1) = '-' then
    v_neg := true;
    v_texto := btrim(substr(v_texto, 2));
  end if;
  begin
    v_real := leer_saldo(v_texto);
  exception when invalid_parameter_value then
    raise exception 'saldo_no_valido' using errcode = '22023';
  end;
  if v_neg then v_real := -v_real; end if;
  if abs(v_real) > 9999999999.99 then
    raise exception 'saldo_no_valido' using errcode = '22023';
  end if;

  v_app := valor_cuenta(p_cuenta, v_fecha);
  return query select v_app, v_real, abs(v_real - v_app),
    (case when v_real > v_app then 'suma' when v_real < v_app then 'resta' end)::sentido_ajuste;
end $$;

create function crear_ajuste(p_cuenta uuid, p_saldo_real text, p_nota text, p_concepto text default null,
                             p_fecha date default null)
returns table (id uuid, diferencia numeric, sentido sentido_ajuste)
language plpgsql security invoker set search_path = public as $$
declare
  v_fecha date := coalesce(p_fecha, hoy_usuario());
  v_nota  text := nullif(btrim(coalesce(p_nota, '')), '');
  v_calc  record;
  v_id    uuid;
begin
  if auth.uid() is null then
    raise exception 'Necesitas iniciar sesión' using errcode = '42501';
  end if;
  if v_nota is null or length(v_nota) > 1000 then
    raise exception 'nota_obligatoria' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('kapital:ajuste:' || p_cuenta::text, 0));

  select * into v_calc from calcular_ajuste(p_cuenta, p_saldo_real, v_fecha);
  if v_calc.diferencia = 0 then
    return query select null::uuid, 0.00::numeric, null::sentido_ajuste;
    return;
  end if;

  insert into movimientos (fecha, concepto, tipo, importe, sentido, cuenta_id, notas, origen)
  values (v_fecha, coalesce(left(nullif(btrim(coalesce(p_concepto, '')), ''), 200), 'Ajuste de saldo'),
          'ajuste', v_calc.diferencia, v_calc.sentido, p_cuenta, v_nota, 'app')
  returning movimientos.id into v_id;

  return query select v_id, v_calc.diferencia, v_calc.sentido;
end $$;

revoke execute on function
  calcular_ajuste(uuid, text, date),
  crear_ajuste(uuid, text, text, text, date)
from public, anon, authenticated;

grant execute on function
  calcular_ajuste(uuid, text, date),
  crear_ajuste(uuid, text, text, text, date)
to authenticated;
