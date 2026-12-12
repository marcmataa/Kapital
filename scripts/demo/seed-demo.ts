/**
 * Cuenta demo de Kapital («Alex Demo»): genera, valida y aplica datos ficticios.
 *
 *   node scripts/demo/seed-demo.ts <acción> [opciones]      (o: npm run demo -- <acción> …)
 *
 * Acciones:
 *   resumen          Genera y valida en memoria; muestra recuentos. No toca ninguna base (dry-run).
 *   sql              Escribe el SQL que regenera los datos demo (para el SQL Editor de Supabase).
 *   sql-eliminar     Escribe el SQL que borra solo los datos demo.
 *   local            Supabase LOCAL (Docker): crea el usuario si falta y aplica el seed.
 *   local-verificar  Supabase LOCAL: inicia sesión como el demo (clave anon, como la web) y
 *                    comprueba las consultas y RPC de cada pantalla.
 *   local-eliminar   Supabase LOCAL: borra los datos demo y el usuario.
 *
 * Opciones:
 *   --meses N          Meses de historial, incluido el actual (3–24; por defecto 6)
 *   --movimientos N    Movimientos aproximados (100–3000; por defecto 500)
 *   --semilla TEXTO    Semilla reproducible (por defecto «kapital-demo»)
 *   --hoy AAAA-MM-DD   Fecha de referencia (por defecto, hoy en Europe/Madrid)
 *   --email EMAIL      Email ficticio (solo dominios reservados: .test, example.com…)
 *   --salida FICHERO   Para sql / sql-eliminar: fichero de salida (por defecto, la consola)
 *   --dry-run          Para local / sql: ejecuta todo y termina con ROLLBACK (no guarda nada)
 *
 * Secretos: la contraseña del demo LOCAL se genera una vez y se guarda en `.env.demo`
 * (ignorado por git). Nunca se imprime. Contra producción no se usa ninguna clave:
 * el usuario se crea en el panel y el SQL se pega en el SQL Editor (ver README.md).
 */
import { exec, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { CONFIG_POR_DEFECTO, generar, validar, type Configuracion, type Dataset } from './generador.ts';
import { esEmailDemo, esSemillaValida, sqlEliminar, sqlSeed, type Final } from './sql.ts';
import { centimosAEuros, centimosATexto, esFecha, hoyMadrid } from './util.ts';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
const VERSION_CLI = 'supabase@2.121.0';
const FICHERO_CREDENCIALES = `${raiz}.env.demo`;

// ---------------------------------------------------------------- Argumentos

interface Argumentos {
  accion: string;
  config: Configuracion;
  salida: string | null;
  dryRun: boolean;
}

function leerArgumentos(argv: string[]): Argumentos {
  const [accion = 'ayuda', ...resto] = argv;
  const opciones = new Map<string, string>();
  let dryRun = false;
  for (let i = 0; i < resto.length; i++) {
    const a = resto[i] ?? '';
    if (a === '--dry-run') dryRun = true;
    else if (a.startsWith('--')) {
      const [k, v] = a.includes('=') ? a.slice(2).split('=', 2) : [a.slice(2), resto[++i]];
      if (!k || v === undefined) throw new Error(`Falta el valor de ${a}`);
      opciones.set(k, v);
    } else throw new Error(`Argumento no reconocido: ${a}`);
  }
  const entero = (k: string, def: number, min: number, max: number) => {
    const v = opciones.get(k);
    if (v === undefined) return def;
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) throw new Error(`--${k} debe ser un entero entre ${min} y ${max}`);
    return n;
  };
  const hoy = opciones.get('hoy') ?? hoyMadrid();
  if (!esFecha(hoy)) throw new Error('--hoy debe ser una fecha AAAA-MM-DD');
  const email = opciones.get('email') ?? CONFIG_POR_DEFECTO.email;
  if (!esEmailDemo(email)) throw new Error('--email debe ser de un dominio reservado (.test, example.com…): nunca un email real');
  const semilla = opciones.get('semilla') ?? CONFIG_POR_DEFECTO.semilla;
  if (!esSemillaValida(semilla)) throw new Error('--semilla solo admite letras, dígitos, «.», «_» y «-» (máx. 64)');
  return {
    accion,
    salida: opciones.get('salida') ?? null,
    dryRun,
    config: {
      email,
      semilla,
      meses: entero('meses', CONFIG_POR_DEFECTO.meses, 3, 24),
      movimientos: entero('movimientos', CONFIG_POR_DEFECTO.movimientos, 100, 3000),
      hoy,
    },
  };
}

// ---------------------------------------------------------------- Generar y validar

function generarValidado(config: Configuracion): Dataset {
  const ds = generar(config);
  const errores = validar(ds);
  if (errores.length > 0) {
    throw new Error(`El dataset no es válido:\n  - ${errores.slice(0, 20).join('\n  - ')}`);
  }
  return ds;
}

function resumen(ds: Dataset): string {
  const lineas: string[] = [];
  lineas.push(`Cuenta demo: ${ds.config.email} · semilla «${ds.config.semilla}» · ${ds.desde} → ${ds.config.hoy}`);
  lineas.push('');
  lineas.push('Registros por tabla:');
  lineas.push(`  cuentas       ${ds.cuentas.length} (${ds.cuentas.filter((c) => c.fechaCierre).length} cerrada)`);
  lineas.push(`  categorias    ${ds.categorias.length} (${ds.categorias.filter((c) => c.archivada).length} archivada)`);
  lineas.push(`  movimientos   ${ds.movimientos.length}`);
  lineas.push(`  valoraciones  ${ds.valoraciones.length}`);
  lineas.push(`  objetivos     ${ds.objetivos.length}`);
  lineas.push(`  tokens_api    ${ds.tokens.length} (solo hashes)`);
  lineas.push('');
  lineas.push('Movimientos por tipo:');
  for (const t of ['gasto', 'ingreso', 'devolucion', 'traspaso', 'ajuste'] as const) {
    lineas.push(`  ${t.padEnd(12)} ${ds.movimientos.filter((m) => m.tipo === t).length}`);
  }
  lineas.push('');
  lineas.push('Meses (ingresos y gastos brutos; el balance oficial lo calcula Kapital en SQL):');
  for (const mes of ds.meses) {
    const del = ds.movimientos.filter((m) => m.fecha >= mes.inicio && m.fecha <= mes.fin);
    const suma = (t: string) => del.filter((m) => m.tipo === t).reduce((s, m) => s + m.importe, 0);
    lineas.push(
      `  ${mes.inicio.slice(0, 7)}  ${mes.personalidad.padEnd(10)} ${String(del.length).padStart(4)} mov.  ingresos ${centimosAEuros(suma('ingreso')).padStart(12)}  gastos ${centimosAEuros(suma('gasto')).padStart(12)}`,
    );
  }
  lineas.push('');
  lineas.push(`Valor esperado de cada cuenta al cierre de ${ds.config.hoy}:`);
  for (const c of ds.cuentas) {
    lineas.push(`  ${c.nombre.padEnd(34)} ${centimosAEuros(ds.saldosEsperados[c.clave]).padStart(14)}${c.fechaCierre ? `  (cerrada el ${c.fechaCierre})` : ''}`);
  }
  const patrimonio = Object.values(ds.saldosEsperados).reduce((s, v) => s + v, 0);
  lineas.push(`  ${'Patrimonio'.padEnd(34)} ${centimosAEuros(patrimonio).padStart(14)}`);
  return lineas.join('\n');
}

// ---------------------------------------------------------------- Supabase local

interface EntornoLocal {
  apiUrl: string;
  anonKey: string;
  serviceRoleKey: string;
  contenedorDb: string;
}

function esLocal(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return hostname === '127.0.0.1' || hostname === 'localhost';
  } catch {
    return false;
  }
}

/** URLs y claves del stack LOCAL, en memoria (nunca se imprimen ni se escriben). */
async function entornoLocal(): Promise<EntornoLocal> {
  let salida: string;
  try {
    ({ stdout: salida } = await promisify(exec)(`npx -y ${VERSION_CLI} status -o env`, { cwd: raiz, windowsHide: true }));
  } catch {
    throw new Error('El stack local de Supabase no está arrancado. Arráncalo con: npx supabase start (Docker Desktop abierto)');
  }
  const vars = new Map<string, string>();
  for (const linea of salida.split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(?:"(.*)"|(.*))$/.exec(linea.trim());
    if (m?.[1]) vars.set(m[1], m[2] ?? m[3] ?? '');
  }
  const apiUrl = vars.get('API_URL') ?? '';
  const serviceRoleKey = vars.get('SERVICE_ROLE_KEY') ?? '';
  const anonKey = vars.get('ANON_KEY') ?? '';
  if (!esLocal(apiUrl) || !serviceRoleKey || !anonKey) throw new Error('No se pudo leer el entorno LOCAL de Supabase (solo se admite 127.0.0.1/localhost)');
  const proyecto = /^project_id\s*=\s*"([^"]+)"/m.exec(readFileSync(`${raiz}supabase/config.toml`, 'utf8'))?.[1] ?? 'kapital';
  return { apiUrl, anonKey, serviceRoleKey, contenedorDb: `supabase_db_${proyecto}` };
}

/** Ejecuta SQL en la base local con psql dentro del contenedor (sin instalar nada más). */
function psql(entorno: EntornoLocal, sql: string, opciones: { tuplas?: boolean } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const args = ['exec', '-i', entorno.contenedorDb, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q'];
    if (opciones.tuplas) args.push('-At');
    const p = spawn('docker', args, { windowsHide: true });
    let out = '';
    let err = '';
    p.stdout.on('data', (d: Buffer) => (out += d.toString('utf8')));
    p.stderr.on('data', (d: Buffer) => (err += d.toString('utf8')));
    p.on('error', reject);
    p.on('close', (codigo) => (codigo === 0 ? resolve(out) : reject(new Error(err.trim() || `psql terminó con código ${codigo}`))));
    p.stdin.end(sql, 'utf8');
  });
}

function q(v: string): string {
  return `'${v.replaceAll("'", "''")}'`;
}

/** Contraseña del demo local: se genera una vez y se guarda en .env.demo (gitignored). Nunca se imprime. */
function contrasenaLocal(): string {
  if (existsSync(FICHERO_CREDENCIALES)) {
    const m = /^DEMO_PASSWORD=(.+)$/m.exec(readFileSync(FICHERO_CREDENCIALES, 'utf8'));
    if (m?.[1]) return m[1].trim();
    throw new Error('.env.demo existe pero no tiene DEMO_PASSWORD: añádela (≥ 12 caracteres, mayúsculas, minúsculas y dígitos) o borra el fichero para generar una nueva');
  }
  // ≥ 12 caracteres con mayúsculas, minúsculas y dígitos (política de supabase/config.toml)
  const password = `Demo${randomBytes(18).toString('base64url').replace(/[^A-Za-z0-9]/g, 'x')}9a`;
  writeFileSync(
    FICHERO_CREDENCIALES,
    `# Credenciales de la cuenta demo del Supabase LOCAL. Ignorado por git (.env.*). No compartir.\nDEMO_EMAIL=${CONFIG_POR_DEFECTO.email}\nDEMO_PASSWORD=${password}\n`,
    { encoding: 'utf8', flag: 'wx' },
  );
  return password;
}

async function auth(entorno: EntornoLocal, metodo: string, ruta: string, cuerpo?: unknown): Promise<Response> {
  return fetch(`${entorno.apiUrl}/auth/v1/admin${ruta}`, {
    method: metodo,
    headers: { apikey: entorno.serviceRoleKey, Authorization: `Bearer ${entorno.serviceRoleKey}`, 'Content-Type': 'application/json' },
    ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
  });
}

async function idUsuario(entorno: EntornoLocal, email: string): Promise<string | null> {
  const id = (await psql(entorno, `select id from auth.users where lower(email) = lower(${q(email)});`, { tuplas: true })).trim();
  return id || null;
}

/** Crea (o sincroniza la contraseña de) el usuario demo en el Auth LOCAL, confirmado y con su nombre. */
async function asegurarUsuarioLocal(entorno: EntornoLocal, email: string): Promise<'creado' | 'existente'> {
  await psql(entorno, `insert into registro_permitidos (email) values (${q(email)}) on conflict do nothing;`);
  const password = contrasenaLocal();
  const metadata = { full_name: 'Alex Demo', name: 'Alex Demo', given_name: 'Alex', demo: true };
  const existente = await idUsuario(entorno, email);
  if (existente) {
    const res = await auth(entorno, 'PUT', `/users/${existente}`, { password, user_metadata: metadata });
    if (!res.ok) throw new Error(`No se pudo actualizar el usuario demo (HTTP ${res.status})`);
    return 'existente';
  }
  const res = await auth(entorno, 'POST', '/users', { email, password, email_confirm: true, user_metadata: metadata });
  if (!res.ok) throw new Error(`No se pudo crear el usuario demo (HTTP ${res.status})`);
  return 'creado';
}

// ---------------------------------------------------------------- Verificación como la web

interface Comprobacion {
  nombre: string;
  ok: boolean;
  detalle: string;
}

/** Inicia sesión como el demo con la clave anon y recorre lo que pide cada pantalla. */
async function verificarLocal(entorno: EntornoLocal, ds: Dataset): Promise<Comprobacion[]> {
  const password = contrasenaLocal();
  const login = await fetch(`${entorno.apiUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: entorno.anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ds.config.email, password }),
  });
  if (!login.ok) throw new Error(`El demo no puede iniciar sesión (HTTP ${login.status})`);
  const { access_token: token } = (await login.json()) as { access_token: string };
  const cabeceras = (conSesion: boolean): Record<string, string> => ({
    apikey: entorno.anonKey,
    'Content-Type': 'application/json',
    ...(conSesion ? { Authorization: `Bearer ${token}` } : {}),
  });
  const get = async (ruta: string, conSesion = true) => {
    const res = await fetch(`${entorno.apiUrl}/rest/v1/${ruta}`, { headers: { ...cabeceras(conSesion), Prefer: 'count=exact' } });
    const total = Number(res.headers.get('content-range')?.split('/')[1] ?? 'NaN');
    return { status: res.status, filas: res.ok ? ((await res.json()) as Record<string, unknown>[]) : [], total };
  };
  const rpc = async (fn: string, cuerpo: Record<string, unknown> = {}): Promise<unknown> => {
    const res = await fetch(`${entorno.apiUrl}/rest/v1/rpc/${fn}`, { method: 'POST', headers: cabeceras(true), body: JSON.stringify(cuerpo) });
    if (!res.ok) throw new Error(`${fn}: HTTP ${res.status} ${await res.text()}`);
    return (await res.json()) as unknown;
  };
  const filas = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
  const hoy = ds.config.hoy;
  const mesActual = ds.meses.at(-1);
  const mesAnterior = ds.meses.at(-2);
  if (!mesActual || !mesAnterior) throw new Error('Hacen falta al menos 2 meses');
  const id = (clave: string) => ds.cuentas.find((c) => c.clave === clave)?.id ?? '';
  const out: Comprobacion[] = [];
  const comprobar = async (nombre: string, fn: () => Promise<[boolean, string]>) => {
    try {
      const [ok, detalle] = await fn();
      out.push({ nombre, ok, detalle });
    } catch (e) {
      out.push({ nombre, ok: false, detalle: e instanceof Error ? e.message : String(e) });
    }
  };

  await comprobar('Perfil: onboarding hecho, es, Europe/Madrid', async () => {
    const { filas: f } = await get('perfiles?select=onboarding_completado,idioma,zona_horaria');
    const p = f[0];
    return [f.length === 1 && p?.['onboarding_completado'] === true && p['idioma'] === 'es' && p['zona_horaria'] === 'Europe/Madrid', JSON.stringify(p)];
  });
  await comprobar('Inicio: valor de cada cuenta (exacto, pedido como texto)', async () => {
    const res = await fetch(`${entorno.apiUrl}/rest/v1/rpc/valores_cuentas?select=cuenta_id,valor::text`, {
      method: 'POST', headers: cabeceras(true), body: JSON.stringify({ p_fecha: hoy }),
    });
    const v = (await res.json()) as { cuenta_id: string; valor: string }[];
    const abiertas = ds.cuentas.filter((c) => c.fechaCierre === null);
    const descuadres = abiertas.filter((c) => v.find((x) => x.cuenta_id === c.id)?.valor !== centimosATexto(ds.saldosEsperados[c.clave]));
    return [v.length === abiertas.length && descuadres.length === 0, `${v.length} cuentas abiertas; descuadres: ${descuadres.map((c) => c.nombre).join(', ') || 'ninguno'}`];
  });
  await comprobar('Inicio: serie del patrimonio', async () => {
    const v = filas(await rpc('serie_patrimonio', { p_desde: ds.desde, p_hasta: hoy, p_hoy: hoy }));
    return [v.length >= 150, `${v.length} puntos`];
  });
  const activos = ds.objetivos.filter((o) => o.activo).length;
  await comprobar(`Inicio: objetivos del mes (${activos} activos, 1 superado)`, async () => {
    const v = filas(await rpc('progreso_objetivos', { p_hoy: hoy }));
    const excedidos = v.filter((o) => o['exceso'] !== null).length;
    return [v.length === activos && excedidos === 1, `${v.length} objetivos, ${excedidos} superado`];
  });
  await comprobar('Estadísticas: balance mensual con meses positivos y negativos', async () => {
    const v = filas(await rpc('resumen_mensual', { p_desde: ds.desde, p_hasta: hoy }));
    const neg = v.filter((m) => Number(m['balance']) < 0).length;
    return [v.length === ds.meses.length && neg >= 1 && neg < v.length, `${v.length} meses, ${neg} con balance negativo`];
  });
  await comprobar('Estadísticas: comparativa, ritmo, categorías, métodos y días', async () => {
    const r = { p_desde: mesActual.inicio, p_hasta: hoy, p_desde_ant: mesAnterior.inicio, p_hasta_ant: mesAnterior.fin };
    const comp = filas(await rpc('comparativa_estadisticas', r));
    const ritmo = await rpc('ritmo_gasto', r);
    const cats = filas(await rpc('gasto_por_categoria', { p_desde: mesActual.inicio, p_hasta: hoy }));
    const ing = filas(await rpc('ingresos_por_categoria', { p_desde: mesActual.inicio, p_hasta: hoy }));
    const met = filas(await rpc('gasto_por_metodo', { p_desde: mesActual.inicio, p_hasta: hoy }));
    const dias = filas(await rpc('movimientos_por_dia', { p_desde: mesActual.inicio, p_hasta: hoy }));
    const otros = await rpc('peso_otros_gastos', { p_desde: mesActual.inicio, p_hasta: hoy });
    const ok = comp.length > 0 && ritmo !== null && cats.length >= 8 && ing.length >= 2 && met.length >= 4 && dias.length > 0 && otros !== null;
    return [ok, `${cats.length} categorías de gasto, ${ing.length} de ingreso, ${met.length} métodos, ${dias.length} días`];
  });
  await comprobar('Movimientos: total y paginación (50 por página)', async () => {
    const t = await get('movimientos?select=id&limit=1');
    const p = await get('movimientos?select=id,fecha,created_at&order=fecha.desc,created_at.desc,id.desc&limit=51');
    return [t.total === ds.movimientos.length && p.filas.length === 51, `${t.total} movimientos; la primera página tiene siguiente`];
  });
  await comprobar('Movimientos: filtros por tipo, cuenta, texto y fechas', async () => {
    const traspasos = await get('movimientos?select=id&tipo=eq.traspaso&limit=1');
    const efectivo = await get(`movimientos?select=id&or=(cuenta_id.eq.${id('efectivo')},cuenta_destino_id.eq.${id('efectivo')})&limit=1`);
    const texto = await get('movimientos?select=id&concepto=ilike.*Londres*&limit=1');
    const mes = await get(`movimientos?select=id&fecha=gte.${mesActual.inicio}&fecha=lte.${hoy}&limit=1`);
    const esperado = ds.movimientos.filter((m) => m.tipo === 'traspaso').length;
    const ok = traspasos.total === esperado && efectivo.total > 10 && texto.total >= 2 && mes.total > 30;
    return [ok, `traspasos ${traspasos.total}, Efectivo ${efectivo.total}, «Londres» ${texto.total}, mes actual ${mes.total}`];
  });
  await comprobar('Movimientos: totales del filtro y gastos devolvibles', async () => {
    const tot = filas(await rpc('totales_por_tipo', { p_cuenta: id('bbva') }));
    const dev = filas(await rpc('buscar_gastos_devolvibles', { p_busqueda: 'Cabify', p_fecha: hoy }));
    const rev = filas(await rpc('devoluciones_pendientes_revision'));
    return [tot.length >= 4 && dev.length >= 1, `${tot.length} tipos en BBVA, ${dev.length} gastos con «Cabify» devolvibles, ${rev.length} devoluciones a revisar`];
  });
  await comprobar('Análisis: datos agregados del mes anterior', async () => {
    const v = (await rpc('datos_analisis', { p_mes: mesAnterior.inicio })) as Record<string, unknown> | null;
    return [v !== null && typeof v === 'object' && 'resumen' in v, 'datos_analisis responde con resumen'];
  });
  await comprobar('Configuración: categorías, objetivos y tokens', async () => {
    const c = await get('categorias?select=id&limit=1');
    const o = await get('objetivos?select=id&limit=1');
    const t = await get('tokens_api?select=nombre,revocado');
    return [c.total === ds.categorias.length && o.total === ds.objetivos.length && t.total === 2, `${c.total} categorías, ${o.total} objetivos, ${t.total} tokens`];
  });
  await comprobar('Aislamiento: sin sesión (anon) no se ve nada', async () => {
    const m = await get('movimientos?select=id&limit=1', false);
    return [m.filas.length === 0, `HTTP ${m.status}, ${m.filas.length} filas`];
  });
  return out;
}

// ---------------------------------------------------------------- Acciones

async function main(): Promise<void> {
  const args = leerArgumentos(process.argv.slice(2));
  const final: Final = args.dryRun ? 'rollback' : 'commit';

  switch (args.accion) {
    case 'resumen': {
      console.log(resumen(generarValidado(args.config)));
      console.log('\nDry-run: no se ha escrito nada en ninguna base.');
      return;
    }
    case 'sql':
    case 'sql-eliminar': {
      const sql = args.accion === 'sql' ? sqlSeed(generarValidado(args.config), final) : sqlEliminar(args.config.email, final);
      if (args.salida) {
        writeFileSync(args.salida, sql, 'utf8');
        console.error(`SQL escrito en ${args.salida} (${final.toUpperCase()}).`);
      } else process.stdout.write(sql);
      return;
    }
    case 'local': {
      const ds = generarValidado(args.config);
      const entorno = await entornoLocal();
      if (args.dryRun) {
        if (!(await idUsuario(entorno, args.config.email))) {
          throw new Error('Dry-run: el usuario demo aún no existe en local. Ejecuta primero «local» sin --dry-run.');
        }
      } else {
        const estado = await asegurarUsuarioLocal(entorno, args.config.email);
        console.log(`Usuario demo ${estado === 'creado' ? 'creado' : 'ya existía (contraseña sincronizada con .env.demo)'}.`);
      }
      await psql(entorno, sqlSeed(ds, final));
      console.log(resumen(ds));
      console.log(
        args.dryRun
          ? '\nDry-run: el seed se ha ejecutado y comprobado contra la base local y se ha deshecho (ROLLBACK).'
          : '\nSeed aplicado y comprobado en la base LOCAL. Credenciales: fichero .env.demo (no se muestran aquí).',
      );
      return;
    }
    case 'local-verificar': {
      const ds = generarValidado(args.config);
      const resultados = await verificarLocal(await entornoLocal(), ds);
      for (const r of resultados) console.log(`${r.ok ? '✔' : '✖'} ${r.nombre} — ${r.detalle}`);
      const fallos = resultados.filter((r) => !r.ok).length;
      console.log(fallos === 0 ? `
Todo correcto (${resultados.length} comprobaciones).` : `
${fallos} comprobaciones fallidas.`);
      if (fallos > 0) process.exitCode = 1;
      return;
    }
    case 'local-eliminar': {
      const entorno = await entornoLocal();
      const id = await idUsuario(entorno, args.config.email);
      if (!id) {
        console.log('No hay usuario demo en local: nada que borrar.');
        return;
      }
      await psql(entorno, sqlEliminar(args.config.email, final));
      if (!args.dryRun) {
        const res = await auth(entorno, 'DELETE', `/users/${id}`);
        if (!res.ok) throw new Error(`Datos borrados, pero no el usuario (HTTP ${res.status})`);
        await psql(entorno, `delete from registro_permitidos where lower(email) = lower(${q(args.config.email)});`);
      }
      console.log(args.dryRun ? 'Dry-run: borrado comprobado y deshecho.' : 'Datos y usuario demo borrados de la base LOCAL. .env.demo se conserva.');
      return;
    }
    default: {
      const ayuda = readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0] ?? '';
      console.log(ayuda.replace(/^\/\*\*?|^ \* ?/gm, ''));
    }
  }
}

main().catch((e: unknown) => {
  console.error(`\n✖ ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
});
