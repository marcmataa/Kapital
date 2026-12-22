import { describe, expect, it } from 'vitest';
import { causaCambio, causasCambios, descripcionDe } from '../../supabase/functions/_shared/analisis/movimientos.ts';

const g = (descripcion: string, importe: string) => ({ descripcion, importe });

describe('causas de «Qué cambió», decididas en código (punto 1)', () => {
  it('sube: el mayor gasto del mes analizado si explica al menos el 50 % de la subida', () => {
    expect(causaCambio('100.00', [g('Zara', '50.00'), g('Mango', '20.00')], [])).toEqual({ sentido: 'sube', descripcion: 'Zara', importe: '50.00' });
    expect(causaCambio('100.00', [g('Zara', '49.99')], [])).toBeNull();
    // Un gasto del mes anterior nunca explica una subida.
    expect(causaCambio('100.00', [g('Zara', '10.00')], [g('Ikea', '300.00')])).toBeNull();
  });

  it('baja: el mayor gasto del mes anterior si no se repite y explica al menos el 50 % de la bajada', () => {
    expect(causaCambio('-80.00', [g('Bar Pepe', '5.00')], [g('Teatro Real', '40.00')])).toEqual({
      sentido: 'baja',
      descripcion: 'Teatro Real',
      importe: '40.00',
    });
    expect(causaCambio('-80.00', [g('teatro real', '10.00')], [g('Teatro Real', '60.00')])).toBeNull();
    expect(causaCambio('-80.00', [], [g('Teatro Real', '39.99')])).toBeNull();
    // Un gasto del mes analizado nunca explica una bajada.
    expect(causaCambio('-80.00', [g('Teatro Real', '90.00')], [])).toBeNull();
  });

  it('sin cambio no hay causa', () => {
    expect(causaCambio('0.00', [g('A', '10.00')], [g('B', '10.00')])).toBeNull();
  });

  it('por categoría, separando los meses por fecha y con el comercio (o el concepto) recortado', () => {
    const filas = [
      { categoria_id: 'c1', concepto: 'Compra', comercio: 'Decathlon', importe: '120.00', fecha: '2026-11-05' },
      { categoria_id: 'c1', concepto: 'Compra', comercio: null, importe: '10.00', fecha: '2026-10-05' },
      { categoria_id: 'c2', concepto: 'Cena de empresa', comercio: null, importe: '90.00', fecha: '2026-10-20' },
    ];
    const r = causasCambios(
      filas,
      [
        { id: 'c1', nombre: 'Deporte', diferencia: '110.00' },
        { id: 'c2', nombre: 'Restaurantes', diferencia: '-90.00' },
      ],
      '2026-11-01',
    );
    expect(r).toEqual([
      { categoria: 'Deporte', sentido: 'sube', descripcion: 'Decathlon', importe: '120.00' },
      { categoria: 'Restaurantes', sentido: 'baja', descripcion: 'Cena de empresa', importe: '90.00' },
    ]);
    expect(descripcionDe({ concepto: 'x'.repeat(60), comercio: '  ' })).toHaveLength(40);
  });
});
