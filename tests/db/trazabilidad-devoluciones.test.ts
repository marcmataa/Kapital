/**
 * Migración 20261201000001_trazabilidad_devoluciones.sql (S4-01, S4-02): los gastos netos de un
 * periodo por fecha de compra (Inicio, Estadísticas) y por fecha de abono (lista de Movimientos),
 * las devoluciones que explican la diferencia y los totales de la lista como movimientos de dinero
 * (docs/reglas-financieras.md, secciones 3, 5, 8 y 11).
 *
 * Fixture equivalente a octubre y noviembre de la cuenta demo «Alex Demo» (cifras inventadas):
 *   octubre:   gastos 3.540,24; ingresos 1.650,49
 *   noviembre: gastos 1.421,47; ingresos 1.639,59
 *   devoluciones (abono ← compra): 279,00 el 17/10 ← 09/10; 23,99 el 21/10 ← 13/10 (87,46);
 *     54,80 el 30/11 ← 23/10; 128,00 el 30/11 ← 23/10; 35,00 el 30/11 ← 24/10 (46,30);
 *     50,00 el 08/11 ← 07/11.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  MIGRACIONES, MIGRACION_TRAZABILIDAD_DEVOLUCIONES, ROLLBACK_TRAZABILIDAD_DEVOLUCIONES, actuarComo, conRol, crearCategoria,
  crearCuenta, crearDb, crearUsuario, mov, resumen, todas, una,
} from './helpers.js';

let db: PGlite;
let u: string;
let bbva: string;
let trabajo: string;
let tecno: string;
let resto: string;
let nomina: string;
let compras: Record<string, string>;

beforeAll(async () => { db = await crearDb(); });
afterAll(async () => { await db.close(); });

async function comoUsuario<T extends Record<string, unknown> = Record<string, unknown>>(
  sql: string, params: unknown[] = [], usuario = u,
): Promise<T[]> {
  await actuarComo(db, usuario);
  return conRol(db, 'authenticated', async () => (await db.query<T>(sql, params)).rows);
}

async function gasto(importe: string, fecha: string, categoria: string, concepto: string) {
  return mov(db, u, { tipo: 'gasto', importe, fecha, cuenta: bbva, categoria, metodo: 'tarjeta', concepto });
}

async function devolver(gastoId: string, importe: string, fecha: string, concepto: string) {
  return mov(db, u, { tipo: 'devolucion', importe, fecha, cuenta: bbva, devolucionDe: gastoId, metodo: 'transferencia', concepto });
}

beforeEach(async () => {
  u = await crearUsuario(db);
  bbva = await crearCuenta(db, u, { nombre: 'BBVA', saldoInicial: '5000.00', fechaInicial: '2026-06-01', principal: true });
  const ahorro = await crearCuenta(db, u, { nombre: 'Ahorro', saldoInicial: '0.00', fechaInicial: '2026-06-01' });
  trabajo = await crearCategoria(db, u, 'Gastos de trabajo', 'gasto');
  tecno = await crearCategoria(db, u, 'Tecnología', 'gasto');
  resto = await crearCategoria(db, u, 'Supermercado', 'gasto');
  nomina = await crearCategoria(db, u, 'Nómina', 'ingreso');

  compras = {
    hotel: await gasto('54.80', '2026-10-23', trabajo, 'Hotel congreso'),
    vuelo: await gasto('128.00', '2026-10-23', trabajo, 'Vuelo congreso'),
    taxi: await gasto('46.30', '2026-10-24', trabajo, 'Taxis congreso'),
    movil: await gasto('279.00', '2026-10-09', tecno, 'Móvil'),
    cascos: await gasto('87.46', '2026-10-13', tecno, 'Cascos y funda'),
    cena: await gasto('50.00', '2026-11-07', resto, 'Cena'),
  };
  // Resto de gastos del mes hasta 3.540,24 (octubre) y 1.421,47 (noviembre).
  await gasto('2944.68', '2026-10-05', resto, 'Compras de octubre');
  await gasto('1371.47', '2026-11-05', resto, 'Compras de noviembre');
  await mov(db, u, { tipo: 'ingreso', importe: '1650.49', fecha: '2026-10-01', cuenta: bbva, categoria: nomina });
  await mov(db, u, { tipo: 'ingreso', importe: '1639.59', fecha: '2026-11-01', cuenta: bbva, categoria: nomina });
  // Un traspaso no cuenta en ningún total.
  await mov(db, u, { tipo: 'traspaso', importe: '500.00', fecha: '2026-11-02', cuenta: bbva, destino: ahorro });

  await devolver(compras.movil!, '279.00', '2026-10-17', 'Devolución móvil');
  await devolver(compras.cascos!, '23.99', '2026-10-21', 'Devolución funda');
  await devolver(compras.hotel!, '54.80', '2026-11-30', 'Reembolso hotel');
  await devolver(compras.vuelo!, '128.00', '2026-11-30', 'Reembolso vuelo');
  await devolver(compras.taxi!, '35.00', '2026-11-30', 'Reembolso taxis');
  await devolver(compras.cena!, '50.00', '2026-11-08', 'Bizum cena');
});

type Conciliacion = {
  gastos: string; devoluciones_compra: string; gastos_netos_compra: string;
  devoluciones_abono: string; gastos_netos_abono: string; diferencia: string;
};

async function conciliacion(desde: string, hasta: string): Promise<Conciliacion[]> {
  return comoUsuario<Conciliacion>(
    `select gastos::text, devoluciones_compra::text, gastos_netos_compra::text, devoluciones_abono::text,
            gastos_netos_abono::text, diferencia::text
     from conciliacion_gastos_netos($1, $2)`, [desde, hasta],
  );
}

type Desplazada = {
  id: string; fecha: string; importe: string; concepto: string; gasto_id: string; gasto_fecha: string;
  gasto_concepto: string; gasto_importe: string; efecto: string;
};

async function desplazadas(desde: string, hasta: string): Promise<Desplazada[]> {
  return comoUsuario<Desplazada>(
    `select id, fecha::text, importe::text, concepto, gasto_id, gasto_fecha::text, gasto_concepto,
            gasto_importe::text, efecto
     from devoluciones_desplazadas_periodo($1, $2)`, [desde, hasta],
  );
}

describe('conciliacion_gastos_netos', () => {
  it('noviembre: 1.371,47 por fecha de compra y 1.153,67 por fecha de abono; diferencia 217,80', async () => {
    expect(await conciliacion('2026-11-01', '2026-11-30')).toEqual([{
      gastos: '1421.47', devoluciones_compra: '50.00', gastos_netos_compra: '1371.47',
      devoluciones_abono: '267.80', gastos_netos_abono: '1153.67', diferencia: '217.80',
    }]);
  });

  it('octubre: 3.019,45 por fecha de compra y 3.237,25 por fecha de abono; diferencia −217,80', async () => {
    expect(await conciliacion('2026-10-01', '2026-10-31')).toEqual([{
      gastos: '3540.24', devoluciones_compra: '520.79', gastos_netos_compra: '3019.45',
      devoluciones_abono: '302.99', gastos_netos_abono: '3237.25', diferencia: '-217.80',
    }]);
  });

  it('por compra coincide con resumen_periodo (Inicio) y por abono con resumen_filtro (la lista)', async () => {
    for (const [desde, hasta] of [['2026-10-01', '2026-10-31'], ['2026-11-01', '2026-11-30']] as const) {
      const [c] = await conciliacion(desde, hasta);
      await actuarComo(db, u);
      expect(c?.gastos_netos_compra).toBe((await resumen(db, desde, hasta)).gastos_netos);
      const [f] = await comoUsuario<{ gastos_netos: string }>(
        `select gastos_netos::text from resumen_filtro(null, null, $1, $2, null, null, null)`, [desde, hasta],
      );
      expect(c?.gastos_netos_abono).toBe(f?.gastos_netos);
    }
  });

  it('sin una de las dos fechas no devuelve nada', async () => {
    expect(await conciliacion('2026-11-01', null as unknown as string)).toEqual([]);
  });

  it('solo ve los movimientos del usuario de la sesión', async () => {
    const otro = await crearUsuario(db);
    const [c] = await comoUsuario<Conciliacion>(
      `select gastos::text, gastos_netos_compra::text, gastos_netos_abono::text from conciliacion_gastos_netos($1, $2)`,
      ['2026-11-01', '2026-11-30'], otro,
    );
    expect(c).toEqual({ gastos: '0.00', gastos_netos_compra: '0.00', gastos_netos_abono: '0.00' });
  });
});

describe('devoluciones_desplazadas_periodo', () => {
  it('noviembre: las tres devoluciones del 30/11 de compras del 23/10 y el 24/10 (54,80 + 128,00 + 35,00)', async () => {
    const filas = await desplazadas('2026-11-01', '2026-11-30');
    // Orden: fecha de abono, fecha de compra (los dos del 23/10 empatan y van por id).
    expect(filas.map((f) => f.gasto_fecha)).toEqual(['2026-10-23', '2026-10-23', '2026-10-24']);
    expect(filas.map((f) => [f.fecha, f.importe, f.gasto_fecha, f.gasto_concepto, f.gasto_importe, f.efecto]).sort()).toEqual([
      ['2026-11-30', '128.00', '2026-10-23', 'Vuelo congreso', '128.00', 'abonada_en_periodo'],
      ['2026-11-30', '35.00', '2026-10-24', 'Taxis congreso', '46.30', 'abonada_en_periodo'],
      ['2026-11-30', '54.80', '2026-10-23', 'Hotel congreso', '54.80', 'abonada_en_periodo'],
    ]);
    expect(new Set(filas.map((f) => f.gasto_id))).toEqual(new Set([compras.hotel, compras.vuelo, compras.taxi]));
  });

  it('octubre: las mismas tres, como compras del periodo abonadas fuera', async () => {
    const filas = await desplazadas('2026-10-01', '2026-10-31');
    expect(filas.map((f) => [f.importe, f.gasto_fecha, f.efecto]).sort()).toEqual([
      ['128.00', '2026-10-23', 'comprada_en_periodo'],
      ['35.00', '2026-10-24', 'comprada_en_periodo'],
      ['54.80', '2026-10-23', 'comprada_en_periodo'],
    ]);
  });

  it('Σ abonadas − Σ compradas = diferencia de la conciliación, al céntimo', async () => {
    for (const [desde, hasta] of [['2026-10-01', '2026-10-31'], ['2026-11-01', '2026-11-30'], ['2026-10-15', '2026-11-07']] as const) {
      const [c] = await conciliacion(desde, hasta);
      const [s] = await comoUsuario<{ suma: string }>(
        `select coalesce(sum(case efecto when 'abonada_en_periodo' then importe else -importe end), 0.00)::text as suma
         from devoluciones_desplazadas_periodo($1, $2)`, [desde, hasta],
      );
      expect(s?.suma, `${desde}..${hasta}`).toBe(c?.diferencia);
    }
  });

  it('una devolución con compra y abono en el mismo periodo no está (cena del 07/11, Bizum del 08/11)', async () => {
    const filas = await desplazadas('2026-11-01', '2026-11-30');
    expect(filas.some((f) => f.gasto_id === compras.cena)).toBe(false);
  });
});

describe('entradas_salidas_filtro (sección 8)', () => {
  type Dinero = { n: number; entradas: string | null; ingresos: string | null; devoluciones: string | null; salidas: string | null; neto: string | null };
  const dinero = (desde: string | null, hasta: string | null, tipo: string | null = null, usuario = u) =>
    comoUsuario<Dinero>(
      `select n, entradas::text, ingresos::text, devoluciones::text, salidas::text, neto::text
       from entradas_salidas_filtro(null, $3, $1, $2, null, null, null)`, [desde, hasta, tipo], usuario,
    );

  it('noviembre por fecha real: Entradas 1.907,39 (267,80 de devoluciones), Salidas 1.421,47, Neto +485,92', async () => {
    expect(await dinero('2026-11-01', '2026-11-30')).toEqual([{
      n: 7, entradas: '1907.39', ingresos: '1639.59', devoluciones: '267.80', salidas: '1421.47', neto: '485.92',
    }]);
    // Neto = el «balance» que daba resumen_filtro (mismo cálculo, otra etiqueta).
    const [f] = await comoUsuario<{ balance: string }>(
      `select balance::text from resumen_filtro(null, null, '2026-11-01', '2026-11-30', null, null, null)`,
    );
    expect(f?.balance).toBe('485.92');
  });

  it('con el filtro tipo=ingreso solo cuenta ingresos (C-01): Entradas 1.639,59, Salidas 0,00', async () => {
    expect(await dinero('2026-11-01', '2026-11-30', 'ingreso')).toEqual([{
      n: 1, entradas: '1639.59', ingresos: '1639.59', devoluciones: '0.00', salidas: '0.00', neto: '1639.59',
    }]);
  });

  it('caso de la sección 11: ingreso 100, gasto 30, devolución 10 y traspaso 50 → Entradas 110, Salidas 30, Neto 80', async () => {
    const v = await crearUsuario(db);
    const cuenta = await crearCuenta(db, v, { nombre: 'Banco', fechaInicial: '2024-01-01' });
    const otra = await crearCuenta(db, v, { nombre: 'Efectivo', tipo: 'efectivo', fechaInicial: '2024-01-01' });
    const cat = await crearCategoria(db, v, 'Ocio', 'gasto');
    const ing = await crearCategoria(db, v, 'Nómina', 'ingreso');
    await mov(db, v, { tipo: 'ingreso', importe: '100.00', fecha: '2026-03-02', cuenta, categoria: ing });
    const g = await mov(db, v, { tipo: 'gasto', importe: '30.00', fecha: '2026-03-03', cuenta, categoria: cat });
    await mov(db, v, { tipo: 'devolucion', importe: '10.00', fecha: '2026-03-04', cuenta, devolucionDe: g });
    await mov(db, v, { tipo: 'traspaso', importe: '50.00', fecha: '2026-03-05', cuenta, destino: otra });
    expect(await dinero('2026-03-01', '2026-03-31', null, v)).toEqual([{
      n: 3, entradas: '110.00', ingresos: '100.00', devoluciones: '10.00', salidas: '30.00', neto: '80.00',
    }]);
    await actuarComo(db, v);
    expect((await resumen(db, '2026-03-01', '2026-03-31')).ingresos).toBe('100.00');
  });

  it('sin movimientos de dinero: n = 0 y el resto NULL', async () => {
    expect(await dinero('2025-01-01', '2025-01-31')).toEqual([{
      n: 0, entradas: null, ingresos: null, devoluciones: null, salidas: null, neto: null,
    }]);
  });
});

describe('permisos', () => {
  it('solo authenticated las ejecuta; anon no', async () => {
    for (const fn of [
      // 20261212000001_filtro_varios_tipos le añade p_tipos al final.
      'entradas_salidas_filtro(text, tipo_movimiento, date, date, uuid, metodo_pago, uuid, tipo_movimiento[])',
      'conciliacion_gastos_netos(date, date)',
      'devoluciones_desplazadas_periodo(date, date)',
    ]) {
      const p = await una<{ anon: boolean; auth: boolean; definer: boolean }>(
        db,
        `select has_function_privilege('anon', $1::regprocedure, 'execute') as anon,
                has_function_privilege('authenticated', $1::regprocedure, 'execute') as auth,
                (select prosecdef from pg_proc where oid = $1::regprocedure) as definer`,
        [fn],
      );
      expect(p, fn).toEqual({ anon: false, auth: true, definer: false });
    }
    await conRol(db, 'anon', async () => {
      await expect(db.query(`select * from conciliacion_gastos_netos('2026-11-01', '2026-11-30')`)).rejects.toThrow(/permission denied/);
    });
  });
});

describe('rollback', () => {
  it('el down quita las tres funciones sin tocar datos y la migración se puede volver a aplicar', async () => {
    // La base hasta esta migración: 20261212000001_filtro_varios_tipos cambia después la firma
    // de entradas_salidas_filtro (su propio down la devuelve a la de aquí).
    const limpia = await crearDb({ hasta: MIGRACIONES.indexOf(MIGRACION_TRAZABILIDAD_DEVOLUCIONES) + 1 });
    try {
      await limpia.exec(ROLLBACK_TRAZABILIDAD_DEVOLUCIONES);
      expect(await todas(limpia, `select 1 from pg_proc where proname in
        ('entradas_salidas_filtro', 'conciliacion_gastos_netos', 'devoluciones_desplazadas_periodo')`)).toEqual([]);
      expect(await todas(limpia, `select 1 from pg_proc where proname in ('resumen_filtro', 'resumen_periodo')`)).toHaveLength(2);
      await limpia.exec(MIGRACION_TRAZABILIDAD_DEVOLUCIONES);
      expect(await todas(limpia, `select 1 from pg_proc where proname in
        ('entradas_salidas_filtro', 'conciliacion_gastos_netos', 'devoluciones_desplazadas_periodo')`)).toHaveLength(3);
    } finally {
      await limpia.close();
    }
  });
});

/*
 * Bordes del periodo, devoluciones parciales de una misma compra y una devolucion de varios gastos
 * (registrar_devoluciones). Base propia, cifras inventadas. Llevado al
 * repo desde el sondeo de la revision independiente (revision-d/sondeo.test.ts).
 */
describe('bordes, parciales y devoluciones de varios gastos', () => {
  let db2: PGlite;
  let w: string;

  async function como<T extends Record<string, unknown> = Record<string, unknown>>(sql: string, p: unknown[] = []): Promise<T[]> {
    await actuarComo(db2, w);
    return conRol(db2, 'authenticated', async () => (await db2.query<T>(sql, p)).rows);
  }

  beforeAll(async () => {
    db2 = await crearDb();
    w = await crearUsuario(db2);
    const cuenta = await crearCuenta(db2, w, { nombre: 'BBVA', saldoInicial: '1000.00' });
    const cat = await crearCategoria(db2, w, 'Ocio', 'gasto');
    await crearCategoria(db2, w, 'Extra', 'ingreso');
    const g = (importe: string, fecha: string, concepto: string) =>
      mov(db2, w, { tipo: 'gasto', importe, fecha, cuenta, categoria: cat, metodo: 'tarjeta', concepto });
    const d = (de: string, importe: string, fecha: string, concepto: string) =>
      mov(db2, w, { tipo: 'devolucion', importe, fecha, cuenta, categoria: cat, devolucionDe: de, concepto });
    // Compras: 31/10 (borde), 01/11 (borde inicio), 30/11 (borde fin), 15/10 (fuera).
    const g3110 = await g('100.00', '2026-10-31', 'g3110');
    const g0111 = await g('50.00', '2026-11-01', 'g0111');
    const g3011 = await g('40.00', '2026-11-30', 'g3011');
    const g1510 = await g('60.00', '2026-10-15', 'g1510');
    // Dos parciales de la compra del 31/10: una el 01/11 (desplazada) y otra el mismo 31/10.
    await d(g3110, '10.00', '2026-11-01', 'd-parcial-1');
    await d(g3110, '5.00', '2026-10-31', 'd-parcial-2');
    // Compra del 30/11 devuelta el 01/12 (sale por arriba).
    await d(g3011, '7.00', '2026-12-01', 'd-3011');
    // Compra del 01/11 devuelta el 30/11 (dentro, en los dos bordes).
    await d(g0111, '3.00', '2026-11-30', 'd-0111');
    // Una devolucion de varios gastos el 15/11: 20 a g1510 y 4 a g0111, en el mismo grupo.
    await actuarComo(db2, w);
    await conRol(db2, 'authenticated', () =>
      db2.query(`select * from registrar_devoluciones($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`, [
        '2026-11-15', cuenta, 'Bizum varios', 'bizum', null,
        JSON.stringify([{ gasto: g1510, importe: '20.00' }, { gasto: g0111, importe: '4.00' }]), null, null,
      ]),
    );
  });
  afterAll(async () => { await db2.close(); });

  it('noviembre: gastos 90; por compra 76 (3+4+7); por abono 53 (10+3+20+4); diferencia 23', async () => {
    const [c] = await como<Conciliacion>(
      `select gastos::text, devoluciones_compra::text, gastos_netos_compra::text, devoluciones_abono::text,
              gastos_netos_abono::text, diferencia::text
       from conciliacion_gastos_netos('2026-11-01', '2026-11-30')`);
    expect(c).toEqual({
      gastos: '90.00', devoluciones_compra: '14.00', gastos_netos_compra: '76.00',
      devoluciones_abono: '37.00', gastos_netos_abono: '53.00', diferencia: '23.00',
    });
    const [r] = await como<{ g: string; i: string }>(
      `select gastos_netos::text as g, ingresos::text as i from resumen_periodo('2026-11-01', '2026-11-30')`);
    expect(r).toEqual({ g: '76.00', i: '0.00' });
    const filas = await como<{ concepto: string; importe: string; efecto: string }>(
      `select concepto, importe::text, efecto from devoluciones_desplazadas_periodo('2026-11-01', '2026-11-30')`);
    expect(filas.map((f) => [f.concepto, f.importe, f.efecto]).sort()).toEqual([
      ['Bizum varios', '20.00', 'abonada_en_periodo'],
      ['d-3011', '7.00', 'comprada_en_periodo'],
      ['d-parcial-1', '10.00', 'abonada_en_periodo'],
    ]);
  });

  it('en cualquier periodo, incluidos bordes de un dia, sum(desplazadas) = diferencia', async () => {
    for (const [a, b] of [['2026-10-01', '2026-10-31'], ['2026-11-01', '2026-11-30'], ['2026-12-01', '2026-12-31'],
      ['2026-10-31', '2026-11-01'], ['2026-10-31', '2026-10-31'], ['2026-11-30', '2026-11-30']] as const) {
      const [c] = await como<{ diferencia: string }>(`select diferencia::text from conciliacion_gastos_netos($1, $2)`, [a, b]);
      const [s] = await como<{ s: string }>(
        `select coalesce(sum(case when efecto = 'abonada_en_periodo' then importe else -importe end), 0.00)::text as s
         from devoluciones_desplazadas_periodo($1, $2)`, [a, b]);
      expect(s?.s, `${a}..${b}`).toBe(c?.diferencia);
    }
  });
});

/*
 * Tarjeta de patrimonio de Inicio (S2-02, reglas §7): cierre frente a cierre. Con una cuenta abierta
 * a mitad de mes no coincide con variacion_patrimonial (§5), que suma su saldo inicial a la base.
 */
describe('tarjeta de patrimonio con una cuenta abierta a mitad de mes', () => {
  it('P(30/09) - P(31/08) = +200,00; variacion_patrimonial(31/08, 30/09) = 0,00', async () => {
    await crearCuenta(db, u, { nombre: 'Efectivo', tipo: 'efectivo', saldoInicial: '200.00', fechaInicial: '2026-09-15' });
    const [p] = await comoUsuario<{ d: string }>(`select (patrimonio('2026-09-30') - patrimonio('2026-08-31'))::text as d`);
    expect(p?.d).toBe('200.00');
    const [v] = await comoUsuario<{ variacion: string; saldos_iniciales: string }>(
      `select variacion::text, saldos_iniciales::text from variacion_patrimonial('2026-08-31', '2026-09-30')`);
    expect(v).toEqual({ variacion: '0.00', saldos_iniciales: '200.00' });
  });
});
