/**
 * Migración 20261201000000_ajuste_pasivos.sql (S3-01): en un pasivo, el ajuste por saldo real
 * distingue «lo que debes» de «saldo a favor». Una tarjeta a −52,51 con una deuda declarada de
 * 52,51 cuadra (antes se leía +52,51 y creaba un ajuste de 105,02). Las demás cuentas no cambian:
 * se comparan contra las funciones de antes de la migración. Datos inventados.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  MIGRACIONES, MIGRACION_AJUSTE_PASIVOS, ROLLBACK_AJUSTE_PASIVOS, actuarComo, conRol, crearCuenta, crearDb, crearUsuario,
  todas, una, valorCuenta,
} from './helpers.js';

let db: PGlite;
/** La misma base sin esta migración: las funciones de antes, para comparar. */
let antes: PGlite;
let u: string;
let tarjeta: string;
let banco: string;

beforeAll(async () => {
  db = await crearDb();
  antes = await crearDb({ hasta: MIGRACIONES.indexOf(MIGRACION_AJUSTE_PASIVOS) });
});
afterAll(async () => {
  await db.close();
  await antes.close();
});

async function como<T = Record<string, unknown>>(base: PGlite, user: string, sql: string, params: unknown[] = []): Promise<T[]> {
  await actuarComo(base, user);
  return conRol(base, 'authenticated', async () => (await base.query<T>(sql, params)).rows);
}

/** Día fijo de las pruebas (no depende del reloj): ajustes y valores se calculan a esta fecha. */
const DIA = '2026-11-30';
function hoy(_base: PGlite): Promise<string> {
  return Promise.resolve(DIA);
}

async function patrimonioHoy(base: PGlite, user: string): Promise<string> {
  const [f] = await como<{ p: string }>(base, user, `select patrimonio($1)::text as p`, [DIA]);
  return f?.p ?? '';
}

async function ajustes(base: PGlite, cuenta: string): Promise<number> {
  return (await una<{ n: number }>(base, `select count(*)::int as n from movimientos where cuenta_id = $1 and tipo = 'ajuste'`, [cuenta])).n;
}

/** Banco con 1.000 € y tarjeta de crédito que debe 52,51 €: patrimonio 947,49 €. */
async function preparar(base: PGlite): Promise<{ user: string; tarjeta: string; banco: string }> {
  const user = await crearUsuario(base);
  const b = await crearCuenta(base, user, { nombre: 'Banco', saldoInicial: '1000.00', principal: true });
  const t = await crearCuenta(base, user, { nombre: 'Tarjeta', tipo: 'pasivo', saldoInicial: '52.51' });
  return { user, tarjeta: t, banco: b };
}

beforeEach(async () => {
  ({ user: u, tarjeta, banco } = await preparar(db));
});

describe('ajuste por saldo real en un pasivo', () => {
  it('la tarjeta vale −52,51 y el patrimonio 947,49', async () => {
    expect(await valorCuenta(db, tarjeta, await hoy(db))).toBe('-52.51');
    expect(await patrimonioHoy(db, u)).toBe('947.49');
  });

  it('antes (bug S3-01): escribir 52,51 en la tarjeta daba un ajuste de 105,02 que sumaba', async () => {
    const viejo = await preparar(antes);
    expect(await como(antes, viejo.user, `select saldo_app::text, saldo_real::text, diferencia::text, sentido from calcular_ajuste($1, '52,51', p_fecha => '2026-11-30')`, [viejo.tarjeta]))
      .toEqual([{ saldo_app: '-52.51', saldo_real: '52.51', diferencia: '105.02', sentido: 'suma' }]);
  });

  it('coincidencia: una deuda de 52,51 sobre −52,51 → diferencia 0, id NULL y ningún ajuste', async () => {
    expect(await como(db, u, `select saldo_app::text, saldo_real::text, diferencia::text, sentido from calcular_ajuste($1, '52,51', p_fecha => '2026-11-30', p_tipo_saldo => 'deuda')`, [tarjeta]))
      .toEqual([{ saldo_app: '-52.51', saldo_real: '-52.51', diferencia: '0.00', sentido: null }]);
    const n = await ajustes(db, tarjeta);
    expect(await como(db, u, `select id, diferencia::text, saldo_anterior::text, saldo_final::text from crear_ajuste($1, '52,51', 'Extracto', p_fecha => '2026-11-30', p_tipo_saldo => 'deuda')`, [tarjeta]))
      .toEqual([{ id: null, diferencia: '0.00', saldo_anterior: '-52.51', saldo_final: '-52.51' }]);
    expect(await ajustes(db, tarjeta)).toBe(n);
    expect(await patrimonioHoy(db, u)).toBe('947.49');
  });

  it('llamadas existentes (sin p_tipo_saldo) sobre un pasivo: «52,51» y «-52,51» son una deuda de 52,51', async () => {
    expect(await como(db, u, `select saldo_real::text, diferencia::text from calcular_ajuste($1, '52,51', p_fecha => '2026-11-30')`, [tarjeta]))
      .toEqual([{ saldo_real: '-52.51', diferencia: '0.00' }]);
    expect(await como(db, u, `select saldo_real::text, diferencia::text from calcular_ajuste($1, '-52,51', p_fecha => '2026-11-30')`, [tarjeta]))
      .toEqual([{ saldo_real: '-52.51', diferencia: '0.00' }]);
    expect(await como(db, u, `select id, diferencia::text from crear_ajuste($1, '52,51', 'Extracto', 'Ajuste de saldo', '2026-11-30')`, [tarjeta]))
      .toEqual([{ id: null, diferencia: '0.00' }]);
  });

  it('deuda distinta: 60,00 sobre −52,51 → ajuste de 7,49 que resta; la tarjeta queda en −60,00', async () => {
    expect(await como(db, u, `select diferencia::text, sentido from calcular_ajuste($1, '60', p_fecha => '2026-11-30', p_tipo_saldo => 'deuda')`, [tarjeta]))
      .toEqual([{ diferencia: '7.49', sentido: 'resta' }]);
    const [r] = await como<{ id: string | null }>(db, u,
      `select id, diferencia::text, sentido, saldo_anterior::text, saldo_final::text from crear_ajuste($1, '60,00', 'Intereses', p_fecha => '2026-11-30', p_tipo_saldo => 'deuda')`, [tarjeta]);
    expect(r).toMatchObject({ diferencia: '7.49', sentido: 'resta', saldo_anterior: '-52.51', saldo_final: '-60.00' });
    expect(r?.id).not.toBeNull();
    expect(await valorCuenta(db, tarjeta, await hoy(db))).toBe('-60.00');
    expect(await patrimonioHoy(db, u)).toBe('940.00');
  });

  it('saldo a favor: 52,51 a favor sobre −52,51 → ajuste de 105,02 que suma; la tarjeta queda en +52,51', async () => {
    expect(await como(db, u, `select saldo_app::text, saldo_real::text, diferencia::text, sentido from calcular_ajuste($1, '52,51', p_fecha => '2026-11-30', p_tipo_saldo => 'a_favor')`, [tarjeta]))
      .toEqual([{ saldo_app: '-52.51', saldo_real: '52.51', diferencia: '105.02', sentido: 'suma' }]);
    const [r] = await como(db, u,
      `select diferencia::text, sentido, saldo_anterior::text, saldo_final::text from crear_ajuste($1, '52,51', 'Abono del comercio', p_fecha => '2026-11-30', p_tipo_saldo => 'a_favor')`, [tarjeta]);
    expect(r).toEqual({ diferencia: '105.02', sentido: 'suma', saldo_anterior: '-52.51', saldo_final: '52.51' });
    expect(await valorCuenta(db, tarjeta, await hoy(db))).toBe('52.51');
    expect(await patrimonioHoy(db, u)).toBe('1052.51');
  });

  it('con p_tipo_saldo el signo del texto no cuenta: la naturaleza la da el parámetro', async () => {
    expect(await como(db, u, `select saldo_real::text from calcular_ajuste($1, '-52,51', p_fecha => '2026-11-30', p_tipo_saldo => 'a_favor')`, [tarjeta]))
      .toEqual([{ saldo_real: '52.51' }]);
    expect(await como(db, u, `select saldo_real::text from calcular_ajuste($1, '-60', p_fecha => '2026-11-30', p_tipo_saldo => 'deuda')`, [tarjeta]))
      .toEqual([{ saldo_real: '-60.00' }]);
  });

  it('reintento: repetir la misma declaración tras confirmar da 0 y no crea un segundo ajuste', async () => {
    await como(db, u, `select * from crear_ajuste($1, '52,51', 'Abono', p_fecha => '2026-11-30', p_tipo_saldo => 'a_favor')`, [tarjeta]);
    expect(await ajustes(db, tarjeta)).toBe(1);
    expect(await como(db, u, `select id, diferencia::text from crear_ajuste($1, '52,51', 'Abono', p_fecha => '2026-11-30', p_tipo_saldo => 'a_favor')`, [tarjeta]))
      .toEqual([{ id: null, diferencia: '0.00' }]);
    expect(await ajustes(db, tarjeta)).toBe(1);

    await como(db, u, `select * from crear_ajuste($1, '60', 'Intereses', p_fecha => '2026-11-30', p_tipo_saldo => 'deuda')`, [tarjeta]);
    expect(await como(db, u, `select id, diferencia::text from crear_ajuste($1, '60', 'Intereses', p_fecha => '2026-11-30', p_tipo_saldo => 'deuda')`, [tarjeta]))
      .toEqual([{ id: null, diferencia: '0.00' }]);
    expect(await ajustes(db, tarjeta)).toBe(2);
  });

  it('un p_tipo_saldo desconocido, o en una cuenta que no es pasivo, se rechaza con código', async () => {
    await expect(como(db, u, `select * from calcular_ajuste($1, '10', p_fecha => '2026-11-30', p_tipo_saldo => 'credito')`, [tarjeta])).rejects.toThrow('tipo_saldo_no_valido');
    await expect(como(db, u, `select * from calcular_ajuste($1, '10', p_fecha => '2026-11-30', p_tipo_saldo => 'deuda')`, [banco])).rejects.toThrow('tipo_saldo_no_valido');
    await expect(como(db, u, `select * from crear_ajuste($1, '10', 'x', p_fecha => '2026-11-30', p_tipo_saldo => 'a_favor')`, [banco])).rejects.toThrow('tipo_saldo_no_valido');
    expect(await ajustes(db, banco)).toBe(0);
  });
});

describe('las cuentas que no son pasivos dan lo mismo que antes (regresión)', () => {
  const casos: { tipo: 'banco' | 'efectivo' | 'por_cobrar'; inicial: string; textos: string[] }[] = [
    // 37,45 de más, de menos, cuadra y descubierto.
    { tipo: 'banco', inicial: '1000.00', textos: ['1.037,45', '962,55', '1000', '-20,00', '-1.037,45'] },
    { tipo: 'efectivo', inicial: '50.00', textos: ['87,45', '12,55', '50'] },
    // Por cobrar: lo pendiente de cobrar, con su signo como un banco (comportamiento actual).
    { tipo: 'por_cobrar', inicial: '60.00', textos: ['60', '22,55', '0', '-10'] },
  ];

  for (const caso of casos) {
    it(`${caso.tipo}: calcular_ajuste y crear_ajuste dan las mismas cifras`, async () => {
      const nueva = await crearCuenta(db, u, { nombre: caso.tipo, tipo: caso.tipo, saldoInicial: caso.inicial });
      const viejo = await preparar(antes);
      const vieja = await crearCuenta(antes, viejo.user, { nombre: caso.tipo, tipo: caso.tipo, saldoInicial: caso.inicial });
      const consulta = `select saldo_app::text, saldo_real::text, diferencia::text, sentido from calcular_ajuste($1, $2, p_fecha => '2026-11-30')`;
      for (const texto of caso.textos) {
        const ahora = await como(db, u, consulta, [nueva, texto]);
        expect(ahora, texto).toEqual(await como(antes, viejo.user, consulta, [vieja, texto]));
      }
      const crear = `select diferencia::text, sentido from crear_ajuste($1, $2, 'Extracto', p_fecha => '2026-11-30')`;
      const texto = caso.textos[1] ?? '0';
      expect(await como(db, u, crear, [nueva, texto])).toEqual(await como(antes, viejo.user, crear, [vieja, texto]));
      expect(await valorCuenta(db, nueva, await hoy(db))).toBe(await valorCuenta(antes, vieja, await hoy(antes)));
    });
  }

  it('banco con 37,45 de más y de menos: cifras exactas', async () => {
    expect(await como(db, u, `select diferencia::text, sentido from calcular_ajuste($1, '1.037,45', p_fecha => '2026-11-30')`, [banco]))
      .toEqual([{ diferencia: '37.45', sentido: 'suma' }]);
    expect(await como(db, u, `select diferencia::text, sentido from calcular_ajuste($1, '962,55', p_fecha => '2026-11-30')`, [banco]))
      .toEqual([{ diferencia: '37.45', sentido: 'resta' }]);
    expect(await como(db, u, `select diferencia::text, sentido from calcular_ajuste($1, '-20,00', p_fecha => '2026-11-30')`, [banco]))
      .toEqual([{ diferencia: '1020.00', sentido: 'resta' }]);
  });
});

describe('seguridad y rollback', () => {
  it('son security invoker y anon no las ejecuta', async () => {
    const fns = await todas<{ fn: string; definer: boolean }>(db,
      `select proname as fn, prosecdef as definer from pg_proc where pronamespace = 'public'::regnamespace
         and proname in ('calcular_ajuste', 'crear_ajuste') order by proname`);
    expect(fns).toEqual([{ fn: 'calcular_ajuste', definer: false }, { fn: 'crear_ajuste', definer: false }]);
    await expect(conRol(db, 'anon', () => db.query(`select * from calcular_ajuste(gen_random_uuid(), '1')`))).rejects.toThrow(/permission denied/);
    await expect(conRol(db, 'anon', () => db.query(`select * from crear_ajuste(gen_random_uuid(), '1', 'x', p_tipo_saldo => 'deuda')`))).rejects.toThrow(/permission denied/);
  });

  it('el down devuelve las firmas de antes y la migración se puede volver a aplicar', async () => {
    const limpia = await crearDb();
    try {
      await limpia.exec(ROLLBACK_AJUSTE_PASIVOS);
      const firmas = await todas<{ fn: string; n: number }>(limpia,
        `select proname as fn, pronargs::int as n from pg_proc where pronamespace = 'public'::regnamespace
           and proname in ('calcular_ajuste', 'crear_ajuste') order by proname`);
      expect(firmas).toEqual([{ fn: 'calcular_ajuste', n: 3 }, { fn: 'crear_ajuste', n: 5 }]);
      await limpia.exec(MIGRACION_AJUSTE_PASIVOS);
      const nuevas = await todas<{ fn: string; n: number }>(limpia,
        `select proname as fn, pronargs::int as n from pg_proc where pronamespace = 'public'::regnamespace
           and proname in ('calcular_ajuste', 'crear_ajuste') order by proname`);
      expect(nuevas).toEqual([{ fn: 'calcular_ajuste', n: 4 }, { fn: 'crear_ajuste', n: 6 }]);
    } finally {
      await limpia.close();
    }
  });
});
