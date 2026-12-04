import { Car, CircleEllipsis, House, Monitor, PiggyBank, Scissors, Shirt, ShoppingCart, SquarePlus, Tag, Ticket } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { CLAVES_CATEGORIA } from '@/shared/lib/categorias';
import { ICONO_CATEGORIA, iconoCategoria, iconoObjetivo } from './iconosObjetivo';

const ahorro = { tipo: 'ahorro_mensual' as const };
const limite = { tipo: 'limite_categoria' as const };

describe('iconoObjetivo', () => {
  it('ahorro: la hucha, sea cual sea la categoría', () => {
    expect(iconoObjetivo(ahorro, undefined)).toEqual({ icono: PiggyBank, origen: 'ahorro' });
    expect(iconoObjetivo(ahorro, { clave: 'ocio' }).icono).toBe(PiggyBank);
  });

  it('límite: el icono de la clave de su categoría (ocio → ticket, ropa → camiseta)', () => {
    expect(iconoObjetivo(limite, { clave: 'ocio' })).toEqual({ icono: Ticket, origen: 'ocio' });
    expect(iconoObjetivo(limite, { clave: 'ropa' })).toEqual({ icono: Shirt, origen: 'ropa' });
  });

  it('sin clave (categoría del usuario), clave desconocida o sin categoría: el icono por defecto', () => {
    for (const categoria of [{ clave: null }, { clave: 'inventada' }, {}, undefined]) {
      expect(iconoObjetivo(limite, categoria)).toEqual({ icono: Tag, origen: 'defecto' });
    }
  });

  it('cada clave de categoría por defecto tiene su icono', () => {
    for (const clave of CLAVES_CATEGORIA) expect(ICONO_CATEGORIA[clave]).toBeDefined();
  });
});

describe('iconoCategoria', () => {
  it('por clave (transporte → coche, otros gastos → círculo con puntos, supermercado → carrito)', () => {
    expect(iconoCategoria({ clave: 'transporte' })).toEqual({ icono: Car, origen: 'transporte' });
    expect(iconoCategoria({ clave: 'otros_gastos' })).toEqual({ icono: CircleEllipsis, origen: 'otros_gastos' });
    expect(iconoCategoria({ clave: 'supermercado' })).toEqual({ icono: ShoppingCart, origen: 'supermercado' });
  });

  it('sin clave, por el nombre sin mayúsculas ni acentos', () => {
    expect(iconoCategoria({ clave: null, nombre: 'Vivienda' }).icono).toBe(House);
    expect(iconoCategoria({ clave: null, nombre: 'Salud y farmacia' }).icono).toBe(SquarePlus);
    expect(iconoCategoria({ clave: null, nombre: 'TECNOLOGÍA' }).icono).toBe(Monitor);
    expect(iconoCategoria({ clave: null, nombre: 'Cuidado personal, peluquería y estética' }).icono).toBe(Scissors);
    expect(iconoCategoria({ clave: null, nombre: 'Algo raro' })).toEqual({ icono: Tag, origen: 'defecto' });
  });

  it('la clave manda sobre el nombre', () => {
    expect(iconoCategoria({ clave: 'ocio', nombre: 'Vivienda' }).icono).toBe(Ticket);
  });
});
