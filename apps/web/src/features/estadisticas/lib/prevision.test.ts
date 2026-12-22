import { describe, expect, it } from 'vitest';
import { gastosFijos, nominaPendiente, redondearAlEuro, ritmoSinFijos, type MovimientoRango } from './prevision';

const g = (fecha: string, concepto: string, importe: string, comercio: string | null = null): MovimientoRango => ({
  fecha,
  tipo: 'gasto',
  concepto,
  comercio,
  categoria_id: null,
  importe,
});
const ing = (fecha: string, categoria: string, importe: string): MovimientoRango => ({
  fecha,
  tipo: 'ingreso',
  concepto: 'Ingreso',
  comercio: null,
  categoria_id: categoria,
  importe,
});

const MOVIMIENTOS = [
  // Fijo: mismo concepto los dos meses anteriores, a ±10 % (460 está a 2,2 % de 450).
  g('2026-12-01', 'Alquiler', '450.00'),
  g('2026-11-01', 'alquiler ', '450.00'),
  g('2026-10-01', 'Alquiler', '460.00'),
  // Fijo por comercio, aunque cambie el concepto.
  g('2026-12-05', 'Cuota diciembre', '30.00', 'Gimnasio'),
  g('2026-11-05', 'Cuota noviembre', '32.00', 'Gimnasio'),
  g('2026-10-05', 'Cuota octubre', '28.00', 'gimnasio'),
  // No fijo: falta en octubre.
  g('2026-12-03', 'Netflix', '12.99'),
  g('2026-11-03', 'Netflix', '12.99'),
  // No fijo: en noviembre se va más de un 10 %.
  g('2026-12-10', 'Luz', '40.00'),
  g('2026-11-10', 'Luz', '50.00'),
  g('2026-10-10', 'Luz', '40.00'),
];

describe('gastosFijos', () => {
  it('marca como fijo el mismo concepto o comercio de los 2 meses anteriores a ±10 %', () => {
    expect(gastosFijos(MOVIMIENTOS, '2026-12-01').map((f) => f.importe)).toEqual(['450.00', '30.00']);
  });

  it('el 10 % exacto todavía cuenta; un céntimo más, no', () => {
    const base = [g('2026-12-01', 'A', '100.00'), g('2026-10-01', 'A', '100.00')];
    expect(gastosFijos([...base, g('2026-11-01', 'A', '110.00')], '2026-12-01')).toHaveLength(1);
    expect(gastosFijos([...base, g('2026-11-01', 'A', '110.01')], '2026-12-01')).toHaveLength(0);
  });
});

describe('ritmoSinFijos', () => {
  it('previsión = fijos + (neto − fijos) / días × días del mes; al día = (neto − fijos) / días', () => {
    // Neto 1.162,91 €, fijos 480 € → variable 682,91 € en 22 días de 31.
    const r = ritmoSinFijos('1162.91', gastosFijos(MOVIMIENTOS, '2026-12-01'), 22, 31);
    expect(r).toEqual({
      fijos: '480.00',
      // 68.291 / 22 = 3.104,136… céntimos → 31,04 €
      alDia: '31.04',
      // 68.291 × 31 / 22 = 96.228,3… → 962,28 € + 480 €
      prevision: '1442.28',
    });
  });

  it('sin fijos es la proyección lineal; las mitades se redondean alejándose de cero', () => {
    expect(ritmoSinFijos('100.01', [], 2, 30)).toEqual({
      fijos: '0.00',
      alDia: '50.01',
      prevision: '1500.15',
    });
  });

  it('mes cerrado: días transcurridos = días del mes, la previsión es el gasto neto', () => {
    expect(ritmoSinFijos('930.00', [g('2026-11-01', 'Alquiler', '450.00')], 30, 30)?.prevision).toBe('930.00');
  });

  it('sin días transcurridos no hay ritmo', () => {
    expect(ritmoSinFijos('10.00', [], 0, 31)).toBeNull();
  });

  it('redondea al euro solo para mostrar', () => {
    expect(redondearAlEuro('1464.50')).toBe('1465.00');
    expect(redondearAlEuro('1464.49')).toBe('1464.00');
  });
});

describe('nominaPendiente', () => {
  const NOMINA = new Set(['nomina']);
  const previas = [ing('2026-11-28', 'nomina', '1850.00'), ing('2026-10-29', 'nomina', '1840.00')];

  it('avisa en el mes en curso con la nómina del mes anterior', () => {
    expect(nominaPendiente(previas, NOMINA, '2026-12-01', true)).toEqual({
      importe: '1850.00',
      fecha: '2026-11-28',
    });
  });

  it('no avisa si ya ha entrado, en un mes cerrado o si faltó en uno de los 2 meses anteriores', () => {
    expect(nominaPendiente([...previas, ing('2026-12-20', 'nomina', '1850.00')], NOMINA, '2026-12-01', true)).toBeNull();
    expect(nominaPendiente(previas, NOMINA, '2026-12-01', false)).toBeNull();
    expect(nominaPendiente(previas.slice(0, 1), NOMINA, '2026-12-01', true)).toBeNull();
    expect(nominaPendiente([...previas, ing('2026-11-15', 'otros', '9000.00')], NOMINA, '2026-12-01', true)?.importe).toBe('1850.00');
  });
});
