import { PiggyBank, Shirt, Tag, Ticket } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { CLAVES_CATEGORIA } from '@/shared/lib/categorias';
import { ICONO_CATEGORIA, iconoObjetivo } from './iconosObjetivo';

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
