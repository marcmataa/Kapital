import { describe, expect, it } from 'vitest';
import type { ProgresoObjetivo } from '../api/inicioApi';
import { estadoObjetivo, objetivosDeInicio } from './objetivos';

const limite = (id: string, actual: string, importe: string, exceso: string | null = null): ProgresoObjetivo => ({
  objetivo_id: id,
  tipo: 'limite_categoria',
  categoria_id: `cat-${id}`,
  importe,
  actual,
  exceso,
  restante: null,
  dias_restantes: 10,
  ahorro_diario_necesario: null,
});

const ahorro = (id: string, actual: string, importe: string, restante: string | null): ProgresoObjetivo => ({
  objetivo_id: id,
  tipo: 'ahorro_mensual',
  categoria_id: null,
  importe,
  actual,
  exceso: null,
  restante,
  dias_restantes: 10,
  ahorro_diario_necesario: restante,
});

const ids = (os: readonly ProgresoObjetivo[]) => os.map((o) => o.objetivo_id);

describe('objetivosDeInicio', () => {
  it('la meta de ahorro va primero aunque llegue la última y vaya menos avanzada', () => {
    const lista = [limite('a', '90.00', '100.00'), limite('b', '50.00', '100.00'), ahorro('s', '0.00', '400.00', '400.00')];
    expect(ids(objetivosDeInicio(lista))).toEqual(['s', 'a', 'b']);
  });

  it('después del ahorro, los límites excedidos (del más pasado al menos) y luego los más próximos a alcanzarse', () => {
    const lista = [
      limite('cerca', '95.00', '100.00'),
      limite('lejos', '10.00', '100.00'),
      limite('pasado-poco', '110.00', '100.00', '10.00'),
      limite('pasado-mucho', '300.00', '100.00', '200.00'),
      ahorro('s', '100.00', '500.00', '400.00'),
    ];
    expect(ids(objetivosDeInicio(lista))).toEqual(['s', 'pasado-mucho', 'pasado-poco']);
    expect(ids(objetivosDeInicio(lista, 5))).toEqual(['s', 'pasado-mucho', 'pasado-poco', 'cerca', 'lejos']);
  });

  it('sin meta de ahorro: excedidos primero y luego por proximidad, hasta 3', () => {
    const lista = [
      limite('a', '20.00', '100.00'),
      limite('b', '80.00', '100.00'),
      limite('c', '150.00', '100.00', '50.00'),
      limite('d', '60.00', '100.00'),
    ];
    expect(ids(objetivosDeInicio(lista))).toEqual(['c', 'b', 'd']);
  });

  it('la proximidad es relativa (actual/importe), no en euros, y exacta en céntimos', () => {
    // 1/3 = 33,33 % frente a 33,34/100 = 33,34 %: gana b por un céntimo.
    const lista = [limite('a', '1.00', '3.00'), limite('b', '33.34', '100.00'), limite('c', '500.00', '10000.00')];
    expect(ids(objetivosDeInicio(lista))).toEqual(['b', 'a', 'c']);
  });

  it('empates: se conserva el orden de llegada (también entre excedidos)', () => {
    const lista = [
      limite('x1', '50.00', '100.00'),
      limite('e1', '200.00', '100.00', '100.00'),
      limite('x2', '100.00', '200.00'),
      limite('e2', '400.00', '200.00', '200.00'),
    ];
    expect(ids(objetivosDeInicio(lista, 4))).toEqual(['e1', 'e2', 'x1', 'x2']);
  });

  it('con 1 o 2 objetivos muestra los que hay; con 0, ninguno', () => {
    expect(ids(objetivosDeInicio([limite('a', '0.00', '100.00')]))).toEqual(['a']);
    expect(ids(objetivosDeInicio([limite('a', '0.00', '100.00'), ahorro('s', '0.00', '100.00', '100.00')]))).toEqual(['s', 'a']);
    expect(objetivosDeInicio([])).toEqual([]);
  });

  it('un ahorro con balance negativo sigue siendo la meta de ahorro (va primero)', () => {
    const lista = [limite('a', '99.00', '100.00'), ahorro('s', '-50.00', '400.00', '450.00')];
    expect(ids(objetivosDeInicio(lista))).toEqual(['s', 'a']);
  });

  it('no muta la entrada', () => {
    const lista = [limite('a', '10.00', '100.00'), limite('b', '90.00', '100.00')];
    objetivosDeInicio(lista);
    expect(ids(lista)).toEqual(['a', 'b']);
  });
});

describe('estadoObjetivo (reglas de progreso de siempre)', () => {
  it('límite: dentro, cerca desde el 80 % y excedido si SQL da exceso', () => {
    expect(estadoObjetivo(limite('a', '79.99', '100.00'))).toBe('dentro');
    expect(estadoObjetivo(limite('a', '80.00', '100.00'))).toBe('cerca');
    expect(estadoObjetivo(limite('a', '100.01', '100.00', '0.01'))).toBe('excedido');
  });

  it('ahorro: conseguido sin restante, negativo con balance < 0 y en camino si no', () => {
    expect(estadoObjetivo(ahorro('s', '500.00', '400.00', null))).toBe('conseguido');
    expect(estadoObjetivo(ahorro('s', '-0.01', '400.00', '400.01'))).toBe('negativo');
    expect(estadoObjetivo(ahorro('s', '0.00', '400.00', '400.00'))).toBe('sinEmpezar');
    // Día 15 de 30: la mitad del mes. 199,99 de 400 va por detrás; 200 ya va en camino.
    expect(estadoObjetivo(ahorro('s', '199.99', '400.00', '200.01'), '2026-11-15')).toBe('detras');
    expect(estadoObjetivo(ahorro('s', '200.00', '400.00', '200.00'), '2026-11-15')).toBe('enCamino');
  });
});
