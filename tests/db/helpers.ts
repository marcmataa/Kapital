import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const raiz = new URL('../../', import.meta.url);
const leer = (ruta: string) => readFileSync(new URL(ruta, raiz), 'utf8');

const STUB = leer('tests/db/supabase-stub.sql');
export const MIGRACION = leer('supabase/migrations/20261015000000_esquema_inicial.sql');
export const ROLLBACK = leer('supabase/rollback/20261015000000_esquema_inicial.down.sql');
export const MIGRACION_ONBOARDING = leer('supabase/migrations/20261019000000_onboarding_y_analisis.sql');
export const ROLLBACK_ONBOARDING = leer('supabase/rollback/20261019000000_onboarding_y_analisis.down.sql');
export const MIGRACION_CORRECCIONES = leer('supabase/migrations/20261020000000_correcciones.sql');
export const ROLLBACK_CORRECCIONES = leer('supabase/rollback/20261020000000_correcciones.down.sql');
export const MIGRACION_VALORES_CUENTAS = leer('supabase/migrations/20261023000000_valores_cuentas.sql');
export const ROLLBACK_VALORES_CUENTAS = leer('supabase/rollback/20261023000000_valores_cuentas.down.sql');
export const MIGRACION_CATEGORIAS_CLAVE = leer('supabase/migrations/20261023000001_categorias_clave.sql');
export const ROLLBACK_CATEGORIAS_CLAVE = leer('supabase/rollback/20261023000001_categorias_clave.down.sql');
export const MIGRACION_ESTADISTICAS = leer('supabase/migrations/20261023000002_estadisticas.sql');
export const ROLLBACK_ESTADISTICAS = leer('supabase/rollback/20261023000002_estadisticas.down.sql');
export const MIGRACION_CATEGORIAS_CUENTAS_CLAVE = leer('supabase/migrations/20261024000000_categorias_y_cuentas_clave.sql');
export const ROLLBACK_CATEGORIAS_CUENTAS_CLAVE = leer('supabase/rollback/20261024000000_categorias_y_cuentas_clave.down.sql');
export const MIGRACION_MOVIMIENTOS_UX = leer('supabase/migrations/20261024000001_movimientos_ux.sql');
export const ROLLBACK_MOVIMIENTOS_UX = leer('supabase/rollback/20261024000001_movimientos_ux.down.sql');
export const MIGRACION_ANALISIS_CONFIG = leer('supabase/migrations/20261024000002_analisis_config.sql');
export const ROLLBACK_ANALISIS_CONFIG = leer('supabase/rollback/20261024000002_analisis_config.down.sql');
export const MIGRACION_INICIO_ESTADISTICAS = leer('supabase/migrations/20261024000003_inicio_estadisticas.sql');
export const ROLLBACK_INICIO_ESTADISTICAS = leer('supabase/rollback/20261024000003_inicio_estadisticas.down.sql');
export const MIGRACION_COLORES_CATEGORIAS = leer('supabase/migrations/20261027000000_colores_categorias.sql');
export const ROLLBACK_COLORES_CATEGORIAS = leer('supabase/rollback/20261027000000_colores_categorias.down.sql');
export const MIGRACION_ELIMINAR_CATEGORIAS = leer('supabase/migrations/20261102000000_eliminar_categorias.sql');
export const ROLLBACK_ELIMINAR_CATEGORIAS = leer('supabase/rollback/20261102000000_eliminar_categorias.down.sql');
export const MIGRACION_DEVOLUCIONES_VINCULADAS = leer('supabase/migrations/20261102000001_devoluciones_vinculadas.sql');
export const ROLLBACK_DEVOLUCIONES_VINCULADAS = leer('supabase/rollback/20261102000001_devoluciones_vinculadas.down.sql');
export const MIGRACION_DEVOLUCIONES_REVISION = leer('supabase/migrations/20261102000002_devoluciones_revision.sql');
export const ROLLBACK_DEVOLUCIONES_REVISION = leer('supabase/rollback/20261102000002_devoluciones_revision.down.sql');
export const MIGRACION_DEVOLUCIONES_IMPUTADAS = leer('supabase/migrations/20261103000000_devoluciones_imputadas.sql');
export const ROLLBACK_DEVOLUCIONES_IMPUTADAS = leer('supabase/rollback/20261103000000_devoluciones_imputadas.down.sql');
export const MIGRACION_DEVOLUCIONES_VARIOS_GASTOS = leer('supabase/migrations/20261103000001_devoluciones_varios_gastos.sql');
export const ROLLBACK_DEVOLUCIONES_VARIOS_GASTOS = leer('supabase/rollback/20261103000001_devoluciones_varios_gastos.down.sql');
export const MIGRACION_AJUSTE_PASIVOS = leer('supabase/migrations/20261201000000_ajuste_pasivos.sql');
export const ROLLBACK_AJUSTE_PASIVOS = leer('supabase/rollback/20261201000000_ajuste_pasivos.down.sql');
export const MIGRACION_TRAZABILIDAD_DEVOLUCIONES = leer('supabase/migrations/20261201000001_trazabilidad_devoluciones.sql');
export const ROLLBACK_TRAZABILIDAD_DEVOLUCIONES = leer('supabase/rollback/20261201000001_trazabilidad_devoluciones.down.sql');
export const MIGRACION_REALTIME_MOVIMIENTOS = leer('supabase/migrations/20261212000000_realtime_movimientos.sql');
export const ROLLBACK_REALTIME_MOVIMIENTOS = leer('supabase/rollback/20261212000000_realtime_movimientos.down.sql');
export const MIGRACION_FILTRO_VARIOS_TIPOS = leer('supabase/migrations/20261212000001_filtro_varios_tipos.sql');
export const ROLLBACK_FILTRO_VARIOS_TIPOS = leer('supabase/rollback/20261212000001_filtro_varios_tipos.down.sql');
export const MIGRACION_OBJETIVOS_PLAN = leer('supabase/migrations/20261221000000_objetivos_plan.sql');
export const ROLLBACK_OBJETIVOS_PLAN = leer('supabase/rollback/20261221000000_objetivos_plan.down.sql');
export const MIGRACION_BANCOS_REABRIR = leer('supabase/migrations/20261222000000_bancos_reabrir.sql');
export const ROLLBACK_BANCOS_REABRIR = leer('supabase/rollback/20261222000000_bancos_reabrir.down.sql');
export const MIGRACION_BANCOS_CATALOGO = leer('supabase/migrations/20261223000000_bancos_catalogo.sql');
export const ROLLBACK_BANCOS_CATALOGO = leer('supabase/rollback/20261223000000_bancos_catalogo.down.sql');
/** Todas las migraciones, en orden de aplicación. */
export const MIGRACIONES = [
  MIGRACION,
  MIGRACION_ONBOARDING,
  MIGRACION_CORRECCIONES,
  MIGRACION_VALORES_CUENTAS,
  MIGRACION_CATEGORIAS_CLAVE,
  MIGRACION_ESTADISTICAS,
  MIGRACION_CATEGORIAS_CUENTAS_CLAVE,
  MIGRACION_MOVIMIENTOS_UX,
  MIGRACION_ANALISIS_CONFIG,
  MIGRACION_INICIO_ESTADISTICAS,
  MIGRACION_COLORES_CATEGORIAS,
  MIGRACION_ELIMINAR_CATEGORIAS,
  MIGRACION_DEVOLUCIONES_VINCULADAS,
  MIGRACION_DEVOLUCIONES_REVISION,
  MIGRACION_DEVOLUCIONES_IMPUTADAS,
  MIGRACION_DEVOLUCIONES_VARIOS_GASTOS,
  MIGRACION_AJUSTE_PASIVOS,
  MIGRACION_TRAZABILIDAD_DEVOLUCIONES,
  MIGRACION_REALTIME_MOVIMIENTOS,
  MIGRACION_FILTRO_VARIOS_TIPOS,
  MIGRACION_OBJETIVOS_PLAN,
  MIGRACION_BANCOS_REABRIR,
  MIGRACION_BANCOS_CATALOGO,
];
/** Todos los rollbacks, en orden inverso. */
export const ROLLBACKS = [
  ROLLBACK_BANCOS_CATALOGO,
  ROLLBACK_BANCOS_REABRIR,
  ROLLBACK_OBJETIVOS_PLAN,
  ROLLBACK_FILTRO_VARIOS_TIPOS,
  ROLLBACK_REALTIME_MOVIMIENTOS,
  ROLLBACK_TRAZABILIDAD_DEVOLUCIONES,
  ROLLBACK_AJUSTE_PASIVOS,
  ROLLBACK_DEVOLUCIONES_VARIOS_GASTOS,
  ROLLBACK_DEVOLUCIONES_IMPUTADAS,
  ROLLBACK_DEVOLUCIONES_REVISION,
  ROLLBACK_DEVOLUCIONES_VINCULADAS,
  ROLLBACK_ELIMINAR_CATEGORIAS,
  ROLLBACK_COLORES_CATEGORIAS,
  ROLLBACK_INICIO_ESTADISTICAS,
  ROLLBACK_ANALISIS_CONFIG,
  ROLLBACK_MOVIMIENTOS_UX,
  ROLLBACK_CATEGORIAS_CUENTAS_CLAVE,
  ROLLBACK_ESTADISTICAS,
  ROLLBACK_CATEGORIAS_CLAVE,
  ROLLBACK_VALORES_CUENTAS,
  ROLLBACK_CORRECCIONES,
  ROLLBACK_ONBOARDING,
  ROLLBACK,
];

/** Categorías por defecto de un usuario nuevo (onboarding / preparar_usuario), por `orden`. */
export const CATEGORIAS_POR_DEFECTO = [
  { nombre: 'Restaurantes', clave: 'restaurantes' },
  { nombre: 'Ocio', clave: 'ocio' },
  { nombre: 'Transporte', clave: 'transporte' },
  { nombre: 'Suscripciones', clave: 'suscripciones' },
  { nombre: 'Supermercado', clave: 'supermercado' },
  { nombre: 'Deporte', clave: 'deporte' },
  { nombre: 'Ropa', clave: 'ropa' },
  { nombre: 'Otros gastos', clave: 'otros_gastos' },
  { nombre: 'Nómina', clave: 'nomina' },
  { nombre: 'Otros ingresos', clave: 'otros_ingresos' },
  { nombre: 'Rendimientos', clave: 'rendimientos' },
];

/** Claves de las categorías que elimina 20261102000000_eliminar_categorias.sql. */
export const CLAVES_ELIMINADAS = ['hogar', 'salud', 'cuidado_personal', 'regalos'];

/**
 * Categorías por defecto entre 20261024000000_categorias_y_cuentas_clave.sql y
 * 20261102000000_eliminar_categorias.sql, para los tests de esas migraciones.
 */
export const CATEGORIAS_POR_DEFECTO_ANTERIORES = [
  { nombre: 'Restaurantes', clave: 'restaurantes' },
  { nombre: 'Ocio', clave: 'ocio' },
  { nombre: 'Transporte', clave: 'transporte' },
  { nombre: 'Suscripciones', clave: 'suscripciones' },
  { nombre: 'Supermercado', clave: 'supermercado' },
  { nombre: 'Hogar', clave: 'hogar' },
  { nombre: 'Salud', clave: 'salud' },
  { nombre: 'Deporte', clave: 'deporte' },
  { nombre: 'Cuidado personal', clave: 'cuidado_personal' },
  { nombre: 'Ropa', clave: 'ropa' },
  { nombre: 'Regalos', clave: 'regalos' },
  { nombre: 'Otros gastos', clave: 'otros_gastos' },
  { nombre: 'Nómina', clave: 'nomina' },
  { nombre: 'Otros ingresos', clave: 'otros_ingresos' },
  { nombre: 'Rendimientos', clave: 'rendimientos' },
];

export type TipoMovimiento = 'gasto' | 'ingreso' | 'devolucion' | 'traspaso' | 'ajuste';
export type TipoCuenta = 'banco' | 'efectivo' | 'inversion' | 'pasivo' | 'por_cobrar';
type Fila = Record<string, unknown>;

/**
 * Base nueva: simulación mínima de Supabase + todas las migraciones reales.
 * El registro se abre para que los tests puedan crear usuarios; los tests del
 * registro restringido usan `{ registroAbierto: false }`. `hasta` aplica solo
 * las n primeras migraciones (para probar datos anteriores a una migración).
 */
export async function crearDb(o: { registroAbierto?: boolean; hasta?: number } = {}): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(STUB);
  for (const m of MIGRACIONES.slice(0, o.hasta ?? MIGRACIONES.length)) await db.exec(m);
  if (o.registroAbierto ?? true) await db.exec('update registro_config set abierto = true');
  return db;
}

/** Primera fila de una consulta parametrizada. Los importes se piden como ::text para compararlos exactos. */
export async function una<T extends Fila = Fila>(db: PGlite, sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  const fila = rows[0];
  if (!fila) throw new Error(`Sin filas: ${sql}`);
  return fila;
}

export async function todas<T extends Fila = Fila>(db: PGlite, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}

/** Simula la sesión de Supabase: auth.uid() devuelve este usuario. */
export async function actuarComo(db: PGlite, userId: string | null): Promise<void> {
  await db.query(
    `select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', '', false)`,
    [userId ?? ''],
  );
}

/** Usuario nuevo; el trigger de auth.users le crea el perfil (Europe/Madrid). Cada test usa el suyo. */
export async function crearUsuario(db: PGlite): Promise<string> {
  const id = randomUUID();
  await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@test.local`]);
  await actuarComo(db, id);
  return id;
}

export async function crearCuenta(
  db: PGlite,
  userId: string,
  o: { nombre: string; tipo?: TipoCuenta; saldoInicial?: string; fechaInicial?: string; principal?: boolean },
): Promise<string> {
  const fila = await una<{ id: string }>(
    db,
    `insert into cuentas (user_id, nombre, tipo, saldo_inicial, fecha_inicial, es_principal)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [userId, o.nombre, o.tipo ?? 'banco', o.saldoInicial ?? '0', o.fechaInicial ?? '2026-01-01', o.principal ?? false],
  );
  return fila.id;
}

export async function crearCategoria(db: PGlite, userId: string, nombre: string, tipo: 'gasto' | 'ingreso'): Promise<string> {
  const fila = await una<{ id: string }>(
    db,
    `insert into categorias (user_id, nombre, tipo) values ($1, $2, $3) returning id`,
    [userId, nombre, tipo],
  );
  return fila.id;
}

export interface NuevoMovimiento {
  tipo: TipoMovimiento;
  importe: string;
  fecha: string;
  cuenta: string;
  destino?: string;
  categoria?: string;
  sentido?: 'suma' | 'resta';
  devolucionDe?: string;
  metodo?: string;
  /** Por defecto, «<tipo> de prueba». */
  concepto?: string;
}

/**
 * Inserta un movimiento como superusuario. Una devolución SIN `devolucionDe` se guarda como
 * devolución antigua (anterior a 20261102000001_devoluciones_vinculadas, que exige el vínculo
 * en toda devolución nueva): se desactiva solo el trigger del vínculo durante el insert. Así
 * los casos de cálculo que no dependen del vínculo siguen probando datos que existen de verdad.
 * Para probar el rechazo, usar un insert directo.
 */
export async function mov(db: PGlite, userId: string, m: NuevoMovimiento): Promise<string> {
  if (m.tipo === 'devolucion' && m.devolucionDe === undefined) return devolucionAntigua(db, userId, m);
  return insertarMovimiento(db, userId, m);
}

/** Devolución sin vínculo como las registradas antes del 02/11/2026 (siguen existiendo y sumando). */
export async function devolucionAntigua(db: PGlite, userId: string, m: NuevoMovimiento): Promise<string> {
  const { rows } = await db.query(
    `select 1 from pg_trigger where tgname = 'movimientos_devolucion' and tgrelid = 'movimientos'::regclass`,
  );
  if (rows.length === 0) return insertarMovimiento(db, userId, m);
  await db.exec('alter table movimientos disable trigger movimientos_devolucion');
  try {
    return await insertarMovimiento(db, userId, m);
  } finally {
    await db.exec('alter table movimientos enable trigger movimientos_devolucion');
  }
}

async function insertarMovimiento(db: PGlite, userId: string, m: NuevoMovimiento): Promise<string> {
  const fila = await una<{ id: string }>(
    db,
    `insert into movimientos (user_id, tipo, importe, fecha, cuenta_id, cuenta_destino_id, categoria_id,
                              sentido, devolucion_de, metodo, concepto)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
    [userId, m.tipo, m.importe, m.fecha, m.cuenta, m.destino ?? null, m.categoria ?? null,
     m.sentido ?? null, m.devolucionDe ?? null, m.metodo ?? null, m.concepto ?? `${m.tipo} de prueba`],
  );
  return fila.id;
}

/** Valoración de una cuenta de inversión; otra el mismo día la sustituye. */
export async function valorar(db: PGlite, userId: string, cuenta: string, fecha: string, valor: string): Promise<void> {
  await db.query(
    `insert into valoraciones (user_id, cuenta_id, fecha, valor) values ($1, $2, $3, $4)
     on conflict (cuenta_id, fecha) do update set valor = excluded.valor`,
    [userId, cuenta, fecha, valor],
  );
}

export async function valorCuenta(db: PGlite, cuenta: string, fecha: string): Promise<string | null> {
  return (await una<{ v: string | null }>(db, `select valor_cuenta($1, $2)::text as v`, [cuenta, fecha])).v;
}

export async function patrimonio(db: PGlite, fecha: string): Promise<string | null> {
  return (await una<{ v: string | null }>(db, `select patrimonio($1)::text as v`, [fecha])).v;
}

export type Resumen = {
  ingresos: string; gastos: string; devoluciones: string; gastos_netos: string;
  balance: string; ahorro_pct: string | null; ahorro_1d: string | null; ajustes: string;
};

/** Balance de un periodo. `ahorro_1d` es el porcentaje redondeado a 1 decimal, como se muestra. */
export async function resumen(db: PGlite, desde: string, hasta: string): Promise<Resumen> {
  return una<Resumen>(
    db,
    `select ingresos::text, gastos::text, devoluciones::text, gastos_netos::text, balance::text,
            ahorro_pct::text, round(ahorro_pct, 1)::text as ahorro_1d, ajustes::text
     from resumen_periodo($1, $2)`,
    [desde, hasta],
  );
}

/** Ejecuta `fn` con un rol de Supabase (anon / authenticated), como lo haría PostgREST. */
export async function conRol<T>(
  db: PGlite, rol: 'anon' | 'authenticated' | 'service_role', fn: () => Promise<T>,
): Promise<T> {
  const roles = { anon: 'anon', authenticated: 'authenticated', service_role: 'service_role' } as const;
  await db.exec(`set role ${roles[rol]}`);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}
