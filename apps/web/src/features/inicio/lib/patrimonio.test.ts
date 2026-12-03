import { describe, expect, it } from 'vitest';
import { compararPatrimonio, fechasPatrimonio } from './patrimonio';

/*
 * Tarjeta de patrimonio de Inicio (reglas, sección 7, y caso de la sección 11). Patrimonio al
 * cierre de cada día de la cuenta demo «Alex Demo» (scripts/demo; cifras inventadas):
 */
const DEMO: Record<string, string> = {
  '2026-06-30': '18290.60',
  '2026-07-31': '18391.39',
  '2026-08-30': '16111.87',
  '2026-08-31': '17581.42',
  '2026-09-30': '19510.96',
  '2026-10-30': '17897.40',
  '2026-10-31': '17924.84',
  '2026-11-30': '18527.18',
};
const INICIO_DATOS = '2026-06-01';

/** Serie de un mes como la devuelve serie_patrimonio: un punto por día desde el inicio de los datos hasta hoy. */
function serie(mes: string, hoy: string) {
  const [anio, m] = mes.split('-').map(Number) as [number, number];
  const dias = new Date(Date.UTC(anio, m, 0)).getUTCDate();
  return Array.from({ length: dias }, (_, i) => `${mes.slice(0, 7)}-${String(i + 1).padStart(2, '0')}`)
    .filter((f) => f >= INICIO_DATOS && f <= hoy)
    .map((fecha) => ({ fecha, patrimonio: DEMO[fecha] ?? '1.00' }));
}

function comparar(mes: string, hoy: string) {
  const [anio, m] = mes.split('-').map(Number) as [number, number];
  const anterior = new Date(Date.UTC(anio, m - 2, 1)).toISOString().slice(0, 10);
  return compararPatrimonio(mes, hoy, serie(mes, hoy), serie(anterior, hoy));
}

describe('fechasPatrimonio (sección 7, tarjeta de patrimonio de Inicio)', () => {
  it('mes cerrado: el último día del mes frente al último día del mes anterior', () => {
    expect(fechasPatrimonio('2026-09-01', '2026-11-30')).toEqual({ fecha: '2026-09-30', base: '2026-08-31', enCurso: false });
    expect(fechasPatrimonio('2026-10-01', '2026-11-30')).toEqual({ fecha: '2026-10-31', base: '2026-09-30', enCurso: false });
    expect(fechasPatrimonio('2026-03-01', '2026-11-30')).toEqual({ fecha: '2026-03-31', base: '2026-02-28', enCurso: false });
    expect(fechasPatrimonio('2026-01-01', '2026-11-30')).toEqual({ fecha: '2026-01-31', base: '2025-12-31', enCurso: false });
  });

  it('mes en curso: hoy frente a d\' = min(día de hoy, último día del mes anterior)', () => {
    expect(fechasPatrimonio('2026-11-01', '2026-11-30')).toEqual({ fecha: '2026-11-30', base: '2026-10-30', enCurso: true });
    expect(fechasPatrimonio('2026-10-01', '2026-10-31')).toEqual({ fecha: '2026-10-31', base: '2026-09-30', enCurso: true });
  });

  it('marzo en curso tras febrero: 31/03 frente a 28/02 (29/02 en año bisiesto)', () => {
    expect(fechasPatrimonio('2027-03-01', '2027-03-31')).toEqual({ fecha: '2027-03-31', base: '2027-02-28', enCurso: true });
    expect(fechasPatrimonio('2027-03-01', '2027-03-29')).toEqual({ fecha: '2027-03-29', base: '2027-02-28', enCurso: true });
    expect(fechasPatrimonio('2028-03-01', '2028-03-31')).toEqual({ fecha: '2028-03-31', base: '2028-02-29', enCurso: true });
  });
});

describe('compararPatrimonio con la cuenta demo', () => {
  it('septiembre 2026 (cerrado): 19.510,96 − 17.581,42 = +1.929,54, del 30/09 frente al 31/08', () => {
    expect(comparar('2026-09-01', '2026-11-30')).toEqual({
      fecha: '2026-09-30', base: '2026-08-31', enCurso: false,
      actual: '19510.96', anterior: '17581.42', diferencia: '1929.54',
    });
  });

  it('octubre 2026 (cerrado): 31/10 frente a 30/09 = −1.586,12', () => {
    expect(comparar('2026-10-01', '2026-11-30')).toMatchObject({
      fecha: '2026-10-31', base: '2026-09-30', actual: '17924.84', anterior: '19510.96', diferencia: '-1586.12',
    });
  });

  it('julio 2026 (cerrado): 31/07 frente a 30/06 = +100,79', () => {
    expect(comparar('2026-07-01', '2026-11-30')).toMatchObject({ base: '2026-06-30', diferencia: '100.79' });
  });

  it('noviembre 2026 en curso (hoy 30/11): 30/11 frente a 30/10 = +629,78', () => {
    expect(comparar('2026-11-01', '2026-11-30')).toEqual({
      fecha: '2026-11-30', base: '2026-10-30', enCurso: true,
      actual: '18527.18', anterior: '17897.40', diferencia: '629.78',
    });
  });

  it('junio 2026 (primer mes, sin datos a 31/05): sin comparación', () => {
    expect(comparar('2026-06-01', '2026-11-30')).toEqual({
      fecha: '2026-06-30', base: '2026-05-31', enCurso: false,
      actual: '18290.60', anterior: null, diferencia: null,
    });
  });

  it('marzo en curso tras febrero: lee el 28/02 de la serie de febrero', () => {
    const febrero = [{ fecha: '2027-02-28', patrimonio: '1000.00' }];
    const marzo = [{ fecha: '2027-03-31', patrimonio: '1250.50' }];
    expect(compararPatrimonio('2027-03-01', '2027-03-31', marzo, febrero)).toMatchObject({
      base: '2027-02-28', anterior: '1000.00', diferencia: '250.50',
    });
  });

  it('sin la serie (aún cargando o con error): sin comparación', () => {
    expect(compararPatrimonio('2026-09-01', '2026-11-30', undefined, undefined)).toMatchObject({
      actual: null, anterior: null, diferencia: null,
    });
  });
});

describe('compararPatrimonio con una cuenta abierta a mitad de mes', () => {
  it('cierre frente a cierre: el saldo inicial de la cuenta nueva cuenta como subida (la variación de §5 no)', () => {
    // BBVA vale 1.000,00 todo el tiempo. El 15/09 se abre Efectivo con 200,00 de saldo inicial y
    // no hay movimientos. variacion_patrimonial(31/08, 30/09) = 0,00 (el saldo inicial va a la
    // base, ver tests/db/trazabilidad-devoluciones.test.ts); la tarjeta da +200,00.
    const agosto = [{ fecha: '2026-08-31', patrimonio: '1000.00' }];
    const septiembre = [
      { fecha: '2026-09-14', patrimonio: '1000.00' },
      { fecha: '2026-09-15', patrimonio: '1200.00' },
      { fecha: '2026-09-30', patrimonio: '1200.00' },
    ];
    expect(compararPatrimonio('2026-09-01', '2026-12-03', septiembre, agosto)).toMatchObject({
      fecha: '2026-09-30', base: '2026-08-31', actual: '1200.00', anterior: '1000.00', diferencia: '200.00',
    });
  });
});
