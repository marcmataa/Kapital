/**
 * Seed de la cuenta demo (scripts/demo): el SQL generado se aplica sobre todas
 * las migraciones reales y se comprueba con las funciones de Kapital, no con
 * los cálculos del propio generador. Cifras inventadas (datos ficticios).
 */
import type { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { generar, validar, type Configuracion, type Dataset } from '../../scripts/demo/generador.ts';
import { esEmailDemo, sqlEliminar, sqlSeed } from '../../scripts/demo/sql.ts';
import { centimosATexto } from '../../scripts/demo/util.ts';
import { actuarComo, conRol, crearCuenta, crearDb, crearUsuario, todas, una } from './helpers.ts';

const CONFIG: Configuracion = {
  email: 'alex.demo@kapital.test',
  semilla: 'kapital-demo',
  meses: 6,
  movimientos: 500,
  hoy: '2026-11-30',
};

async function crearDemo(db: PGlite, email = CONFIG.email): Promise<string> {
  const id = randomUUID();
  await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, email]);
  return id;
}

/** Ejecuta como el usuario demo con RLS (como la web con su sesión). */
async function comoDemo<T>(db: PGlite, demo: string, fn: () => Promise<T>): Promise<T> {
  await actuarComo(db, demo);
  await db.exec('set role authenticated');
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}

async function contar(db: PGlite, tabla: string, userId: string): Promise<number> {
  const { n } = await una<{ n: number }>(db, `select count(*)::int as n from ${tabla} where user_id = $1`, [userId]);
  return n;
}

describe('Generador de la cuenta demo', () => {
  const ds = generar(CONFIG);

  it('produce un dataset válido con 400–600 movimientos', () => {
    expect(validar(ds)).toEqual([]);
    expect(ds.movimientos.length).toBeGreaterThanOrEqual(400);
    expect(ds.movimientos.length).toBeLessThanOrEqual(600);
  });

  it('es reproducible: misma semilla, mismo SQL; otra semilla, otros datos', () => {
    expect(sqlSeed(generar(CONFIG))).toBe(sqlSeed(ds));
    expect(sqlSeed(generar({ ...CONFIG, semilla: 'otra' }))).not.toBe(sqlSeed(ds));
  });

  it('respeta el número de meses y de movimientos pedidos', () => {
    const corto = generar({ ...CONFIG, meses: 3, movimientos: 200 });
    expect(validar(corto)).toEqual([]);
    expect(corto.meses).toHaveLength(3);
    expect(corto.movimientos.length).toBeGreaterThan(150);
    expect(corto.movimientos.length).toBeLessThan(300);
    const largo = generar({ ...CONFIG, meses: 12, movimientos: 1000 });
    expect(validar(largo)).toEqual([]);
    expect(largo.desde).toBe('2025-12-01');
  });

  it('valida con otras semillas y otras fechas (incluido el día 1 de un mes)', () => {
    for (const [semilla, hoy] of [['a', '2026-12-01'], ['b', '2027-03-15'], ['c', '2026-07-31']] as const) {
      expect(validar(generar({ ...CONFIG, semilla, hoy }))).toEqual([]);
    }
  });

  it('solo acepta emails de dominios reservados, nunca uno real', () => {
    expect(esEmailDemo('alex.demo@kapital.test')).toBe(true);
    expect(esEmailDemo('demo@example.com')).toBe(true);
    expect(esEmailDemo('alguien@gmail.com')).toBe(false);
    expect(() => sqlSeed({ ...ds, config: { ...ds.config, email: 'alguien@gmail.com' } })).toThrow();
  });

  it('rechaza semillas que podrían romper el SQL (acaban en un comentario)', () => {
    expect(() => sqlSeed({ ...ds, config: { ...ds.config, semilla: "x\ndrop table movimientos; --" } })).toThrow();
    expect(() => sqlSeed({ ...ds, config: { ...ds.config, semilla: "o'brien" } })).toThrow();
  });

  it('no usa importes no enteros ni negativos y las fechas no son futuras', () => {
    for (const m of ds.movimientos) {
      expect(Number.isSafeInteger(m.importe) && m.importe > 0).toBe(true);
      expect(m.fecha <= CONFIG.hoy).toBe(true);
    }
  });
});

describe('Seed de la cuenta demo aplicado en la base', () => {
  let db: PGlite;
  let ds: Dataset;
  let demo: string;
  let otro: string;
  let cuentaOtro: string;

  beforeAll(async () => {
    db = await crearDb();
    ds = generar(CONFIG);
    // Un usuario «real» con sus datos: el seed no puede verlos ni tocarlos.
    otro = await crearUsuario(db);
    cuentaOtro = await crearCuenta(db, otro, { nombre: 'BBVA', saldoInicial: '1000.00' });
    await db.query(
      `insert into categorias (user_id, nombre, tipo) values ($1, 'Comida', 'gasto')`,
      [otro],
    );
    await db.query(
      `insert into movimientos (user_id, fecha, concepto, tipo, importe, categoria_id, cuenta_id)
       select $1, '2026-11-02', 'Gasto del otro', 'gasto', 12.34, c.id, $2 from categorias c where c.user_id = $1`,
      [otro, cuentaOtro],
    );
    await actuarComo(db, null);
    demo = await crearDemo(db);
    await db.exec(sqlSeed(ds));
  });

  it('inserta todas las filas, todas del usuario demo', async () => {
    expect(await contar(db, 'movimientos', demo)).toBe(ds.movimientos.length);
    expect(await contar(db, 'cuentas', demo)).toBe(ds.cuentas.length);
    expect(await contar(db, 'categorias', demo)).toBe(ds.categorias.length);
    expect(await contar(db, 'valoraciones', demo)).toBe(ds.valoraciones.length);
    expect(await contar(db, 'objetivos', demo)).toBe(ds.objetivos.length);
    expect(await contar(db, 'tokens_api', demo)).toBe(2);
    const perfil = await una(db, `select idioma, zona_horaria, onboarding_completado from perfiles where user_id = $1`, [demo]);
    expect(perfil).toEqual({ idioma: 'es', zona_horaria: 'Europe/Madrid', onboarding_completado: true });
    const meta = await una<{ nombre: string }>(db, `select raw_user_meta_data ->> 'full_name' as nombre from auth.users where id = $1`, [demo]);
    expect(meta.nombre).toBe('Alex Demo');
  });

  it('el valor de cada cuenta y el patrimonio cuadran con Kapital', async () => {
    await comoDemo(db, demo, async () => {
      for (const c of ds.cuentas) {
        const { v } = await una<{ v: string }>(db, `select valor_cuenta($1, $2)::text as v`, [c.id, CONFIG.hoy]);
        expect(v, c.nombre).toBe(centimosATexto(ds.saldosEsperados[c.clave]));
      }
      const total = Object.values(ds.saldosEsperados).reduce((s, v) => s + v, 0);
      const { p } = await una<{ p: string }>(db, `select patrimonio($1)::text as p`, [CONFIG.hoy]);
      expect(p).toBe(centimosATexto(total));
    });
  });

  // La demo replica a un usuario recién salido del onboarding: 3 bancos y el efectivo,
  // sin pasivos, inversiones, cuentas por cobrar ni cuentas cerradas. Por eso ya no hay
  // saldos negativos (tarjeta) ni a cero (Revolut, MyInvestor): ver scripts/demo/README.md.
  it('solo hay bancos y efectivo, todos abiertos y con saldo positivo en Kapital', async () => {
    expect(ds.cuentas.map((c) => c.clave)).toEqual(['bbva', 'ing', 'tr', 'efectivo']);
    const filas = await todas<{ tipo: string; archivada: boolean; principal: boolean }>(
      db,
      `select tipo::text, archivada, es_principal as principal from cuentas where user_id = $1 order by orden`,
      [demo],
    );
    expect(filas.map((f) => f.tipo)).toEqual(['banco', 'banco', 'banco', 'efectivo']);
    expect(filas.every((f) => !f.archivada)).toBe(true);
    expect(filas.filter((f) => f.principal)).toHaveLength(1);
    await comoDemo(db, demo, async () => {
      for (const c of ds.cuentas) {
        const { v } = await una<{ v: string }>(db, `select valor_cuenta($1, $2)::text as v`, [c.id, CONFIG.hoy]);
        expect(Number(v), c.nombre).toBeGreaterThan(0);
      }
    });
    expect(ds.valoraciones).toHaveLength(0);
  });

  it('tiene exactamente las categorías que crea el onboarding, ninguna archivada', async () => {
    const categorias = (id: string) =>
      todas<{ nombre: string; clave: string | null; tipo: string; color: string; icono: string; orden: number; archivada: boolean }>(
        db,
        `select nombre, clave, tipo::text, color, icono, orden, archivada from categorias where user_id = $1 order by orden`,
        [id],
      );
    // Un usuario nuevo que completa el onboarding real (la función de la base).
    const nuevo = randomUUID();
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [nuevo, `${nuevo}@test.local`]);
    await actuarComo(db, nuevo);
    await conRol(db, 'authenticated', async () => {
      const bancos = [{ entidad: 'bbva', nombre: '', color: null, saldo: '100,00' }];
      await db.query(`select completar_onboarding('es', $1::jsonb, '0')`, [JSON.stringify(bancos)]);
    });
    await actuarComo(db, null);
    const delOnboarding = await categorias(nuevo);
    const delDemo = await categorias(demo);
    expect(delOnboarding).toHaveLength(11);
    expect(delDemo).toEqual(delOnboarding);
    expect(delDemo.every((c) => !c.archivada)).toBe(true);
  });

  it('cada mes tiene su personalidad: viaje con balance negativo, ahorro con el mejor balance', async () => {
    const meses = await comoDemo(db, demo, () =>
      todas<{ mes: string; balance: string; ingresos: string }>(
        db,
        `select to_char(mes, 'YYYY-MM-DD') as mes, balance::text, ingresos::text from resumen_mensual($1, $2) order by mes`,
        [ds.desde, CONFIG.hoy],
      ),
    );
    expect(meses).toHaveLength(6);
    const de = (p: string) => {
      const i = ds.meses.findIndex((m) => m.personalidad === p);
      const fila = meses[i];
      if (!fila) throw new Error(p);
      return Number(fila.balance);
    };
    expect(de('viaje')).toBeLessThan(0);
    expect(de('moderado')).toBeGreaterThan(0);
    expect(de('fiesta')).toBeGreaterThan(0);
    expect(de('fiesta')).toBeLessThan(de('moderado'));
    expect(de('ahorro')).toBe(Math.max(...meses.map((m) => Number(m.balance))));
    // Ingresos distintos cada mes
    expect(new Set(meses.map((m) => m.ingresos)).size).toBe(6);
  });

  it('los traspasos no cuentan como ingreso ni gasto y las devoluciones no son ingresos', async () => {
    const r = await comoDemo(db, demo, () =>
      una<{ ingresos: string; gastos: string; devoluciones: string; ajustes: string }>(
        db,
        `select ingresos::text, gastos::text, devoluciones::text, ajustes::text from resumen_periodo($1, $2)`,
        [ds.desde, CONFIG.hoy],
      ),
    );
    const suma = (t: string) => ds.movimientos.filter((m) => m.tipo === t).reduce((s, m) => s + m.importe, 0);
    expect(r.ingresos).toBe(centimosATexto(suma('ingreso')));
    expect(r.gastos).toBe(centimosATexto(suma('gasto')));
    expect(r.devoluciones).toBe(centimosATexto(suma('devolucion')));
    expect(suma('traspaso')).toBeGreaterThan(0);
    // Patrimonio: los traspasos lo dejan igual (cada uno resta en origen y suma en destino)
    const neto = await comoDemo(db, demo, () =>
      una<{ s: string }>(db, `select coalesce(sum(delta), 0)::text as s from v_efectos e join movimientos m on m.id = e.movimiento_id where m.tipo = 'traspaso'`),
    );
    expect(neto.s).toBe('0.00');
  });

  it('los presupuestos del mes en curso están en estados distintos', async () => {
    const filas = await comoDemo(db, demo, () =>
      todas<{ nombre: string | null; tipo: string; importe: string; actual: string; exceso: string | null }>(
        db,
        `select c.nombre, p.tipo::text, p.importe::text, p.actual::text, p.exceso::text
         from progreso_objetivos($1) p left join categorias c on c.id = p.categoria_id`,
        [CONFIG.hoy],
      ),
    );
    const pct = (n: string) => {
      const f = filas.find((x) => x.nombre === n);
      if (!f) throw new Error(n);
      return Number(f.actual) / Number(f.importe);
    };
    // Ahorro mensual + 5 límites, todos activos. La demo no tiene límites desactivados ni «sin usar
    // (0 %)»: que un objetivo inactivo no sale en el progreso se prueba en inicio-estadisticas.test.ts.
    expect(ds.objetivos).toHaveLength(6);
    expect(ds.objetivos.every((o) => o.activo)).toBe(true);
    expect(filas).toHaveLength(6);
    expect(pct('Ropa')).toBeGreaterThan(0);
    expect(pct('Ropa')).toBeLessThan(0.3);
    expect(pct('Suscripciones')).toBeGreaterThan(0.45);
    expect(pct('Suscripciones')).toBeLessThan(0.55);
    expect(pct('Restaurantes')).toBeGreaterThan(0.85);
    expect(pct('Restaurantes')).toBeLessThan(1);
    expect(pct('Ocio')).toBe(1);
    expect(pct('Deporte')).toBeGreaterThan(1);
    expect(filas.find((f) => f.tipo === 'ahorro_mensual')).toBeDefined();
  });

  it('cubre devoluciones parciales, totales, en grupo y con sobrante como ingreso', async () => {
    const grupos = await todas<{ tipos: string }>(
      db,
      `select string_agg(tipo::text, ',' order by tipo::text) as tipos from movimientos
       where user_id = $1 and grupo_devolucion is not null group by grupo_devolucion order by 1`,
      [demo],
    );
    expect(grupos.map((g) => g.tipos)).toEqual(['devolucion,devolucion,devolucion', 'devolucion,ingreso']);
    const parcial = await una<{ n: number }>(
      db,
      `select count(*)::int as n from movimientos d join movimientos g on g.id = d.devolucion_de
       where d.user_id = $1 and d.importe < g.importe`,
      [demo],
    );
    expect(parcial.n).toBeGreaterThan(0);
    // La demo ya no tiene un gasto «pendiente de reembolso» (el gasto sin devolución se prueba en
    // devoluciones-imputadas.test.ts). Sí tiene gastos sin devolver que el formulario ofrece como
    // devolvibles con todo pendiente: verificarLocal (seed-demo.ts) busca los de Cabify.
    const devolvibles = await comoDemo(db, demo, () =>
      todas<{ importe: string; pendiente: string }>(
        db,
        `select importe::text, pendiente::text from buscar_gastos_devolvibles(p_busqueda => 'Cabify', p_fecha => $1)`,
        [CONFIG.hoy],
      ),
    );
    expect(devolvibles.length).toBeGreaterThan(0);
    expect(devolvibles.every((f) => f.pendiente === f.importe)).toBe(true);
  });

  it('el token activo del atajo no se puede reconstruir: su hash es aleatorio en cada ejecución', async () => {
    const antes = await todas<{ token_hash: string }>(db, `select token_hash from tokens_api where user_id = $1 order by nombre`, [demo]);
    await db.exec(sqlSeed(ds));
    const despues = await todas<{ token_hash: string }>(db, `select token_hash from tokens_api where user_id = $1 order by nombre`, [demo]);
    expect(antes).toHaveLength(2);
    expect(antes[0]?.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(despues[0]?.token_hash).not.toBe(antes[0]?.token_hash);
    expect(sqlSeed(ds)).not.toMatch(/'[0-9a-f]{64}'/); // ningún hash fijo dentro del SQL
  });

  it('el usuario demo no ve los datos del otro usuario y el otro no ve los suyos', async () => {
    const delDemo = await comoDemo(db, demo, () => todas(db, `select id from movimientos where concepto = 'Gasto del otro'`));
    expect(delDemo).toHaveLength(0);
    const delOtro = await comoDemo(db, otro, () => una<{ n: number }>(db, `select count(*)::int as n from movimientos`));
    expect(delOtro.n).toBe(1);
  });

  it('se puede regenerar sin duplicar y sin tocar al otro usuario', async () => {
    await db.exec(sqlSeed(ds));
    await db.exec(sqlSeed(ds));
    expect(await contar(db, 'movimientos', demo)).toBe(ds.movimientos.length);
    expect(await contar(db, 'cuentas', demo)).toBe(ds.cuentas.length);
    expect(await contar(db, 'movimientos', otro)).toBe(1);
    expect(await contar(db, 'cuentas', otro)).toBe(1);
    expect(await contar(db, 'categorias', otro)).toBe(1);
  });

  it('el modo de prueba (ROLLBACK) no deja rastro', async () => {
    const db2 = await crearDb();
    const demo2 = await crearDemo(db2);
    await db2.exec(sqlSeed(ds, 'rollback'));
    expect(await contar(db2, 'movimientos', demo2)).toBe(0);
    expect(await contar(db2, 'cuentas', demo2)).toBe(0);
  });

  it('falla sin tocar nada si el usuario demo no existe', async () => {
    const db2 = await crearDb();
    await expect(db2.exec(sqlSeed(ds))).rejects.toThrow(/No existe el usuario demo/);
  });

  it('eliminar borra solo los datos del demo', async () => {
    const db2 = await crearDb();
    const otro2 = await crearUsuario(db2);
    await crearCuenta(db2, otro2, { nombre: 'Mi banco' });
    await actuarComo(db2, null);
    const demo2 = await crearDemo(db2);
    await db2.exec(sqlSeed(ds));
    await db2.exec(sqlEliminar(CONFIG.email));
    for (const t of ['movimientos', 'cuentas', 'categorias', 'valoraciones', 'objetivos', 'tokens_api']) {
      expect(await contar(db2, t, demo2), t).toBe(0);
    }
    expect(await contar(db2, 'cuentas', otro2)).toBe(1);
    const perfil = await una<{ onboarding_completado: boolean }>(db2, `select onboarding_completado from perfiles where user_id = $1`, [demo2]);
    expect(perfil.onboarding_completado).toBe(false);
  });
});
