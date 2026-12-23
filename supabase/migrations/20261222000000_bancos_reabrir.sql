-- Bancos: reabrir y volver a añadir un banco cerrado (Configuración, fase 1).
--
-- 1. El nombre de una cuenta solo es único entre las ABIERTAS. Antes, unique (user_id, nombre)
--    incluía las cerradas: un banco cerrado no se podía volver a añadir (23505). El índice
--    parcial conserva el nombre de la restricción, que completar_onboarding usa para el error.
-- 2. preparar_usuario: igual que en 20261102000000_eliminar_categorias.sql; solo cambia el
--    on conflict de cuentas, que con un índice parcial necesita su where.
-- 3. registrar_movimiento: igual que en 20261102000001_devoluciones_vinculadas.sql; «desde» y
--    «hacia» eligen la cuenta abierta si hay otra cerrada con el mismo nombre.
-- 4. cerrar_banco: traspasa el saldo de hoy a otra cuenta abierta y cierra el banco en una sola
--    transacción (si algo falla, no se aplica nada). El patrimonio no cambia.
--
-- No borra ni modifica datos: solo cambia una restricción por un índice equivalente para las
-- cuentas abiertas (todas las filas actuales la cumplen) y añade o redefine funciones.

-- ---------------------------------------------------------------- 1. Nombre único entre abiertas
alter table cuentas drop constraint cuentas_user_id_nombre_key;
create unique index cuentas_user_id_nombre_key on cuentas (user_id, nombre) where fecha_cierre is null;


-- ---------------------------------------------------------------- 2. preparar_usuario
create or replace function preparar_usuario(p_email text, p_dispositivo text default 'iPhone') returns text
language plpgsql security definer set search_path = public as $$
declare u uuid; t text;
begin
  select id into u from auth.users where lower(email) = lower(btrim(p_email));
  if u is null then
    raise exception 'No hay ningún usuario con el email %. Créalo antes en Authentication → Users.', p_email;
  end if;

  insert into perfiles (user_id) values (u) on conflict (user_id) do nothing;

  insert into cuentas (user_id, nombre, clave, tipo, emoji, saldo_inicial, es_principal, orden) values
    (u, 'BBVA',           null,       'banco',     '🏦', 0, true,  1),
    (u, 'Efectivo',       'efectivo', 'efectivo',  '💵', 0, false, 2),
    (u, 'Trade Republic', null,       'inversion', '📈', 0, false, 3)
  on conflict (user_id, nombre) where fecha_cierre is null do nothing;

  insert into categorias (user_id, nombre, clave, tipo, color, icono, orden) values
    (u, 'Restaurantes',   'restaurantes',   'gasto',   '#ff8a3d', '🍽️', 1),
    (u, 'Ocio',           'ocio',           'gasto',   '#9b6bff', '🎉', 2),
    (u, 'Transporte',     'transporte',     'gasto',   '#3b82ff', '🚗', 3),
    (u, 'Suscripciones',  'suscripciones',  'gasto',   '#ff5fa8', '🔁', 4),
    (u, 'Supermercado',   'supermercado',   'gasto',   '#84cc16', '🛒', 5),
    (u, 'Deporte',        'deporte',        'gasto',   '#06b6d4', '🏃', 6),
    (u, 'Ropa',           'ropa',           'gasto',   '#c2885a', '👕', 7),
    (u, 'Otros gastos',   'otros_gastos',   'gasto',   '#8f9bbd', '🛍️', 8),
    (u, 'Nómina',         'nomina',         'ingreso', '#2fd27f', '💼', 9),
    (u, 'Otros ingresos', 'otros_ingresos', 'ingreso', '#2fd27f', '💰', 10),
    (u, 'Rendimientos',   'rendimientos',   'ingreso', '#14b8a6', '📊', 11)
  on conflict (user_id, nombre) do nothing;

  update perfiles set onboarding_completado = true where user_id = u;

  t := 'mf_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into tokens_api (user_id, nombre, token_hash) values (u, p_dispositivo, encode(sha256(convert_to(t, 'UTF8')), 'hex'));
  return t;
end $$;



-- ---------------------------------------------------------------- 3. registrar_movimiento
create or replace function registrar_movimiento(
  token     text,
  tipo      text,
  importe   text,
  concepto  text default null,
  categoria text default null,
  metodo    text default null,
  fecha     text default null,
  comercio  text default null,
  desde     text default null,
  hacia     text default null,
  clave     text default null
) returns json
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_user      uuid;
  v_token_id  uuid;
  v_tipo      tipo_movimiento;
  v_sentido   sentido_ajuste;
  v_importe   numeric;
  v_metodo    metodo_pago;
  v_cat       uuid;
  v_cat_nom   text;
  v_cat_in    text := nullif(btrim(coalesce(registrar_movimiento.categoria, '')), '');
  v_cuenta    uuid;
  v_destino   uuid;
  v_fecha     date;
  v_hora      time;
  v_zona      text;
  v_ahora     timestamp;
  v_comercio  text := nullif(btrim(coalesce(registrar_movimiento.comercio, '')), '');
  v_concepto  text := nullif(btrim(coalesce(registrar_movimiento.concepto, '')), '');
  v_clave     text := nullif(btrim(coalesce(registrar_movimiento.clave, '')), '');
  v_id        uuid;
  t_in        text := lower(btrim(coalesce(registrar_movimiento.tipo, '')));
  m_in        text := lower(btrim(coalesce(registrar_movimiento.metodo, '')));
begin
  -- 1. ¿Quién es? (token)
  select tk.id, tk.user_id into v_token_id, v_user
  from tokens_api tk
  where tk.token_hash = encode(sha256(convert_to(coalesce(registrar_movimiento.token, ''), 'UTF8')), 'hex')
    and not tk.revocado;
  if v_user is null then
    return json_build_object('ok', false, 'error', 'Token no válido. Revisa el token del atajo.');
  end if;

  -- 2. Reintento del mismo envío: devuelve el movimiento ya creado
  if v_clave is not null then
    select m.id into v_id from movimientos m where m.user_id = v_user and m.clave_idempotencia = v_clave;
    if v_id is not null then
      return json_build_object('ok', true, 'id', v_id, 'duplicado', true, 'mensaje', '✅ Ya estaba registrado');
    end if;
  end if;

  v_zona  := coalesce((select p.zona_horaria from perfiles p where p.user_id = v_user), 'Europe/Madrid');
  v_ahora := now() at time zone v_zona;

  -- 3. Tipo
  v_tipo := case
    when t_in in ('gasto') then 'gasto'
    when t_in in ('ingreso', 'rendimiento') then 'ingreso'
    when t_in in ('devolución', 'devolucion', 'reembolso') then 'devolucion'
    when t_in in ('traspaso', 'transferencia entre cuentas') then 'traspaso'
    when t_in in ('ajuste') then 'ajuste'
  end;
  if v_tipo is null then
    return json_build_object('ok', false, 'error', 'Tipo no reconocido: ' || coalesce(registrar_movimiento.tipo, '(vacío)'));
  end if;
  -- Una devolución necesita su gasto original, que el atajo no permite elegir (sección 9).
  if v_tipo = 'devolucion' then
    return json_build_object('ok', false, 'error',
      'Las devoluciones se registran desde el formulario de Kapital, para vincularlas a su gasto original.');
  end if;
  if t_in = 'rendimiento' and v_cat_in is null then
    v_cat_in := 'Rendimientos';
  end if;

  -- 4. Importe (siempre positivo; en un ajuste, el signo del texto decide si suma o resta)
  v_importe := leer_importe(registrar_movimiento.importe);
  if v_importe is null or v_importe <= 0 then
    return json_build_object('ok', false, 'error', 'Importe no válido: ' || coalesce(registrar_movimiento.importe, '(vacío)'));
  end if;
  if v_tipo = 'ajuste' then
    v_sentido := case when registrar_movimiento.importe like '%-%' then 'resta' else 'suma' end;
  end if;

  -- 5. Método
  v_metodo := case
    when m_in in ('tarjeta', 'card') then 'tarjeta'
    when m_in in ('apple pay', 'apple_pay', 'applepay') then 'apple_pay'
    when m_in in ('efectivo', 'cash') then 'efectivo'
    when m_in in ('transferencia') then 'transferencia'
    when m_in in ('bizum') then 'bizum'
    when m_in in ('domiciliación', 'domiciliacion', 'recibo') then 'domiciliacion'
    when m_in = '' then case when v_comercio is not null then 'apple_pay'::metodo_pago else 'tarjeta'::metodo_pago end
  end;
  if v_metodo is null then
    return json_build_object('ok', false, 'error', 'Método no reconocido: ' || registrar_movimiento.metodo);
  end if;

  -- 6. Categoría (por nombre o, en las de por defecto, por clave o nombre traducido; sin importar mayúsculas)
  if v_tipo in ('gasto', 'ingreso', 'devolucion') then
    -- Por nombre; si es una categoría por defecto, también por su clave o su
    -- nombre en es/en/ca. Si dos casan, gana la que se llama exactamente así.
    select c.id, c.nombre into v_cat, v_cat_nom
    from categorias c
    where c.user_id = v_user and not c.archivada
      and c.tipo = (case when v_tipo = 'ingreso' then 'ingreso' else 'gasto' end)::tipo_categoria
      and (lower(c.nombre) = lower(coalesce(v_cat_in, ''))
           or (c.clave is not null and lower(coalesce(v_cat_in, '')) in (
                 lower(c.clave), lower(replace(c.clave, '_', ' ')),
                 lower(traduccion_categoria(c.clave, 'es')),
                 lower(traduccion_categoria(c.clave, 'en')),
                 lower(traduccion_categoria(c.clave, 'ca')))))
    order by (lower(c.nombre) = lower(coalesce(v_cat_in, ''))) desc, c.orden, c.nombre
    limit 1;
    if v_cat is null then
      return json_build_object('ok', false, 'error',
        'Categoría no encontrada: ' || coalesce(v_cat_in, '(vacía)') || '. Válidas: ' ||
        coalesce((select string_agg(c.nombre, ', ' order by c.orden) from categorias c
                  where c.user_id = v_user and not c.archivada
                    and c.tipo = (case when v_tipo = 'ingreso' then 'ingreso' else 'gasto' end)::tipo_categoria), '(ninguna)'));
    end if;
  end if;

  -- 7. Cuentas
  if nullif(btrim(coalesce(registrar_movimiento.desde, '')), '') is not null then
    select cu.id into v_cuenta from cuentas cu where cu.user_id = v_user and lower(cu.nombre) = lower(btrim(registrar_movimiento.desde))
      order by cu.archivada, cu.fecha_cierre desc limit 1;
    if v_cuenta is null then return json_build_object('ok', false, 'error', 'Cuenta no encontrada: ' || registrar_movimiento.desde); end if;
  end if;
  if nullif(btrim(coalesce(registrar_movimiento.hacia, '')), '') is not null then
    select cu.id into v_destino from cuentas cu where cu.user_id = v_user and lower(cu.nombre) = lower(btrim(registrar_movimiento.hacia))
      order by cu.archivada, cu.fecha_cierre desc limit 1;
    if v_destino is null then return json_build_object('ok', false, 'error', 'Cuenta no encontrada: ' || registrar_movimiento.hacia); end if;
  end if;
  if v_tipo = 'traspaso' then
    if v_cuenta is null or v_destino is null or v_cuenta = v_destino then
      return json_build_object('ok', false, 'error', 'Un traspaso necesita "desde" y "hacia" con cuentas distintas.');
    end if;
  else
    -- Ingresos y devoluciones entran en "hacia"; gastos salen de "desde"
    if v_tipo in ('ingreso', 'devolucion', 'ajuste') and v_destino is not null then v_cuenta := v_destino; end if;
    v_destino := null;
    if v_cuenta is null then
      select cu.id into v_cuenta from cuentas cu
      where cu.user_id = v_user and not cu.archivada
        and (case when v_metodo = 'efectivo' then cu.tipo = 'efectivo' else cu.es_principal end)
      order by cu.orden limit 1;
    end if;
    if v_cuenta is null then
      return json_build_object('ok', false, 'error', 'No hay cuenta principal. Marca una cuenta con es_principal = true.');
    end if;
  end if;

  -- 8. Fecha: la que llegue (yyyy-MM-dd o ISO) o la de hoy en la zona del usuario
  begin
    if nullif(btrim(coalesce(registrar_movimiento.fecha, '')), '') is null then
      v_fecha := v_ahora::date; v_hora := v_ahora::time(0);
    elsif length(btrim(registrar_movimiento.fecha)) = 10 then
      v_fecha := btrim(registrar_movimiento.fecha)::date;
      if v_fecha = v_ahora::date then v_hora := v_ahora::time(0); end if;
    else
      v_fecha := (btrim(registrar_movimiento.fecha)::timestamptz at time zone v_zona)::date;
      v_hora  := (btrim(registrar_movimiento.fecha)::timestamptz at time zone v_zona)::time(0);
    end if;
  exception when others then
    return json_build_object('ok', false, 'error', 'Fecha no válida: ' || registrar_movimiento.fecha || ' (usa yyyy-MM-dd)');
  end;
  if v_fecha > v_ahora::date + 1 then
    return json_build_object('ok', false, 'error', 'La fecha está en el futuro: ' || v_fecha);
  end if;

  -- 9. Guardar (las reglas de la base devuelven un error legible)
  begin
    insert into movimientos (user_id, fecha, hora, concepto, comercio, tipo, importe, sentido, categoria_id, metodo,
                             cuenta_id, cuenta_destino_id, origen, clave_idempotencia)
    values (v_user, v_fecha, v_hora,
            coalesce(v_concepto, v_comercio,
                     concepto_por_defecto(v_tipo, (select p.idioma from perfiles p where p.user_id = v_user))),
            v_comercio, v_tipo, v_importe, v_sentido, v_cat,
            case when v_tipo in ('traspaso', 'ajuste') then null else v_metodo end,
            v_cuenta, v_destino,
            (case when v_comercio is not null then 'apple_pay' else 'atajo' end)::origen_movimiento,
            v_clave)
    returning id into v_id;
  exception
    when unique_violation then
      select m.id into v_id from movimientos m where m.user_id = v_user and m.clave_idempotencia = v_clave;
      if v_id is not null then
        return json_build_object('ok', true, 'id', v_id, 'duplicado', true, 'mensaje', '✅ Ya estaba registrado');
      end if;
      return json_build_object('ok', false, 'error', 'Movimiento duplicado');
    when check_violation then
      return json_build_object('ok', false, 'error', sqlerrm);
  end;

  update tokens_api set ultimo_uso = now() where id = v_token_id;

  return json_build_object(
    'ok', true,
    'id', v_id,
    'mensaje', '✅ ' ||
      case v_tipo when 'gasto' then 'Gasto' when 'ingreso' then 'Ingreso' when 'devolucion' then 'Devolución'
                  when 'traspaso' then 'Traspaso' else 'Ajuste' end
      || ' de ' || translate(to_char(v_importe, 'FM9G999G999G990D00'), ',.', '.,') || ' €'
      || coalesce(' · ' || v_cat_nom, '')
  );
end $$;



-- ---------------------------------------------------------------- 4. cerrar_banco
-- Cierra hoy un banco abierto. Si vale 0, solo lo cierra. Si no, traspasa su valor a p_destino
-- (otra cuenta abierta del usuario) y lo cierra: un traspaso no cambia el patrimonio.
-- Errores: 42501 sin sesión; 22023 cuenta o destino no válidos; 23514 si es el principal y hay
-- otros bancos abiertos (el atajo se quedaría sin principal) o si la base no deja cerrarlo.
create function cerrar_banco(p_cuenta uuid, p_destino uuid default null, p_concepto text default null)
returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_hoy    date := hoy_usuario();
  v_cuenta record;
  v_valor  numeric;
  v_mov    uuid;
begin
  if v_uid is null then
    raise exception 'Necesitas iniciar sesión' using errcode = '42501';
  end if;
  -- El mismo cierre dos veces a la vez no puede traspasar dos veces.
  perform pg_advisory_xact_lock(hashtextextended('kapital:cierre:' || p_cuenta::text, 0));

  select c.nombre, c.tipo, c.fecha_cierre, c.es_principal into v_cuenta
  from cuentas c where c.id = p_cuenta and c.user_id = v_uid;
  if not found or v_cuenta.tipo <> 'banco' or v_cuenta.fecha_cierre is not null then
    raise exception 'banco_no_valido' using errcode = '22023';
  end if;
  if v_cuenta.es_principal and exists (
    select 1 from cuentas c
    where c.user_id = v_uid and c.tipo = 'banco' and c.fecha_cierre is null and c.id <> p_cuenta
  ) then
    raise exception 'cerrar_principal' using errcode = '23514';
  end if;

  v_valor := valor_cuenta(p_cuenta, v_hoy);
  if v_valor is distinct from 0 then
    if p_destino is null or p_destino = p_cuenta or not exists (
      select 1 from cuentas d where d.id = p_destino and d.user_id = v_uid and d.fecha_cierre is null
    ) then
      raise exception 'destino_no_valido' using errcode = '22023';
    end if;
    -- Saldo positivo: sale del banco. Negativo (descubierto): entra desde el destino.
    insert into movimientos (fecha, concepto, tipo, importe, cuenta_id, cuenta_destino_id, origen)
    values (v_hoy,
            coalesce(left(nullif(btrim(coalesce(p_concepto, '')), ''), 200), 'Cierre de ' || v_cuenta.nombre),
            'traspaso', abs(v_valor),
            case when v_valor > 0 then p_cuenta else p_destino end,
            case when v_valor > 0 then p_destino else p_cuenta end,
            'app')
    returning id into v_mov;
  end if;

  update cuentas set fecha_cierre = v_hoy, es_principal = false where id = p_cuenta;
  return v_mov;
end $$;

-- Permisos: solo authenticated (Supabase da execute a anon por defecto).
revoke execute on function cerrar_banco(uuid, uuid, text) from public, anon, authenticated;
grant execute on function cerrar_banco(uuid, uuid, text) to authenticated;
