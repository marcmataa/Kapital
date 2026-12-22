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

  it('noviembre 2026: una bajada nunca se atribuye con la frase guardada de la IA', () => {
    // Deporte bajó 27,15 €; el pádel (33,21 €) fue el 27 de octubre y no se repite en noviembre.
    const gastos = [
      g('2026-10-27', '33.21', 'Pádel Indoor Chamartín'),
      g('2026-10-16', '31.45', 'Myprotein'),
      g('2026-11-27', '33.37', 'Myprotein'),
      g('2026-11-08', '32.59', 'Decathlon'),
    ];
    const r = causaCategoria('-27.15', '2026-11-01', gastos);
    expect(r.causa).toEqual({ sentido: 'baja', descripcion: 'Pádel Indoor Chamartín', importe: '33.21' });
    expect(fraseValida('Ha bajado por un gasto en Pádel Indoor Chamartín: 33,21 €.', r.causa)).toBe(false);
    // Nunca un gasto del mes analizado explica una bajada, aunque sea el mayor.
    expect(causaCategoria('-27.15', '2026-11-01', [g('2026-11-02', '90.00', 'Pádel Indoor Chamartín')]).causa).toBeNull();
  });
});
