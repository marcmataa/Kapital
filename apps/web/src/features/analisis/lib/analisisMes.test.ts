import { describe, expect, it } from 'vitest';
import {
  aceptadosDelMes,
  ajustarImporte,
  barraResultado,
  barrasBalance,
  cambiosPrincipales,
  diferenciaBalance,
  estadoObjetivoMes,
  gastoCambiado,
  estadoPlan,
  itemsPlan,
  mesDelPlanActual,
  vecinosMes,
} from './analisisMes';

// Datos inventados.

describe('vecinosMes', () => {
  it('no avanza más allá del último mes cerrado ni retrocede antes de la primera cuenta', () => {
    expect(vecinosMes('2026-11-01', '2026-12-21', '2026-09-15')).toEqual({ anterior: '2026-10-01', siguiente: null });
    expect(vecinosMes('2026-09-01', '2026-12-21', '2026-09-15')).toEqual({ anterior: null, siguiente: '2026-10-01' });
    expect(vecinosMes('2026-12-01', '2026-12-21', null)).toEqual({ anterior: null, siguiente: null });
  });
});

describe('gastoCambiado', () => {
  it('compara importes exactos; sin dato de hoy no avisa', () => {
    expect(gastoCambiado('1078.75', '1042.75')).toBe(true);
    expect(gastoCambiado('1078.75', '1078.75')).toBe(false);
    expect(gastoCambiado('1078.70', '1078.7')).toBe(false);
    expect(gastoCambiado('1078.75', undefined)).toBe(false);
  });
});

describe('barraResultado', () => {
  it('ingresos mayores: parte común y lo que sobró en la de ingresos', () => {
    expect(barraResultado('1000.00', '875.00')).toEqual({ comun: 87.5, sobrante: 12.5, exceso: 0 });
  });
  it('gastos mayores: la escala es el gasto y el exceso va en la de gastos', () => {
    expect(barraResultado('1000.00', '1250.00')).toEqual({ comun: 80, sobrante: 0, exceso: 20 });
    expect(barraResultado('0.00', '50.00')).toEqual({ comun: 0, sobrante: 0, exceso: 100 });
  });
  it('iguales o los dos a 0: sin tramos de más', () => {
    expect(barraResultado('500.00', '500.00')).toEqual({ comun: 100, sobrante: 0, exceso: 0 });
    expect(barraResultado('0.00', '0.00')).toEqual({ comun: 0, sobrante: 0, exceso: 0 });
  });
  it('gasto neto negativo (más devoluciones que gastos): cuenta como 0', () => {
    expect(barraResultado('100.00', '-20.00')).toEqual({ comun: 0, sobrante: 100, exceso: 0 });
  });
});

describe('diferenciaBalance', () => {
  it('actual − anterior, exacta, también con balances negativos', () => {
    expect(diferenciaBalance('154.12', '-471.88')).toBe('626.00');
    expect(diferenciaBalance('-10.00', '0.10')).toBe('-10.10');
    expect(diferenciaBalance('154.12', null)).toBeNull();
  });
});

describe('barrasBalance', () => {
  it('escala por el mayor valor absoluto y marca los negativos', () => {
    expect(
      barrasBalance([
        { mes: '2026-09-01', balance: '-200.00' },
        { mes: '2026-10-01', balance: '-400.00' },
        { mes: '2026-11-01', balance: '100.00' },
      ]).map((b) => [b.alto, b.negativo]),
    ).toEqual([
      [50, true],
      [100, true],
      [25, false],
    ]);
  });
  it('todo a cero: sin barras', () => {
    expect(barrasBalance([{ mes: '2026-11-01', balance: '0.00' }])[0]?.alto).toBe(0);
  });
});

describe('cambiosPrincipales', () => {
  const fila = (nombre: string, diferencia: string) => ({ nombre, clave: null, gasto: '0.00', gasto_anterior: '0.00', diferencia });
  it('las 4 de mayor variación absoluta, sin las que no cambian, con el largo relativo', () => {
    const r = cambiosPrincipales([fila('A', '-200.00'), fila('B', '100.00'), fila('C', '0.00'), fila('D', '50.00'), fila('E', '-40.00'), fila('F', '1.00')]);
    expect(r.map((c) => [c.nombre, c.largo, c.menos])).toEqual([
      ['A', 100, true],
      ['B', 50, false],
      ['D', 25, false],
      ['E', 20, true],
    ]);
  });
  it('sin mes anterior: vacío', () => {
    expect(cambiosPrincipales([])).toEqual([]);
  });
});

describe('estadoObjetivoMes', () => {
  it('límite: cumplido hasta el importe; superado por encima', () => {
    expect(estadoObjetivoMes({ tipo: 'limite_categoria', importe: '150.00', actual: '150.00' })).toBe('cumplido');
    expect(estadoObjetivoMes({ tipo: 'limite_categoria', importe: '150.00', actual: '150.01' })).toBe('superado');
  });
  it('ahorro: cumplido desde el importe; no alcanzado por debajo (también con balance negativo)', () => {
    expect(estadoObjetivoMes({ tipo: 'ahorro_mensual', importe: '200.00', actual: '200.00' })).toBe('cumplido');
    expect(estadoObjetivoMes({ tipo: 'ahorro_mensual', importe: '200.00', actual: '-5.00' })).toBe('no_alcanzado');
    expect(estadoObjetivoMes({ tipo: 'ahorro_mensual', importe: '200.00', actual: null })).toBeNull();
  });
});

describe('ajustarImporte', () => {
  it('pasos de 5 € a múltiplos de 5, sin bajar de 5 €', () => {
    expect(ajustarImporte('150.00', 1)).toBe('155.00');
    expect(ajustarImporte('150.00', -1)).toBe('145.00');
    expect(ajustarImporte('147.50', 1)).toBe('150.00');
    expect(ajustarImporte('147.50', -1)).toBe('145.00');
    expect(ajustarImporte('5.00', -1)).toBe('5.00');
    expect(ajustarImporte('7.00', -1)).toBe('5.00');
    expect(ajustarImporte('3.00', -1)).toBe('3.00');
    expect(ajustarImporte('3.00', 1)).toBe('5.00');
  });
});

describe('plan del mes en curso (punto 4)', () => {
  it('se edita desde el análisis del último mes cerrado', () => {
    expect(mesDelPlanActual('2026-12-22')).toBe('2026-11-01');
    expect(mesDelPlanActual('2027-01-01')).toBe('2026-12-01');
    expect(estadoPlan('2026-11-01', '2026-12-22')).toBe('editable');
  });
  it('los planes de meses anteriores ya terminaron', () => {
    expect(estadoPlan('2026-10-01', '2026-12-22')).toBe('terminado');
    expect(estadoPlan('2025-11-01', '2026-12-22')).toBe('terminado');
  });
  it('los aceptados que no venían en la propuesta son propios', () => {
    const r = itemsPlan(
      [{ tipo: 'ahorro_mensual', categoria: null, clave: null, importe: '200.00' }],
      [
        { id: 'o1', tipo: 'ahorro_mensual', categoria_id: null, importe: '250.00', mes_plan: '2026-12-01' },
        { id: 'o2', tipo: 'limite_categoria', categoria_id: 'c-ropa', importe: '60.00', mes_plan: '2026-12-01' },
      ],
      '2026-12-01',
      () => null,
      () => 'Ropa',
    );
    expect(r.map((i) => [i.tipo, i.origen, i.aceptado])).toEqual([
      ['ahorro_mensual', 'ia', true],
      ['limite_categoria', 'propio', true],
    ]);
  });
});

describe('itemsPlan', () => {
  const idCategoria = (n: string) => ({ Ocio: 'c-ocio', Compras: 'c-compras' })[n] ?? null;
  const nombreDeId = (id: string) => ({ 'c-ocio': 'Ocio', 'c-viajes': 'Viajes' })[id] ?? null;
  const propuestas = [
    { tipo: 'limite_categoria' as const, categoria: 'Ocio', clave: 'ocio', importe: '150.00' },
    { tipo: 'limite_categoria' as const, categoria: 'Compras', clave: null, importe: '100.00' },
    { tipo: 'ahorro_mensual' as const, categoria: null, clave: null, importe: '200.00' },
  ];

  it('enlaza cada propuesta con su objetivo activo (para actualizarlo sin duplicar)', () => {
    const objetivos = [
      { id: 'o1', tipo: 'limite_categoria', categoria_id: 'c-ocio', importe: '300.00', mes_plan: null },
      { id: 'o2', tipo: 'ahorro_mensual', categoria_id: null, importe: '120.00', mes_plan: '2026-12-01' },
    ];
    const r = itemsPlan(propuestas, objetivos, '2026-12-01', idCategoria, nombreDeId);
    expect(r.map((i) => [i.categoria, i.existente?.id ?? null, i.aceptado, i.propuesto])).toEqual([
      ['Ocio', 'o1', false, '150.00'],
      ['Compras', null, false, '100.00'],
      // Aceptado para diciembre: se muestra el importe aceptado, no el propuesto.
      [null, 'o2', true, '120.00'],
    ]);
  });

  it('los aceptados que ya no están en la propuesta (tras regenerar) se conservan al final', () => {
    const objetivos = [{ id: 'o3', tipo: 'limite_categoria', categoria_id: 'c-viajes', importe: '90.00', mes_plan: '2026-12-01' }];
    const r = itemsPlan(propuestas.slice(0, 1), objetivos, '2026-12-01', idCategoria, nombreDeId);
    expect(r.at(-1)).toMatchObject({ categoria: 'Viajes', aceptado: true, propuesto: '90.00' });
    expect(r).toHaveLength(2);
  });

  it('una categoría que ya no existe no se enlaza con ningún objetivo', () => {
    const r = itemsPlan(
      [{ tipo: 'limite_categoria', categoria: 'Borrada', clave: null, importe: '10.00' }],
      [{ id: 'o4', tipo: 'limite_categoria', categoria_id: null, importe: '1.00', mes_plan: null }],
      '2026-12-01',
      idCategoria,
      nombreDeId,
    );
    expect(r[0]).toMatchObject({ categoriaId: null, existente: null });
  });
});

describe('aceptadosDelMes', () => {
  it('solo los objetivos aceptados para el mes en curso', () => {
    const progreso = [{ objetivo_id: 'o1' }, { objetivo_id: 'o2' }];
    const objetivos = [
      { id: 'o1', tipo: 'ahorro_mensual', categoria_id: null, importe: '1.00', mes_plan: '2026-12-01' },
      { id: 'o2', tipo: 'limite_categoria', categoria_id: 'c', importe: '1.00', mes_plan: '2026-11-01' },
    ];
    expect(aceptadosDelMes(progreso, objetivos, '2026-12-01')).toEqual([{ objetivo_id: 'o1' }]);
  });
});
