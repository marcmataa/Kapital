import { describe, expect, it } from 'vitest';
import { rangoAnterior, rangoDePeriodo, tramoResumen } from './periodo';
import { repartirGastoCategorias } from './reparto-categorias';

describe('periodos de la lista (meses naturales, reglas secciones 7 y 8)', () => {
  const HOY = '2026-12-12';
  const DESDE_SIEMPRE = '2020-01-01';

  it('este mes: del 1 a hoy, contra el mes anterior del 1 al mismo día', () => {
    expect(rangoDePeriodo('mes', HOY)).toEqual({ desde: '2026-12-01', hasta: '2026-12-12' });
    expect(rangoAnterior('mes', HOY, DESDE_SIEMPRE)).toEqual({ desde: '2026-11-01', hasta: '2026-11-12' });
  });

  it("este mes con d' (sección 11): el 31/10 contra el 30/09; el 29/03/2027 contra el 28/02/2027", () => {
    expect(rangoAnterior('mes', '2026-10-31', DESDE_SIEMPRE)).toEqual({ desde: '2026-09-01', hasta: '2026-09-30' });
    expect(rangoAnterior('mes', '2027-03-29', DESDE_SIEMPRE)).toEqual({ desde: '2027-02-01', hasta: '2027-02-28' });
    // El mes anterior cruza de año.
    expect(rangoAnterior('mes', '2027-01-31', DESDE_SIEMPRE)).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' });
  });

  it('mes pasado: mes completo contra mes completo', () => {
    expect(rangoDePeriodo('mes_pasado', HOY)).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' });
    expect(rangoAnterior('mes_pasado', HOY, DESDE_SIEMPRE)).toEqual({ desde: '2026-10-01', hasta: '2026-10-31' });
  });

  it('últimos 3 y 6 meses: meses naturales hasta hoy, contra los anteriores hasta el mismo día', () => {
    expect(rangoDePeriodo('3m', HOY)).toEqual({ desde: '2026-10-01', hasta: '2026-12-12' });
    expect(rangoAnterior('3m', HOY, DESDE_SIEMPRE)).toEqual({ desde: '2026-07-01', hasta: '2026-09-12' });
    expect(rangoDePeriodo('6m', HOY)).toEqual({ desde: '2026-07-01', hasta: '2026-12-12' });
    expect(rangoAnterior('6m', HOY, DESDE_SIEMPRE)).toEqual({ desde: '2026-01-01', hasta: '2026-06-12' });
    // 31 de mayo: el tramo anterior acaba el 28 de febrero (no existe el 31).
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

  it('sin tramo anterior completo en los datos, no hay comparación (sección 8: misma longitud)', () => {
    // Los datos empiezan el 15/11: noviembre sería un tramo parcial.
    expect(rangoAnterior('mes', HOY, '2026-11-15')).toBeNull();
    expect(rangoAnterior('mes', HOY, '2026-11-01')).toEqual({ desde: '2026-11-01', hasta: '2026-11-12' });
    // Menos de 12 meses de datos: no hay interanual.
    expect(rangoAnterior('anio', HOY, '2025-06-01')).toBeNull();
    expect(rangoAnterior('mes', HOY, null)).toBeNull();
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
