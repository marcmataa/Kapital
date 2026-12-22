import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderConApp } from '@/test/render';
import { serieDiaria, type FilaDia } from '../lib/agregaciones';
import { GraficoDiario } from './GraficoDiario';

/*
 * Interiores de los gráficos de Estadísticas: ejes redondos, barras negativas bajo el cero,
 * hoy en contorno discontinuo y ayuda en un icono. Datos inventados.
 */

const normal = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const etiquetasEje = (el: HTMLElement) =>
  [...(el.previousElementSibling?.querySelectorAll('span') ?? [])].map((s) => normal(s.textContent));
/** '33.3333%' → 33.3333 (coordenada de dibujo, no dinero). */
const pct = (v: string) => Number(v.replace('%', ''));

const FILAS: FilaDia[] = [
  { fecha: '2026-10-02', gastos: '270.00', devoluciones: '0.00', gasto_neto: '270.00', ingresos: '0.00', movimientos: [] },
  // Día con más devoluciones que gastos: gasto neto negativo.
  { fecha: '2026-10-05', gastos: '10.00', devoluciones: '40.00', gasto_neto: '-30.00', ingresos: '0.00', movimientos: [] },
  // Un día alto: el de 270 € no dobla al segundo y no se corta.
  { fecha: '2026-10-12', gastos: '150.00', devoluciones: '0.00', gasto_neto: '150.00', ingresos: '0.00', movimientos: [] },
  { fecha: '2026-10-19', gastos: '12.35', devoluciones: '0.00', gasto_neto: '12.35', ingresos: '0.00', movimientos: [] },
];

describe('GraficoDiario · eje y barras', () => {
  const pintar = () =>
    renderConApp(<GraficoDiario dias={serieDiaria(FILAS, '2026-10-01', '2026-10-19')} modo="gastos" nombreMes="Octubre de 2026" />);

  it('eje con números redondos (−30 a 270 € → −200 / 0 / 200 / 400 €)', () => {
    pintar();
    expect(etiquetasEje(screen.getByTestId('superficie-diario').parentElement as HTMLElement)).toEqual([
      '-200 €',
      '0 €',
      '200 €',
      '400 €',
    ]);
  });

  it('un día en negativo dibuja su barra por debajo de la línea del cero', () => {
    pintar();
    const superficie = screen.getByTestId('superficie-diario');
    const cero = superficie.querySelector<HTMLElement>('[data-cero="true"]');
    expect(cero).not.toBeNull();
    const posCero = pct(cero?.style.bottom ?? '');
    const barra = (dia: number) => superficie.querySelector<HTMLElement>(`[data-dia="${dia}"] span > span`);
    expect(barra(5)).toHaveClass('bg-negativo');
    expect(pct(barra(5)?.style.bottom ?? '') + pct(barra(5)?.style.height ?? '')).toBeCloseTo(posCero, 3);
    expect(pct(barra(5)?.style.height ?? '')).toBeGreaterThan(0);
    expect(pct(barra(2)?.style.bottom ?? '')).toBeCloseTo(posCero, 3);
  });

  it('hoy es provisional: solo el contorno, discontinuo', () => {
    pintar();
    const hoy = screen.getByTestId('superficie-diario').querySelector('[data-provisional="true"]');
    expect(hoy).toHaveClass('border-dashed');
    expect(hoy).not.toHaveClass('bg-gasto');
  });

  it('la ayuda de uso es un icono (i), no un párrafo repetido', () => {
    pintar();
    expect(screen.getByRole('button', { name: 'Cómo leer el gráfico' })).toBeInTheDocument();
    expect(screen.queryByText(/Pasa el ratón o el dedo/)).not.toBeInTheDocument();
  });
});

