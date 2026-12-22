/**
 * 20261212000001_filtro_varios_tipos.sql: las funciones de la lista aceptan varios tipos
 * a la vez (p_tipos), sin cambiar ningún cálculo ni las llamadas de antes. Datos inventados.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  MIGRACIONES, MIGRACION_FILTRO_VARIOS_TIPOS, ROLLBACK_FILTRO_VARIOS_TIPOS, actuarComo, conRol, crearCategoria, crearCuenta, crearDb,
  crearUsuario, mov, todas, una,
} from './helpers.js';

let db: PGlite;
let u: string;

beforeAll(async () => { db = await crearDb(); });
afterAll(async () => { await db.close(); });

async function comoUsuario<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  await actuarComo(db, u);
  return conRol(db, 'authenticated', async () => (await db.query<T>(sql, params)).rows);
}

beforeEach(async () => {
  u = await crearUsuario(db);
  const banco = await crearCuenta(db, u, { nombre: 'Banco', saldoInicial: '1000.00', principal: true });
  const caja = await crearCuenta(db, u, { nombre: 'Caja', tipo: 'efectivo', saldoInicial: '0.00' });
  const ocio = await crearCategoria(db, u, 'Ocio', 'gasto');
  const nomina = await crearCategoria(db, u, 'Nómina', 'ingreso');
  const cine = await mov(db, u, { tipo: 'gasto', importe: '30.00', fecha: '2026-11-03', cuenta: banco, categoria: ocio, concepto: 'Cine' });
  await mov(db, u, { tipo: 'gasto', importe: '0.10', fecha: '2026-11-03', cuenta: banco, categoria: ocio, concepto: 'Chicle' });
  await mov(db, u, { tipo: 'devolucion', importe: '10.00', fecha: '2026-11-04', cuenta: banco, categoria: ocio, devolucionDe: cine, concepto: 'Bizum cine' });
  await mov(db, u, { tipo: 'ingreso', importe: '1200.00', fecha: '2026-11-05', cuenta: banco, categoria: nomina, concepto: 'Nómina' });
  await mov(db, u, { tipo: 'traspaso', importe: '50.00', fecha: '2026-11-05', cuenta: banco, destino: caja, concepto: 'Cajero' });
});

const TRAMO = `p_desde => '2026-11-01', p_hasta => '2026-11-30'`;

describe('p_tipos: varios tipos a la vez', () => {
  it('la lista devuelve solo los tipos marcados', async () => {
    const filas = await comoUsuario<{ tipo: string }>(
      `select tipo::text from movimientos_filtrados(${TRAMO}, p_tipos => array['gasto', 'devolucion']::tipo_movimiento[]) order by tipo, importe`,
    );
    expect(filas.map((f) => f.tipo)).toEqual(['devolucion', 'gasto', 'gasto']);
  });

  it('NULL o vacío = sin filtro de tipo (lo mismo que antes)', async () => {
    const todos = await comoUsuario(`select count(*)::int as n from movimientos_filtrados(${TRAMO})`);
    expect(await comoUsuario(`select count(*)::int as n from movimientos_filtrados(${TRAMO}, p_tipos => '{}')`)).toEqual(todos);
    expect(todos).toEqual([{ n: 5 }]);
  });

  it('resumen y entradas/salidas con gastos + devoluciones: los mismos cálculos, sin el ingreso', async () => {
    const [r] = await comoUsuario(
      `select n, gastos::text, devoluciones::text, gastos_netos::text, ingresos::text
       from resumen_filtro(${TRAMO}, p_tipos => array['gasto', 'devolucion']::tipo_movimiento[])`,
    );
    // 30,00 + 0,10 − 10,00 = 20,10, exacto.
    expect(r).toEqual({ n: 3, gastos: '30.10', devoluciones: '10.00', gastos_netos: '20.10', ingresos: '0.00' });
    const [d] = await comoUsuario(
      `select entradas::text, salidas::text, neto::text
       from entradas_salidas_filtro(${TRAMO}, p_tipos => array['gasto', 'devolucion']::tipo_movimiento[])`,
    );
    expect(d).toEqual({ entradas: '10.00', salidas: '30.10', neto: '-20.10' });
  });

  it('subtotales por día solo con los tipos marcados (el traspaso no cuenta en el balance)', async () => {
    const filas = await comoUsuario(
      `select fecha::text, n, balance::text from subtotales_por_dia(${TRAMO}, p_tipos => array['ingreso', 'traspaso']::tipo_movimiento[])`,
    );
    expect(filas).toEqual([{ fecha: '2026-11-05', n: 2, balance: '1200.00' }]);
  });

  it('las llamadas de antes (un solo tipo, 7 argumentos) siguen dando lo mismo', async () => {
    const porNombre = await comoUsuario(`select gastos_netos::text from resumen_filtro(${TRAMO}, p_tipo => 'gasto')`);
    const porPosicion = await comoUsuario(
      `select gastos_netos::text from resumen_filtro(null, 'gasto', '2026-11-01', '2026-11-30', null, null, null)`,
    );
    expect(porNombre).toEqual([{ gastos_netos: '30.10' }]);
    expect(porPosicion).toEqual(porNombre);
    // totales_por_tipo no cambia y sigue resolviendo.
    expect(await comoUsuario(`select tipo::text, n from totales_por_tipo(${TRAMO}) order by tipo`)).toHaveLength(4);
  });
});

describe('seguridad', () => {
  it('solo authenticated las ejecuta; anon no; ninguna es security definer', async () => {
    for (const fn of ['movimientos_filtrados', 'subtotales_por_dia', 'resumen_filtro', 'entradas_salidas_filtro']) {
      const firma = `${fn}(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid, tipo_movimiento[])`;
      const p = await una<{ anon: boolean; auth: boolean; definer: boolean }>(
        db,
        `select has_function_privilege('anon', $1::regprocedure, 'execute') as anon,
                has_function_privilege('authenticated', $1::regprocedure, 'execute') as auth,
                (select prosecdef from pg_proc where oid = $1::regprocedure) as definer`,
        [firma],
      );
      expect(p, fn).toEqual({ anon: false, auth: true, definer: false });
    }
  });

  it('nunca devuelve movimientos de otro usuario', async () => {
    const mio = u;
    const otro = await crearUsuario(db);
    u = otro;
    expect(await comoUsuario(`select * from movimientos_filtrados(p_tipos => array['gasto']::tipo_movimiento[])`)).toEqual([]);
    u = mio;
  });
});

describe('orden', () => {
  it('está registrada en orden (justo antes de 20261221000000_objetivos_plan)', () => {
    expect(MIGRACIONES.at(-2)).toBe(MIGRACION_FILTRO_VARIOS_TIPOS);
  });
});

describe('rollback', () => {
  it('el down vuelve a la firma de 7 argumentos sin tocar datos y la migración se puede volver a aplicar', async () => {
    const limpia = await crearDb();
    try {
      const firmas = () =>
        todas<{ fn: string; n: number }>(
          limpia,
          `select proname as fn, pronargs::int as n from pg_proc where pronamespace = 'public'::regnamespace
             and proname in ('movimientos_filtrados', 'subtotales_por_dia', 'resumen_filtro', 'entradas_salidas_filtro')
           order by 1`,
        );
      await limpia.exec(ROLLBACK_FILTRO_VARIOS_TIPOS);
      expect((await firmas()).map((f) => f.n)).toEqual([7, 7, 7, 7]);
      const anon = await todas(
        limpia,
        `select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
           and p.proname in ('movimientos_filtrados', 'subtotales_por_dia', 'resumen_filtro', 'entradas_salidas_filtro')
           and has_function_privilege('anon', p.oid, 'execute')`,
      );
      expect(anon).toEqual([]);
      await limpia.exec(MIGRACION_FILTRO_VARIOS_TIPOS);
      expect((await firmas()).map((f) => f.n)).toEqual([8, 8, 8, 8]);
    } finally {
      await limpia.close();
    }
  });
});
