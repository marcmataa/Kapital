import { describe, expect, it } from 'vitest';
import { claveIconoDe, iconoDeEmoji } from './iconosCategoria';

describe('conversión de emoji a icono', () => {
  it('los emojis conocidos (con o sin selector de variante o tono de piel) pasan a su icono', () => {
    expect(iconoDeEmoji('🍽️')).toBe('utensils-crossed');
    expect(iconoDeEmoji('🎉')).toBe('wine');
    expect(iconoDeEmoji('🏃‍♂️')).toBe('dumbbell');
    expect(iconoDeEmoji('💇🏽')).toBe('scissors');
    expect(iconoDeEmoji('✈️')).toBe('plane');
    expect(iconoDeEmoji('🛍️')).toBe('shopping-bag');
    expect(iconoDeEmoji('🩺')).toBe('heart-pulse');
  });

  it('un emoji desconocido, vacío o null: la etiqueta genérica', () => {
    for (const emoji of ['🦄', '', '   ', null, undefined, 'xyz']) expect(iconoDeEmoji(emoji)).toBe('tag');
  });

  it('categoría: icono elegido > icono de su clave de onboarding > emoji > etiqueta', () => {
    expect(claveIconoDe({ icono: 'gift', clave: 'ocio' })).toBe('gift');
    expect(claveIconoDe({ icono: '🛍️', clave: 'otros_gastos' })).toBe('package');
    expect(claveIconoDe({ icono: '🛍️', clave: null })).toBe('shopping-bag');
    expect(claveIconoDe({ icono: '🦄', clave: null })).toBe('tag');
    expect(claveIconoDe(undefined)).toBe('tag');
  });
});
