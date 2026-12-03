import { describe, expect, it } from 'vitest';
import { cuentasDeInicio, cuentasDelDesglose, type CuentaDesglose } from './desglose';

const cuenta = (c: Partial<CuentaDesglose> & Pick<CuentaDesglose, 'id'>): CuentaDesglose => ({
  nombre: c.id,
  tipo: 'banco',
  entidad: null,
  color: null,
  emoji: null,
  es_principal: false,
  orden: 0,
  fecha_inicial: '2026-01-01',
  fecha_cierre: null,
  valor: '100.00',
  ...c,
});

const ids = (cs: readonly CuentaDesglose[]) => cs.map((c) => c.id);

describe('cuentasDelDesglose', () => {
  it('principal primero, luego por `orden` (creación) y el efectivo al final, sin mutar la entrada', () => {
    const cuentas = [
      cuenta({ id: 'efectivo', tipo: 'efectivo', orden: 0 }),
      cuenta({ id: 'broker', tipo: 'inversion', orden: 3 }),
      cuenta({ id: 'principal', es_principal: true, orden: 5 }),
      cuenta({ id: 'otro', orden: 1 }),
    ];
    expect(ids(cuentasDelDesglose(cuentas, '2026-10-19'))).toEqual(['principal', 'otro', 'broker', 'efectivo']);
    expect(ids(cuentas)).toEqual(['efectivo', 'broker', 'principal', 'otro']);
  });

  it('fuera la cuenta que aún no existía en la fecha (valor NULL o fecha_inicial posterior)', () => {
    const cuentas = [
      cuenta({ id: 'vieja' }),
      cuenta({ id: 'nueva', fecha_inicial: '2026-10-05', valor: null }),
      cuenta({ id: 'mismo-dia', fecha_inicial: '2026-09-30' }),
    ];
    expect(ids(cuentasDelDesglose(cuentas, '2026-09-30'))).toEqual(['vieja', 'mismo-dia']);
  });

  it('cierre del 30/09: una cuenta cerrada después sí sale; la cerrada antes o ese mismo día, no', () => {
    const cuentas = [
      cuenta({ id: 'cerrada-oct', fecha_cierre: '2026-10-10', orden: 1 }),
      cuenta({ id: 'cerrada-ago', fecha_cierre: '2026-08-31', valor: '0.00', orden: 2 }),
      cuenta({ id: 'cerrada-ese-dia', fecha_cierre: '2026-09-30', valor: '0.00', orden: 3 }),
    ];
    expect(ids(cuentasDelDesglose(cuentas, '2026-09-30'))).toEqual(['cerrada-oct']);
  });

  it('conserva los valores negativos tal cual (texto de SQL)', () => {
    const [pasivo] = cuentasDelDesglose([cuenta({ id: 'tarjeta', tipo: 'pasivo', valor: '-250.40' })], '2026-10-19');
    expect(pasivo?.valor).toBe('-250.40');
  });
});

describe('cuentasDeInicio (tarjeta «Cuentas y efectivo», hasta 6 posiciones)', () => {
  const bancos = (n: number) => Array.from({ length: n }, (_, i) => cuenta({ id: `b${i + 1}`, orden: i + 1 }));
  const efectivo = cuenta({ id: 'efectivo', tipo: 'efectivo', clave: 'efectivo', orden: 0 });

  it('6 o menos: todas, en su orden y sin ocultas', () => {
    const cuentas = [...bancos(5), efectivo];
    expect(ids(cuentasDeInicio(cuentas).visibles)).toEqual(['b1', 'b2', 'b3', 'b4', 'b5', 'efectivo']);
    expect(cuentasDeInicio(cuentas).ocultas).toBe(0);
    expect(cuentasDeInicio(bancos(2))).toEqual({ visibles: bancos(2), ocultas: 0 });
  });

  it('más de 6 con Efectivo: 5 en su orden + Efectivo (que por orden quedaría fuera)', () => {
    const cuentas = [...bancos(10), efectivo];
    const { visibles, ocultas } = cuentasDeInicio(cuentas);
    expect(ids(visibles)).toEqual(['b1', 'b2', 'b3', 'b4', 'b5', 'efectivo']);
    expect(ocultas).toBe(5);
  });

  it('el Efectivo conserva su posición del orden si no está al final', () => {
    const cuentas = [bancos(1)[0]!, efectivo, ...bancos(8).slice(1)];
    expect(ids(cuentasDeInicio(cuentas).visibles)).toEqual(['b1', 'efectivo', 'b2', 'b3', 'b4', 'b5']);
  });

  it('más de 6 sin Efectivo: las 6 primeras', () => {
    const { visibles, ocultas } = cuentasDeInicio(bancos(9));
    expect(ids(visibles)).toEqual(['b1', 'b2', 'b3', 'b4', 'b5', 'b6']);
    expect(ocultas).toBe(3);
  });

  it('Efectivo renombrado (clave null): se reconoce por su tipo; si hay dos, se reserva el de la clave', () => {
    const renombrado = cuenta({ id: 'caja', tipo: 'efectivo', clave: null, orden: 0 });
    expect(ids(cuentasDeInicio([...bancos(7), renombrado]).visibles)).toEqual(['b1', 'b2', 'b3', 'b4', 'b5', 'caja']);
    expect(ids(cuentasDeInicio([...bancos(7), renombrado, efectivo]).visibles)).toEqual(['b1', 'b2', 'b3', 'b4', 'b5', 'efectivo']);
  });

  it('no muta la entrada', () => {
    const cuentas = [...bancos(8), efectivo];
    cuentasDeInicio(cuentas);
    expect(ids(cuentas)).toEqual(['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8', 'efectivo']);
  });
});
