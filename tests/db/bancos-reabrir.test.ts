/**
 * 20261222000000_bancos_reabrir.sql: volver a añadir o reabrir un banco cerrado, cerrar con saldo
 * (traspaso + cierre en una operación) y el atajo con nombres repetidos. Datos inventados.
 */
import type { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  MIGRACIONES, MIGRACION_BANCOS_REABRIR, ROLLBACK_BANCOS_REABRIR, actuarComo, conRol, crearCategoria, crearCuenta, crearDb,
  crearUsuario, mov, todas, una,
} from './helpers.js';

let db: PGlite;

beforeAll(async () => { db = await crearDb(); });
afterAll(async () => { await db.close(); });

/** Ejecuta SQL como el usuario `u` con el rol authenticated (como la web). */
async function como<T = Record<string, unknown>>(u: string, sql: string, params: unknown[] = []): Promise<T[]> {
  await actuarComo(db, u);
  return conRol(db, 'authenticated', async () => (await db.query<T>(sql, params)).rows);
}

async function codigoDe(promesa: Promise<unknown>): Promise<string | undefined> {
  try {
    await promesa;
    return undefined;
  } catch (e) {
    return (e as { code?: string }).code;
  }
}

const hoy = async () => (await una<{ hoy: string }>(db, `select hoy_usuario()::text as hoy`)).hoy;
const valor = async (u: string, id: string) =>
  (await como<{ v: string | null }>(u, `select valor_cuenta($1, hoy_usuario())::text as v`, [id]))[0]?.v;
const patrimonioHoy = async (u: string) =>
  (await como<{ p: string | null }>(u, `select patrimonio(hoy_usuario())::text as p`))[0]?.p;

/** Usuario con un banco principal (BBVA, 100 €) y un CaixaBank cerrado con un movimiento. */
async function conCaixaCerrado() {
  const u = await crearUsuario(db);
  const bbva = await crearCuenta(db, u, { nombre: 'BBVA', saldoInicial: '100.00', principal: true });
  const caixa = await crearCuenta(db, u, { nombre: 'CaixaBank', saldoInicial: '10.00' });
  const ocio = await crearCategoria(db, u, 'Ocio', 'gasto');
  await mov(db, u, { tipo: 'gasto', importe: '10.00', fecha: '2026-03-01', cuenta: caixa, categoria: ocio, concepto: 'Cine' });
  await como(u, `update cuentas set fecha_cierre = '2026-03-02' where id = $1`, [caixa]);
  return { u, bbva, caixa };
}

describe('orden', () => {
  it('es la última migración', () => {
    expect(MIGRACIONES.at(-2)).toBe(MIGRACION_BANCOS_REABRIR);
  });
});

describe('nombre único solo entre cuentas abiertas', () => {
  it('«Empezar de cero»: crear_banco crea una cuenta nueva y la cerrada conserva sus movimientos', async () => {
    const { u, caixa } = await conCaixaCerrado();
    const [{ id }] = await como<{ id: string }>(
      u, `select crear_banco('caixabank', 'CaixaBank', null, '50.00') as id`,
    ) as [{ id: string }];
    expect(id).not.toBe(caixa);
    const filas = await como(u, `select id, fecha_cierre::text from cuentas where nombre = 'CaixaBank' order by fecha_cierre nulls last`);
    expect(filas).toEqual([{ id: caixa, fecha_cierre: '2026-03-02' }, { id, fecha_cierre: null }]);
    expect(await como(u, `select count(*)::int as n from movimientos where cuenta_id = $1`, [caixa])).toEqual([{ n: 1 }]);
    expect(await valor(u, id)).toBe('50.00');
  });

  it('dos cuentas abiertas con el mismo nombre siguen sin poder existir (23505)', async () => {
    const { u } = await conCaixaCerrado();
    await como(u, `select crear_banco('caixabank', 'CaixaBank', null, '0')`);
    expect(await codigoDe(como(u, `select crear_banco('caixabank', 'CaixaBank', null, '0')`))).toBe('23505');
  });

  it('«Reabrir»: la misma cuenta, con su historial y su saldo', async () => {
    const { u, caixa } = await conCaixaCerrado();
    await como(u, `update cuentas set fecha_cierre = null where id = $1`, [caixa]);
    expect(await como(u, `select fecha_cierre from cuentas where id = $1`, [caixa])).toEqual([{ fecha_cierre: null }]);
    expect(await como(u, `select count(*)::int as n from movimientos where cuenta_id = $1`, [caixa])).toEqual([{ n: 1 }]);
    expect(await valor(u, caixa)).toBe('0.00');
  });

  it('no se reabre si ya hay otra abierta con ese nombre (23505)', async () => {
    const { u, caixa } = await conCaixaCerrado();
    await como(u, `select crear_banco('caixabank', 'CaixaBank', null, '0')`);
    expect(await codigoDe(como(u, `update cuentas set fecha_cierre = null where id = $1`, [caixa]))).toBe('23505');
  });

  it('con 5 bancos abiertos no deja añadir ni reabrir (23514)', async () => {
    const { u, caixa } = await conCaixaCerrado();
    for (const n of ['B2', 'B3', 'B4', 'B5']) await crearCuenta(db, u, { nombre: n });
    expect(await codigoDe(como(u, `select crear_banco(null, 'B6', '#2563eb', '0')`))).toBe('23514');
    expect(await codigoDe(como(u, `update cuentas set fecha_cierre = null where id = $1`, [caixa]))).toBe('23514');
  });
});

describe('cerrar_banco', () => {
  it('con saldo: traspasa a la cuenta elegida y cierra; el patrimonio no cambia', async () => {
    const u = await crearUsuario(db);
    const bbva = await crearCuenta(db, u, { nombre: 'BBVA', saldoInicial: '100.00', principal: true });
    const ing = await crearCuenta(db, u, { nombre: 'ING', saldoInicial: '520.10' });
    const antes = await patrimonioHoy(u);
    const [{ id }] = (await como<{ id: string }>(u, `select cerrar_banco($1, $2, 'Cierre de ING') as id`, [ing, bbva])) as [{ id: string }];
    expect(await como(u, `select tipo::text, importe::text, cuenta_id, cuenta_destino_id, concepto, fecha = hoy_usuario() as hoy
                          from movimientos where id = $1`, [id])).toEqual([
      { tipo: 'traspaso', importe: '520.10', cuenta_id: ing, cuenta_destino_id: bbva, concepto: 'Cierre de ING', hoy: true },
    ]);
    expect(await como(u, `select fecha_cierre::text as f from cuentas where id = $1`, [ing])).toEqual([{ f: await hoy() }]);
    expect(await valor(u, bbva)).toBe('620.10');
    expect(await patrimonioHoy(u)).toBe(antes);
  });

  it('con saldo negativo, el traspaso entra desde la otra cuenta', async () => {
    const u = await crearUsuario(db);
    const bbva = await crearCuenta(db, u, { nombre: 'BBVA', saldoInicial: '100.00', principal: true });
    const ing = await crearCuenta(db, u, { nombre: 'ING', saldoInicial: '0' });
    const ocio = await crearCategoria(db, u, 'Ocio', 'gasto');
    await mov(db, u, { tipo: 'gasto', importe: '20.00', fecha: '2026-03-01', cuenta: ing, categoria: ocio, concepto: 'Cine' });
    const [{ id }] = (await como<{ id: string }>(u, `select cerrar_banco($1, $2) as id`, [ing, bbva])) as [{ id: string }];
    expect(await como(u, `select importe::text, cuenta_id, cuenta_destino_id from movimientos where id = $1`, [id])).toEqual([
      { importe: '20.00', cuenta_id: bbva, cuenta_destino_id: ing },
    ]);
    expect(await valor(u, bbva)).toBe('80.00');
  });

  it('a 0: cierra sin traspaso', async () => {
    const u = await crearUsuario(db);
    await crearCuenta(db, u, { nombre: 'BBVA', saldoInicial: '100.00', principal: true });
    const ing = await crearCuenta(db, u, { nombre: 'ING', saldoInicial: '0' });
    expect(await como(u, `select cerrar_banco($1) as id`, [ing])).toEqual([{ id: null }]);
    expect(await como(u, `select count(*)::int as n from movimientos`)).toEqual([{ n: 0 }]);
    expect(await como(u, `select fecha_cierre is not null as cerrada from cuentas where id = $1`, [ing])).toEqual([{ cerrada: true }]);
  });

  it('si algo falla no se aplica nada: sin destino, destino cerrado o ajeno', async () => {
    const u = await crearUsuario(db);
    const bbva = await crearCuenta(db, u, { nombre: 'BBVA', saldoInicial: '100.00', principal: true });
    const ing = await crearCuenta(db, u, { nombre: 'ING', saldoInicial: '50.00' });
    const cerrada = await crearCuenta(db, u, { nombre: 'Vieja', saldoInicial: '0' });
    await como(u, `update cuentas set fecha_cierre = '2026-02-01' where id = $1`, [cerrada]);
    const otro = await crearUsuario(db);
    const ajena = await crearCuenta(db, otro, { nombre: 'Ajena', saldoInicial: '0' });
    for (const destino of [null, ing, cerrada, ajena]) {
      expect(await codigoDe(como(u, `select cerrar_banco($1, $2)`, [ing, destino]))).toBe('22023');
    }
    expect(await como(u, `select count(*)::int as n from movimientos`)).toEqual([{ n: 0 }]);
    expect(await como(u, `select fecha_cierre from cuentas where id = $1`, [ing])).toEqual([{ fecha_cierre: null }]);
    expect(await valor(u, bbva)).toBe('100.00');
  });

  it('el principal no se cierra si hay otros bancos abiertos (23514), y nada cambia', async () => {
    const u = await crearUsuario(db);
    const bbva = await crearCuenta(db, u, { nombre: 'BBVA', saldoInicial: '100.00', principal: true });
    const ing = await crearCuenta(db, u, { nombre: 'ING', saldoInicial: '0' });
    expect(await codigoDe(como(u, `select cerrar_banco($1, $2)`, [bbva, ing]))).toBe('23514');
    expect(await como(u, `select count(*)::int as n from movimientos`)).toEqual([{ n: 0 }]);
  });

  it('solo cierra bancos abiertos propios (22023) y solo lo puede llamar authenticated', async () => {
    const u = await crearUsuario(db);
    const efectivo = await crearCuenta(db, u, { nombre: 'Efectivo', tipo: 'efectivo', saldoInicial: '0' });
    const otro = await crearUsuario(db);
    const ajena = await crearCuenta(db, otro, { nombre: 'Ajena', saldoInicial: '0' });
    expect(await codigoDe(como(u, `select cerrar_banco($1)`, [efectivo]))).toBe('22023');
    expect(await codigoDe(como(u, `select cerrar_banco($1)`, [ajena]))).toBe('22023');
    const anon = await conRol(db, 'anon', () => codigoDe(db.query(`select cerrar_banco($1)`, [randomUUID()])));
    expect(anon).toBe('42501');
  });
});

describe('atajo con nombres repetidos', () => {
  it('«desde» y «hacia» usan la cuenta abierta, no la cerrada del mismo nombre', async () => {
    const u = randomUUID();
    const email = `${u}@test.local`;
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [u, email]);
    const { token } = await una<{ token: string }>(db, `select preparar_usuario($1) as token`, [email]);
    const vieja = (await como<{ id: string }>(u, `select id from cuentas where nombre = 'BBVA'`))[0]?.id;
    await como(u, `update cuentas set es_principal = false where id = $1`, [vieja]);
    await como(u, `update cuentas set fecha_cierre = hoy_usuario() where id = $1`, [vieja]);
    const [{ nueva }] = (await como<{ nueva: string }>(u, `select crear_banco('bbva', 'BBVA', null, '0') as nueva`)) as [{ nueva: string }];
    await actuarComo(db, null);
    const llamar = (sql: string) =>
      conRol(db, 'anon', async () => (await una<{ r: { ok: boolean; id: string } }>(db, sql, [token])).r);
    const gasto = await llamar(
      `select registrar_movimiento(token => $1, tipo => 'gasto', importe => '5', concepto => 'Café', categoria => 'Ocio', desde => 'bbva') as r`,
    );
    const ingreso = await llamar(
      `select registrar_movimiento(token => $1, tipo => 'ingreso', importe => '7', concepto => 'Bizum', categoria => 'Otros ingresos', hacia => 'BBVA') as r`,
    );
    expect(gasto.ok && ingreso.ok).toBe(true);
    expect(await todas(db, `select cuenta_id from movimientos where id = any($1) order by importe`, [[gasto.id, ingreso.id]])).toEqual([
      { cuenta_id: nueva }, { cuenta_id: nueva },
    ]);
  });

  it('si «desde» o «hacia» solo coincide con un banco cerrado, error claro y no registra nada', async () => {
    const u = randomUUID();
    const email = `${u}@test.local`;
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [u, email]);
    const { token } = await una<{ token: string }>(db, `select preparar_usuario($1) as token`, [email]);
    const [{ ing }] = (await como<{ ing: string }>(u, `select crear_banco('ing', 'ING', null, '0') as ing`)) as [{ ing: string }];
    await como(u, `update cuentas set fecha_cierre = hoy_usuario() where id = $1`, [ing]);
    await actuarComo(db, null);
    const llamar = (args: string) =>
      conRol(db, 'anon', async () =>
        (await una<{ r: { ok: boolean; error?: string } }>(db, `select registrar_movimiento(token => $1, ${args}) as r`, [token])).r);
    const intentos = [
      `tipo => 'gasto', importe => '5', categoria => 'Ocio', desde => 'ing'`,
      `tipo => 'ingreso', importe => '7', categoria => 'Otros ingresos', hacia => 'ING'`,
      `tipo => 'traspaso', importe => '9', desde => 'BBVA', hacia => 'ING'`,
    ];
    for (const args of intentos) {
      const r = await llamar(args);
      expect(r).toEqual({ ok: false, error: 'La cuenta ING está cerrada: reábrela para cambiar sus datos' });
    }
    expect(await todas(db, `select 1 from movimientos where user_id = $1`, [u])).toEqual([]);
  });
});

describe('rollback', () => {
  it('sin nombres repetidos, vuelve a la restricción anterior y la migración se puede volver a aplicar', async () => {
    const otra = await crearDb();
    try {
      await otra.exec(ROLLBACK_BANCOS_REABRIR);
      expect(await todas(otra, `select 1 from pg_proc where proname = 'cerrar_banco'`)).toEqual([]);
      expect(await todas(otra, `select contype from pg_constraint where conname = 'cuentas_user_id_nombre_key'`)).toEqual([{ contype: 'u' }]);
      await otra.exec(MIGRACION_BANCOS_REABRIR);
      expect(await todas(otra, `select indexdef like '%WHERE (fecha_cierre IS NULL)%' as parcial from pg_indexes
                                where indexname = 'cuentas_user_id_nombre_key'`)).toEqual([{ parcial: true }]);
    } finally {
      await otra.close();
    }
  });
});
