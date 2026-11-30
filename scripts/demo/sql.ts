/**
 * Dataset demo → SQL. Un único script transaccional que:
 *   0. (como postgres) localiza al usuario demo por su email ficticio y prepara su perfil;
 *   1. (como `authenticated` con el JWT del demo, es decir, CON RLS) borra solo sus datos;
 *   2. inserta los nuevos, también con RLS;
 *   3. comprueba los saldos con las funciones de Kapital (valor_cuenta, patrimonio);
 *   4. COMMIT (o ROLLBACK en el modo de prueba).
 * El SQL no contiene secretos: ni contraseñas, ni claves, ni tokens en claro.
 */
import type { Categoria, Cuenta, Dataset, Movimiento } from './generador.ts';
import { centimosATexto } from './util.ts';

export type Final = 'commit' | 'rollback';

/** Solo se aceptan emails de dominios reservados (RFC 2606/6761): nunca el de una persona real. */
export function esEmailDemo(email: string): boolean {
  return /^[a-z0-9._+-]+@([a-z0-9-]+\.)*(test|example|invalid|example\.com|example\.org)$/i.test(email.trim());
}

function q(v: string | null): string {
  return v === null ? 'null' : `'${v.replaceAll("'", "''")}'`;
}

function importe(c: number): string {
  return centimosATexto(c);
}

function filas(cabecera: string, valores: string[], porLote = 200): string {
  const out: string[] = [];
  for (let i = 0; i < valores.length; i += porLote) {
    out.push(`${cabecera} values\n  ${valores.slice(i, i + porLote).join(',\n  ')};`);
  }
  return out.join('\n');
}

function cabeceraUsuario(email: string, onboarding: boolean, borrarAnalisis: boolean): string {
  if (!esEmailDemo(email)) throw new Error(`El email «${email}» no es de un dominio reservado (.test, example.com…)`);
  return `do $demo$
declare v uuid;
begin
  select u.id into v from auth.users u where lower(u.email) = lower(${q(email)});
  if v is null then
    raise exception 'No existe el usuario demo %. Créalo antes (scripts/demo/README.md).', ${q(email)};
  end if;
  -- A partir de aquí auth.uid() = usuario demo: RLS limita todo lo que sigue a sus filas.
  perform set_config('request.jwt.claim.sub', v::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  update auth.users
     set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb)
         || '{"full_name": "Alex Demo", "name": "Alex Demo", "given_name": "Alex", "demo": true}'::jsonb
   where id = v;
  insert into perfiles (user_id) values (v) on conflict (user_id) do nothing;
  update perfiles set idioma = 'es', zona_horaria = 'Europe/Madrid', onboarding_completado = ${onboarding}
   where user_id = v;${borrarAnalisis ? '\n  delete from analisis_mensuales where user_id = v;' : ''}
end $demo$;

set local role authenticated;`;
}

/** Borra todos los datos del usuario con sesión (RLS) en el orden que permiten los triggers. */
const BORRADO = `-- Solo filas del usuario demo: el rol es authenticated y RLS filtra por auth.uid().
update cuentas set fecha_cierre = null where user_id = auth.uid() and fecha_cierre is not null;
delete from movimientos where user_id = auth.uid() and tipo = 'devolucion';
delete from movimientos where user_id = auth.uid();
delete from valoraciones where user_id = auth.uid();
delete from objetivos where user_id = auth.uid();
delete from tokens_api where user_id = auth.uid();
delete from categorias where user_id = auth.uid();
delete from cuentas where user_id = auth.uid();`;

function cuentaSql(c: Cuenta): string {
  return `(${q(c.id)}, ${q(c.nombre)}, ${q(c.claveSistema)}, ${q(c.tipo)}, ${q(c.entidad)}, ${q(c.emoji)}, ${q(c.color)}, ${importe(c.saldoInicial)}, ${q(c.fechaInicial)}, ${c.principal}, ${c.orden})`;
}

function categoriaSql(c: Categoria): string {
  return `(${q(c.id)}, ${q(c.nombre)}, ${q(c.claveSistema)}, ${q(c.tipo)}, ${q(c.color)}, ${q(c.icono)}, ${c.orden})`;
}

function movimientoSql(m: Movimiento, ds: Dataset, minutos: number): string {
  const cuenta = (k: string | null) => (k === null ? null : (ds.cuentas.find((c) => c.clave === k)?.id ?? null));
  const cat = m.categoria === null ? null : (ds.categorias.find((c) => c.clave === m.categoria)?.id ?? null);
  const registro = `${m.fecha} ${m.hora ?? '21:00'}:00 Europe/Madrid`;
  return `(${q(m.id)}, ${q(m.fecha)}, ${q(m.hora)}, ${q(m.concepto)}, ${q(m.comercio)}, ${q(m.tipo)}, ${importe(m.importe)}, ${q(m.sentido)}, ${q(cat)}, ${q(m.metodo)}, ${q(cuenta(m.cuenta))}, ${q(cuenta(m.destino))}, ${q(m.devolucionDe)}, ${q(m.grupo)}, ${q(m.notas)}, ${q(m.origen)}, ${q(registro)}::timestamptz + interval '${minutos} minutes')`;
}

/**
 * Hash de un token que nadie conoce: se calcula en Postgres a partir de dos UUID
 * aleatorios (244 bits) en el momento de insertar. No se deriva de la semilla,
 * que es pública: si lo hiciera, cualquiera podría reconstruir el token y usar
 * el atajo (registrar_movimiento) contra la cuenta demo.
 */
const HASH_TOKEN_ALEATORIO = `encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 'hex')`;

/** La semilla acaba en un comentario del SQL: solo caracteres que no puedan romperlo. */
export function esSemillaValida(semilla: string): boolean {
  return /^[A-Za-z0-9._-]{1,64}$/.test(semilla);
}

/** Script que regenera los datos demo (borra los suyos e inserta los nuevos). */
export function sqlSeed(ds: Dataset, final: Final = 'commit'): string {
  if (!esSemillaValida(ds.config.semilla)) throw new Error('La semilla solo admite letras, dígitos, «.», «_» y «-» (máx. 64)');
  const idCuenta = new Map(ds.cuentas.map((c) => [c.clave, c.id]));
  const idCat = new Map(ds.categorias.map((c) => [c.clave, c.id]));
  // Primero gastos, ingresos, traspasos y ajustes; las devoluciones después de su gasto.
  const orden = [...ds.movimientos.filter((m) => m.tipo !== 'devolucion'), ...ds.movimientos.filter((m) => m.tipo === 'devolucion')];
  let n = 0;
  const minutos = () => 1 + ((n++ * 7) % 53); // registro unos minutos después del gasto (dato técnico)

  const total = ds.movimientos.length;
  const patrimonio = Object.values(ds.saldosEsperados).reduce((s, v) => s + v, 0);
  const comprobaciones = ds.cuentas
    .map((c) => {
      const esperado = importe(ds.saldosEsperados[c.clave]);
      return `  v := valor_cuenta(${q(c.id)}, ${q(ds.config.hoy)});
  if v is distinct from ${esperado} then
    raise exception 'Seed demo: % vale % € y se esperaban ${esperado} €', ${q(c.nombre)}, v;
  end if;`;
    })
    .join('\n');

  return `-- =====================================================================
--  Kapital · datos de la cuenta demo (${ds.config.email})
--  Generado por scripts/demo/seed-demo.ts — NO editar a mano.
--  Semilla «${ds.config.semilla}», ${ds.config.meses} meses (${ds.desde} → ${ds.config.hoy}), ${total} movimientos.
--  Regenerable: borra SOLO los datos del usuario demo y los vuelve a crear.
--  No contiene secretos. Final: ${final.toUpperCase()}.
-- =====================================================================
set client_encoding = 'UTF8';
begin;

${cabeceraUsuario(ds.config.email, true, true)}

${BORRADO}

-- Cuentas (todas abiertas; la archivada se cierra al final con valor 0)
${filas('insert into cuentas (id, nombre, clave, tipo, entidad, emoji, color, saldo_inicial, fecha_inicial, es_principal, orden)', ds.cuentas.map(cuentaSql))}

-- Categorías
${filas('insert into categorias (id, nombre, clave, tipo, color, icono, orden)', ds.categorias.map(categoriaSql))}

-- Movimientos
${filas(
  'insert into movimientos (id, fecha, hora, concepto, comercio, tipo, importe, sentido, categoria_id, metodo, cuenta_id, cuenta_destino_id, devolucion_de, grupo_devolucion, notas, origen, created_at)',
  orden.map((m) => movimientoSql(m, ds, minutos())),
)}

-- Valoraciones de las cuentas de inversión (no son movimientos)
${filas(
  'insert into valoraciones (id, cuenta_id, fecha, valor, nota)',
  ds.valoraciones.map((v) => `(${q(v.id)}, ${q(idCuenta.get(v.cuenta) ?? null)}, ${q(v.fecha)}, ${importe(v.valor)}, ${q(v.nota)})`),
)}

-- Objetivos: ahorro mensual y límites de categoría en distintos estados
${filas(
  'insert into objetivos (id, tipo, categoria_id, importe, activo)',
  ds.objetivos.map((o) => `(${q(o.id)}, ${q(o.tipo)}, ${q(o.categoria === null ? null : (idCat.get(o.categoria) ?? null))}, ${importe(o.importe)}, ${o.activo})`),
)}

-- Tokens del atajo: solo hashes de valores aleatorios (no existe el token en claro)
${filas(
  'insert into tokens_api (id, nombre, token_hash, revocado)',
  ds.tokens.map((t) => `(${q(t.id)}, ${q(t.nombre)}, ${HASH_TOKEN_ALEATORIO}, ${t.revocado})`),
)}

-- Cuentas cerradas y categorías archivadas
${ds.cuentas.filter((c) => c.fechaCierre !== null).map((c) => `update cuentas set fecha_cierre = ${q(c.fechaCierre)} where id = ${q(c.id)};`).join('\n')}
${ds.categorias.filter((c) => c.archivada).map((c) => `update categorias set archivada = true where id = ${q(c.id)};`).join('\n')}

-- Comprobaciones con las funciones de Kapital: si algo no cuadra, se deshace todo
do $comprobar$
declare v numeric; n integer;
begin
  select count(*) into n from movimientos where user_id = auth.uid();
  if n <> ${total} then raise exception 'Seed demo: % movimientos y se esperaban ${total}', n; end if;
  select count(*) into n from valoraciones where user_id = auth.uid();
  if n <> ${ds.valoraciones.length} then raise exception 'Seed demo: % valoraciones y se esperaban ${ds.valoraciones.length}', n; end if;
${comprobaciones}
  v := patrimonio(${q(ds.config.hoy)});
  if v is distinct from ${importe(patrimonio)} then
    raise exception 'Seed demo: patrimonio % € y se esperaban ${importe(patrimonio)} €', v;
  end if;
end $comprobar$;

reset role;
${final};
`;
}

/** Script que borra SOLO los datos del usuario demo (el usuario de Auth se borra aparte). */
export function sqlEliminar(email: string, final: Final = 'commit'): string {
  return `-- Kapital · borrar los datos de la cuenta demo (${email}). No toca a ningún otro usuario.
set client_encoding = 'UTF8';
begin;

${cabeceraUsuario(email, false, true)}

${BORRADO}

reset role;
${final};
`;
}
