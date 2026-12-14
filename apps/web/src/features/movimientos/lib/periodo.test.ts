import { describe, expect, it } from 'vitest';
import { rangoAnterior, rangoDePeriodo, tramoResumen } from './periodo';
import { mediaDiaria } from './media';
import { repartirGastoCategorias } from './reparto-categorias';

describe('periodos de la lista (reglas, sección 8: misma longitud y mismo tipo)', () => {
  const HOY = '2026-12-12';
  const DESDE_SIEMPRE = '2020-01-01';

  it('últimos 7 días: hoy y los 6 anteriores, contra los 7 de justo antes', () => {
    expect(rangoDePeriodo('7d', HOY)).toEqual({ desde: '2026-12-06', hasta: '2026-12-12' });
    expect(rangoAnterior('7d', HOY, DESDE_SIEMPRE)).toEqual({ desde: '2026-11-29', hasta: '2026-12-05' });
  });

  it('últimos 30 días: hoy y los 29 anteriores, contra los 30 de justo antes (cruzando de año)', () => {
    expect(rangoDePeriodo('30d', HOY)).toEqual({ desde: '2026-11-13', hasta: '2026-12-12' });
    expect(rangoAnterior('30d', HOY, DESDE_SIEMPRE)).toEqual({ desde: '2026-10-14', hasta: '2026-11-12' });
    expect(rangoDePeriodo('30d', '2027-01-10')).toEqual({ desde: '2026-12-12', hasta: '2027-01-10' });
  });

  it('últimos 3 meses: del día siguiente al mismo día de hace 3 meses hasta hoy, contra los 3 anteriores', () => {
    expect(rangoDePeriodo('3m', HOY)).toEqual({ desde: '2026-09-13', hasta: '2026-12-12' });
    expect(rangoAnterior('3m', HOY, DESDE_SIEMPRE)).toEqual({ desde: '2026-06-13', hasta: '2026-09-12' });
    // 31 de mayo: hace 3 meses no hay 31 de febrero (se toma el 28), como la regla d' de la sección 7.
    expect(rangoDePeriodo('3m', '2027-05-31')).toEqual({ desde: '2027-03-01', hasta: '2027-05-31' });
    expect(rangoAnterior('3m', '2027-05-31', DESDE_SIEMPRE)).toEqual({ desde: '2026-12-01', hasta: '2027-02-28' });
  });

  it('este año: del 1 de enero a hoy, contra el mismo tramo del año anterior', () => {
    expect(rangoDePeriodo('anio', HOY)).toEqual({ desde: '2026-01-01', hasta: '2026-12-12' });
    expect(rangoAnterior('anio', HOY, DESDE_SIEMPRE)).toEqual({ desde: '2025-01-01', hasta: '2025-12-12' });
    expect(rangoAnterior('anio', '2028-02-29', DESDE_SIEMPRE)).toEqual({ desde: '2027-01-01', hasta: '2027-02-28' });
  });

  it('todo: sin fechas ni comparación', () => {
    expect(rangoDePeriodo('todo', HOY)).toBeNull();
    expect(rangoAnterior('todo', HOY, DESDE_SIEMPRE)).toBeNull();
  });

  it('sin tramo anterior completo en los datos, no hay comparación', () => {
    // Los datos empiezan el 20/10: el tramo anterior de 30 días (14/10 – 12/11) sería parcial.
    expect(rangoAnterior('30d', HOY, '2026-10-20')).toBeNull();
    expect(rangoAnterior('30d', HOY, '2026-10-14')).toEqual({ desde: '2026-10-14', hasta: '2026-11-12' });
    // Menos de 12 meses de datos: no hay interanual.
    expect(rangoAnterior('anio', HOY, '2025-06-01')).toBeNull();
    expect(rangoAnterior('7d', HOY, null)).toBeNull();
  });

  it('tramo del resumen: sin inicio, el primer día con datos; sin final, hoy', () => {
    expect(tramoResumen({ desde: null, hasta: null }, HOY, '2025-03-10')).toEqual({ desde: '2025-03-10', hasta: HOY });
    expect(tramoResumen({ desde: '2026-10-01', hasta: null }, HOY, null)).toEqual({ desde: '2026-10-01', hasta: HOY });
    expect(tramoResumen({ desde: null, hasta: null }, HOY, null)).toBeNull();
    expect(tramoResumen({ desde: '2027-01-01', hasta: null }, HOY, null)).toBeNull();
  });
});

describe('gráfico de gasto por categoría (sección 8)', () => {
  const fila = (id: string, gasto: string) => ({ categoria_id: id, nombre: id, color: '#000', gasto });

  it('solo categorías con gasto positivo; el % es sobre su suma y no lleva la negativa', () => {
    const r = repartirGastoCategorias([fila('ocio', '60.00'), fila('super', '40.00'), fila('viajes', '-20.00'), fila('cero', '0.00')]);
    expect(r.map((p) => [p.id, p.importe, p.porcentaje])).toEqual([
      ['ocio', '60.00', '60.0000'],
      ['super', '40.00', '40.0000'],
    ]);
  });

  it('de mayor a menor; a partir de 4, las pequeñas se agrupan en «Otras» con su suma exacta', () => {
    const r = repartirGastoCategorias([
      fila('a', '0.10'),
      fila('b', '300.00'),
      fila('c', '0.20'),
      fila('d', '200.00'),
      fila('e', '100.00'),
    ]);
    expect(r.map((p) => [p.id, p.nombre, p.importe])).toEqual([
      ['b', 'b', '300.00'],
      ['d', 'd', '200.00'],
      ['e', 'e', '100.00'],
      ['otros', null, '0.30'],
    ]);
    // 0,10 + 0,20 = 0,30 exacto (sin float).
    expect(r[3]?.centimos).toBe(30n);
  });

  it('sin gasto positivo no hay porciones', () => {
    expect(repartirGastoCategorias([fila('x', '-5.00')])).toEqual([]);
  });
});

describe('media diaria (solo para mostrar)', () => {
  it('en céntimos enteros, redondeada al céntimo con las mitades alejándose de cero', () => {
    expect(mediaDiaria('3900.00', 30)).toBe('130.00');
    // 100,00 / 3 = 33,333… → 33,33; 0,05 / 2 = 0,025 → 0,03
    expect(mediaDiaria('100.00', 3)).toBe('33.33');
    expect(mediaDiaria('0.05', 2)).toBe('0.03');
    expect(mediaDiaria('-0.05', 2)).toBe('-0.03');
  });

  it('sin días no hay media', () => {
    expect(mediaDiaria('10.00', 0)).toBeNull();
  });
});
