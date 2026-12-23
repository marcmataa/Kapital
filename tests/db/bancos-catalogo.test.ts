/**
 * 20261223000000_bancos_catalogo.sql: 23 entidades más en el catálogo de bancos. Solo amplía la
 * lista (check de `cuentas.entidad` y `nombre_entidad`); las de antes siguen igual. Datos inventados.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  MIGRACIONES, MIGRACION_BANCOS_CATALOGO, ROLLBACK_BANCOS_CATALOGO, actuarComo, conRol, crearDb, crearUsuario, todas, una,
} from './helpers.js';

let db: PGlite;

beforeAll(async () => { db = await crearDb(); });
afterAll(async () => { await db.close(); });

/** Las 23 nuevas, con el nombre visible que debe dar `nombre_entidad`. */
const NUEVAS: Record<string, string> = {
  abanca: 'Abanca', andbank: 'Andbank', arquia: 'Arquia', b100: 'B100', banca_march: 'Banca March',
  mediolanum: 'Banco Mediolanum', bunq: 'bunq', caixa_enginyers: "Caixa d'Enginyers", caja_rural: 'Caja Rural',
  cajamar: 'Cajamar', deutsche_bank: 'Deutsche Bank', eurocaja_rural: 'Eurocaja Rural', ibercaja: 'Ibercaja',
  imagin: 'imagin', kutxabank: 'Kutxabank', laboral_kutxa: 'Laboral Kutxa', myinvestor: 'MyInvestor', n26: 'N26',
  paypal: 'PayPal', pibank: 'Pibank', renta4: 'Renta 4', triodos: 'Triodos', wise: 'Wise',
};

const nombreDe = async (base: PGlite, entidad: string) =>
  (await una<{ n: string | null }>(base, `select nombre_entidad($1) as n`, [entidad])).n;

/** crear_banco como el usuario `u` (rol authenticated, como la web). */
async function crearBanco(u: string, entidad: string) {
  await actuarComo(db, u);
  return conRol(db, 'authenticated', async () =>
    (await db.query<{ id: string }>(`select crear_banco($1, null, null, '0') as id`, [entidad])).rows[0]?.id);
}

describe('20261223000000_bancos_catalogo', () => {
  it('es la última migración', () => {
    expect(MIGRACIONES.at(-1)).toBe(MIGRACION_BANCOS_CATALOGO);
  });

  it('nombre_entidad conoce las 23 nuevas y conserva las de antes', async () => {
    for (const [entidad, nombre] of Object.entries(NUEVAS)) expect(await nombreDe(db, entidad)).toBe(nombre);
    expect(await nombreDe(db, 'bbva')).toBe('BBVA');
    expect(await nombreDe(db, 'trade_republic')).toBe('Trade Republic');
    expect(await nombreDe(db, 'banco_inventado')).toBeNull();
  });

  it('crear_banco acepta una entidad nueva y le pone su nombre', async () => {
    const u = await crearUsuario(db);
    const id = await crearBanco(u, 'caixa_enginyers');
    expect(await todas(db, `select nombre, entidad from cuentas where id = $1`, [id]))
      .toEqual([{ nombre: "Caixa d'Enginyers", entidad: 'caixa_enginyers' }]);
  });

  it('el check sigue rechazando lo que no está en el catálogo', async () => {
    const u = await crearUsuario(db);
    await expect(db.query(`insert into cuentas (user_id, nombre, entidad) values ($1, 'Rara', 'banco_inventado')`, [u]))
      .rejects.toThrow(/check/);
  });

  it('nombre_entidad: solo authenticated puede ejecutarla, como antes', async () => {
    const permisos = await todas<{ rol: string }>(db, `
      select r.rolname as rol from pg_roles r
      where r.rolname in ('anon', 'authenticated') and has_function_privilege(r.rolname, 'nombre_entidad(text)', 'execute')`);
    expect(permisos).toEqual([{ rol: 'authenticated' }]);
  });
});

describe('rollback', () => {
  it('sin cuentas de las entidades nuevas, vuelve al catálogo de 10 y se puede volver a aplicar', async () => {
    const otra = await crearDb();
    try {
      await otra.exec(ROLLBACK_BANCOS_CATALOGO);
      expect(await nombreDe(otra, 'n26')).toBeNull();
      expect(await nombreDe(otra, 'bbva')).toBe('BBVA');
      await otra.exec(MIGRACION_BANCOS_CATALOGO);
      expect(await nombreDe(otra, 'n26')).toBe('N26');
    } finally {
      await otra.close();
    }
  });

  it('con una cuenta de una entidad nueva, el rollback falla y no cambia nada', async () => {
    const otra = await crearDb();
    try {
      const u = await crearUsuario(otra);
      await otra.query(`insert into cuentas (user_id, nombre, entidad) values ($1, 'N26', 'n26')`, [u]);
      await expect(otra.exec(ROLLBACK_BANCOS_CATALOGO)).rejects.toThrow(/check/);
      expect(await nombreDe(otra, 'n26')).toBe('N26');
    } finally {
      await otra.close();
    }
  });
});
