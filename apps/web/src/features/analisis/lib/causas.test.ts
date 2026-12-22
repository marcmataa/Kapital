import { describe, expect, it } from 'vitest';
import { causaCategoria, fraseValida } from './causas';

const g = (fecha: string, importe: string, comercio: string | null, concepto = 'Compra') => ({
  categoria_id: 'c1',
  concepto,
  comercio,
  importe,
  fecha,
});

describe('causas de «Qué cambió» (punto 1)', () => {
  it('sube: nombra el mayor gasto del mes analizado si explica al menos el 50 %', () => {
    const r = causaCategoria('100.00', '2026-11-01', [g('2026-11-03', '60.00', 'Zara'), g('2026-10-03', '300.00', 'Ikea')]);
    expect(r).toEqual({ causa: { sentido: 'sube', descripcion: 'Zara', importe: '60.00' }, compras: 1, comprasAnterior: 1 });
    expect(causaCategoria('100.00', '2026-11-01', [g('2026-11-03', '49.99', 'Zara')]).causa).toBeNull();
  });

  it('baja: nombra el mayor gasto del mes anterior si no se repite y explica al menos el 50 %', () => {
    const baja = [g('2026-10-12', '45.00', 'Teatro Real'), g('2026-11-02', '5.00', 'Bar')];
    expect(causaCategoria('-80.00', '2026-11-01', baja).causa).toEqual({ sentido: 'baja', descripcion: 'Teatro Real', importe: '45.00' });
    const repetido = [g('2026-10-12', '60.00', 'Teatro Real'), g('2026-11-02', '10.00', 'teatro real')];
    expect(causaCategoria('-80.00', '2026-11-01', repetido).causa).toBeNull();
    expect(causaCategoria('-80.00', '2026-11-01', [g('2026-10-12', '39.99', 'Teatro Real')]).causa).toBeNull();
  });

  it('sin causa cuenta las compras de cada mes', () => {
    const r = causaCategoria('30.00', '2026-11-01', [g('2026-11-01', '10.00', 'A'), g('2026-11-20', '10.00', 'B'), g('2026-10-05', '5.00', null, 'C')]);
    expect(r).toEqual({ causa: null, compras: 2, comprasAnterior: 1 });
  });

  it('la frase de la IA solo vale si nombra esa causa y no usa palabras vacías', () => {
    const causa = { sentido: 'sube' as const, descripcion: 'Zara', importe: '60.00' };
    expect(fraseValida('Una compra en Zara de 60 €.', causa)).toBe(true);
    expect(fraseValida('Un aumento notable por Zara.', causa)).toBe(false);
    expect(fraseValida('Compraste en Zaragoza.', causa)).toBe(false);
    expect(fraseValida('Una compra en Zara.', null)).toBe(false);
  });
});
