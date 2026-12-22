/**
 * 20261212000000_realtime_movimientos.sql: `movimientos` en la publicación de
 * Supabase Realtime, para que la web se entere de lo que entra por el atajo.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRACIONES, MIGRACION_REALTIME_MOVIMIENTOS, ROLLBACK_REALTIME_MOVIMIENTOS, crearDb, todas } from './helpers.js';

const tablasPublicadas = (db: PGlite) =>
  todas<{ tabla: string }>(
    db,
    `select schemaname || '.' || tablename as tabla from pg_publication_tables
     where pubname = 'supabase_realtime' order by 1`,
  );

let db: PGlite;
beforeAll(async () => { db = await crearDb(); });
afterAll(async () => { await db.close(); });

describe('realtime de movimientos', () => {
  it('publica SOLO la tabla movimientos (ninguna otra tabla con datos del usuario)', async () => {
    expect(await tablasPublicadas(db)).toEqual([{ tabla: 'public.movimientos' }]);
  });

  it('publica todas las operaciones: la web elige cuáles escucha', async () => {
    const pub = await todas(db, `select pubinsert, pubupdate, pubdelete from pg_publication where pubname = 'supabase_realtime'`);
    expect(pub).toEqual([{ pubinsert: true, pubupdate: true, pubdelete: true }]);
  });

  it('es idempotente: aplicarla otra vez (o con la tabla ya activada desde el panel) no falla', async () => {
    await db.exec(MIGRACION_REALTIME_MOVIMIENTOS);
    expect(await tablasPublicadas(db)).toEqual([{ tabla: 'public.movimientos' }]);
  });

  it('el down saca la tabla de la publicación, no toca nada más y se puede volver a aplicar', async () => {
    const limpia = await crearDb();
    try {
      await limpia.exec(ROLLBACK_REALTIME_MOVIMIENTOS);
      expect(await tablasPublicadas(limpia)).toEqual([]);
      expect(await todas(limpia, `select pubname from pg_publication`)).toEqual([{ pubname: 'supabase_realtime' }]);
      expect(await todas(limpia, `select relname from pg_class where relname = 'movimientos'`)).toEqual([{ relname: 'movimientos' }]);
      await limpia.exec(ROLLBACK_REALTIME_MOVIMIENTOS);
      await limpia.exec(MIGRACION_REALTIME_MOVIMIENTOS);
      expect(await tablasPublicadas(limpia)).toEqual([{ tabla: 'public.movimientos' }]);
    } finally {
      await limpia.close();
    }
  });

  it('está registrada en orden (justo antes de 20261212000001_filtro_varios_tipos)', () => {
    expect(MIGRACIONES.at(-4)).toBe(MIGRACION_REALTIME_MOVIMIENTOS);
  });
});
