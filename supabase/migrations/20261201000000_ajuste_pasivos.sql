-- Ajuste por saldo real en pasivos (tarjetas de crédito, préstamos): S3-01.
--
-- Problema: el valor de un pasivo es negativo (lo que debes, sección 4), pero
-- el banco enseña la deuda en positivo («Debes 52,51 €»). Al escribir 52,51 en
-- «¿Cuánto tienes ahora…?», calcular_ajuste lo leía como +52,51 (saldo a
-- favor) y creaba un ajuste de 105,02 que convertía la deuda en crédito y
-- subía el patrimonio 105,02 €.
--
-- Regla nueva: en un pasivo, lo que se declara es un IMPORTE (sin signo) y
-- su naturaleza, que dice el nuevo parámetro p_tipo_saldo:
--   'deuda'   → el pasivo vale −importe (lo que debes).
--   'a_favor' → el pasivo vale +importe (el banco te debe a ti).
--   NULL      → 'deuda'. Es lo que mandan las llamadas existentes, que no
--               conocen el parámetro: en un pasivo «52,51» y «-52,51» se leen
--               ya como una deuda de 52,51. Un saldo a favor solo se puede
--               declarar de forma explícita.
-- En un pasivo el signo del texto se ignora: la naturaleza la da p_tipo_saldo.
--
-- En las demás cuentas (banco, efectivo, por cobrar) nada cambia: el texto
-- lleva su signo («-20,00» en un descubierto) y p_tipo_saldo debe ir NULL
-- (si no, error tipo_saldo_no_valido). Las cuentas de inversión siguen
-- rechazándose (cuenta_inversion).
--
-- La firma cambia (parámetro nuevo con valor por defecto al final), así que
-- las funciones se borran y se crean de nuevo; las llamadas por nombre o por
-- posición de antes siguen valiendo. crear_ajuste devuelve además el saldo
-- anterior y el final, para que la app diga qué ha pasado (B-03).
-- Ambas siguen siendo security invoker (RLS de cuentas y movimientos).

drop function if exists crear_ajuste(uuid, text, text, text, date);
drop function if exists calcular_ajuste(uuid, text, date);

-- Errores (22023, mensaje = código para la web): cuenta_no_valida,
-- cuenta_cerrada, cuenta_inversion, fecha_no_valida, saldo_no_valido,
-- tipo_saldo_no_valido.
create function calcular_ajuste(p_cuenta uuid, p_saldo_real text, p_fecha date default null,
                                p_tipo_saldo text default null)
returns table (saldo_app numeric, saldo_real numeric, diferencia numeric, sentido sentido_ajuste)
language plpgsql stable security invoker set search_path = public as $$
declare
  v_fecha  date := coalesce(p_fecha, hoy_usuario());
  v_cuenta cuentas;
  v_texto  text := btrim(coalesce(p_saldo_real, ''));
  v_tipo   text := p_tipo_saldo;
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
  if v_cuenta.tipo = 'pasivo' then
    v_tipo := coalesce(v_tipo, 'deuda');
    if v_tipo not in ('deuda', 'a_favor') then
      raise exception 'tipo_saldo_no_valido' using errcode = '22023';
    end if;
  elsif v_tipo is not null then
    raise exception 'tipo_saldo_no_valido' using errcode = '22023';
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
  if abs(v_real) > 9999999999.99 then
    raise exception 'saldo_no_valido' using errcode = '22023';
  end if;
  if v_tipo is null then
    if v_neg then v_real := -v_real; end if;          -- banco, efectivo, por cobrar: el signo del texto
  else
    v_real := case v_tipo when 'deuda' then -abs(v_real) else abs(v_real) end;   -- pasivo
  end if;

  v_app := valor_cuenta(p_cuenta, v_fecha);
  return query select v_app, v_real, abs(v_real - v_app),
    (case when v_real > v_app then 'suma' when v_real < v_app then 'resta' end)::sentido_ajuste;
end $$;

-- Crea el ajuste con la diferencia que calcula calcular_ajuste (nunca la que
-- mande el cliente). La nota es obligatoria (sección 9). Si la diferencia es
-- 0 no crea nada y devuelve id NULL (así un reintento no duplica). Un cerrojo
-- por cuenta evita que dos ajustes simultáneos corrijan dos veces el mismo
-- descuadre. saldo_anterior / saldo_final: valor de la cuenta antes y después.
create function crear_ajuste(p_cuenta uuid, p_saldo_real text, p_nota text, p_concepto text default null,
                             p_fecha date default null, p_tipo_saldo text default null)
returns table (id uuid, diferencia numeric, sentido sentido_ajuste, saldo_anterior numeric, saldo_final numeric)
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

  select * into v_calc from calcular_ajuste(p_cuenta, p_saldo_real, v_fecha, p_tipo_saldo);
  if v_calc.diferencia = 0 then
    return query select null::uuid, 0.00::numeric, null::sentido_ajuste, v_calc.saldo_app, v_calc.saldo_app;
    return;
  end if;

  insert into movimientos (fecha, concepto, tipo, importe, sentido, cuenta_id, notas, origen)
  values (v_fecha, coalesce(left(nullif(btrim(coalesce(p_concepto, '')), ''), 200), 'Ajuste de saldo'),
          'ajuste', v_calc.diferencia, v_calc.sentido, p_cuenta, v_nota, 'app')
  returning movimientos.id into v_id;

  return query select v_id, v_calc.diferencia, v_calc.sentido, v_calc.saldo_app, v_calc.saldo_real;
end $$;

-- Permisos: solo authenticated (Supabase da execute a anon por defecto).
revoke execute on function
  calcular_ajuste(uuid, text, date, text),
  crear_ajuste(uuid, text, text, text, date, text)
from public, anon, authenticated;

grant execute on function
  calcular_ajuste(uuid, text, date, text),
  crear_ajuste(uuid, text, text, text, date, text)
to authenticated;
