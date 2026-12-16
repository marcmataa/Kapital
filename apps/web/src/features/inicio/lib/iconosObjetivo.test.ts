import { PiggyBank, Shirt, Tag, Wine } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { iconoCategoria, iconoObjetivo } from './iconosObjetivo';

const ahorro = { tipo: 'ahorro_mensual' as const };
const limite = { tipo: 'limite_categoria' as const };

describe('iconoObjetivo', () => {
  it('ahorro: la hucha, sea cual sea la categoría', () => {
    expect(iconoObjetivo(ahorro, undefined)).toEqual({ icono: PiggyBank, origen: 'ahorro' });
    expect(iconoObjetivo(ahorro, { clave: 'ocio' }).icono).toBe(PiggyBank);
  });

  it('límite: el icono de su categoría (por defecto, el de su clave)', () => {
    expect(iconoObjetivo(limite, { clave: 'ocio', icono: '🎉' })).toEqual({ icono: Wine, origen: 'wine' });
    expect(iconoObjetivo(limite, { clave: 'ropa' })).toEqual({ icono: Shirt, origen: 'shirt' });
  });

  it('límite: si se cambia el icono de la categoría, cambia el del objetivo', () => {
    expect(iconoObjetivo(limite, { clave: 'ocio', icono: 'gift' }).origen).toBe('gift');
  });

  it('sin icono reconocible ni clave, o sin categoría: la etiqueta', () => {
    for (const categoria of [{ clave: null }, { clave: 'inventada' }, {}, undefined]) {
      expect(iconoObjetivo(limite, categoria)).toEqual({ icono: Tag, origen: 'tag' });
    }
    expect(iconoCategoria({ clave: null, icono: '🦄' }).origen).toBe('tag');
  });
});
