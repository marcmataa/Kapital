/**
 * 20261221000000_objetivos_plan.sql: añade objetivos.mes_plan (opcional, día 1) sin tocar los
 * objetivos que ya existen. Datos inventados.
 */
import { afterAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import {
  MIGRACIONES, MIGRACION_OBJETIVOS_PLAN, ROLLBACK_OBJETIVOS_PLAN, actuarComo, conRol, crearCategoria, crearDb, crearUsuario, todas,
} from './helpers.js';

const abiertas: PGlite[] = [];
afterAll(async () => { for (const d of abiertas) await d.close(); });

const LEER = `select id, user_id, tipo::text, categoria_id, importe::text, activo, created_at from objetivos order by id`;

async function conObjetivosPrevios() {
  const db = await crearDb({ hasta: MIGRACIONES.indexOf(MIGRACION_OBJETIVOS_PLAN) });
  abiertas.push(db);
  const u = await crearUsuario(db);
  const ocio = await crearCategoria(db, u, 'Ocio', 'gasto');
  await db.query(
    `insert into objetivos (user_id, tipo, categoria_id, importe, activo) values
       ($1, 'ahorro_mensual', null, 500.00, true), ($1, 'limite_categoria', $2, 120.10, true), ($1, 'ahorro_mensual', null, 300.00, false)`,
    [u, ocio],
  );
  return { db, u };
}

describe('mes_plan', () => {
  it('está registrada en orden (justo antes de 20261222000000_bancos_reabrir)', () => {
    expect(MIGRACIONES.at(-2)).toBe(MIGRACION_OBJETIVOS_PLAN);
  });

  it('los objetivos existentes no cambian y quedan con mes_plan null', async () => {
    const { db } = await conObjetivosPrevios();
    const antes = await todas(db, LEER);
    await db.exec(MIGRACION_OBJETIVOS_PLAN);
    expect(await todas(db, LEER)).toEqual(antes);
    expect(await todas(db, `select mes_plan from objetivos`)).toEqual([{ mes_plan: null }, { mes_plan: null }, { mes_plan: null }]);
  });

  it('solo admite el día 1 del mes', async () => {
    const { db, u } = await conObjetivosPrevios();
    await db.exec(MIGRACION_OBJETIVOS_PLAN);
    await actuarComo(db, u);
    await conRol(db, 'authenticated', async () => {
      await db.query(`update objetivos set mes_plan = '2027-01-01' where tipo = 'ahorro_mensual' and activo`);
      await expect(db.query(`update objetivos set mes_plan = '2027-01-15' where tipo = 'ahorro_mensual' and activo`)).rejects.toThrow(/objetivos_mes_plan_dia_1/);
    });
    expect(await todas(db, `select mes_plan::text from objetivos where mes_plan is not null`)).toEqual([{ mes_plan: '2027-01-01' }]);
  });

  it('el rollback quita la columna y conserva los objetivos', async () => {
    const { db } = await conObjetivosPrevios();
    const antes = await todas(db, LEER);
    await db.exec(MIGRACION_OBJETIVOS_PLAN);
    await db.exec(ROLLBACK_OBJETIVOS_PLAN);
    expect(await todas(db, LEER)).toEqual(antes);
    expect(await todas(db, `select 1 from information_schema.columns where table_name = 'objetivos' and column_name = 'mes_plan'`)).toEqual([]);
  });
});
