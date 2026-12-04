import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderConApp } from '@/test/render';
import { ResumenMes, tonoBalance } from './ResumenMes';

const RESUMEN = { ingresos: '3420.00', gastos_netos: '961.68', balance: '2458.32', ahorro_pct: '71.9' };

describe('ResumenMes', () => {
  it('tarjeta baja: Ingresos | Gasto neto | Balance, título sobre su importe, sin variación ni tasa de ahorro', () => {
    renderConApp(<ResumenMes hoy="2026-10-19" mes="2026-10-19" resumenActual={RESUMEN} />);
    const region = screen.getByRole('region', { name: 'Resumen del mes' });
    expect(within(region).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Ingresos', 'Gasto neto', 'Balance']);
    expect(region.firstElementChild).toHaveClass('grid-cols-3', 'divide-x');
    expect(screen.getByTestId('kpi-ingresos-valor')).toHaveTextContent(/^3\.420,00\s€$/);
    expect(screen.getByTestId('kpi-gastos-valor')).toHaveTextContent(/^961,68\s€$/);
    expect(region.textContent).not.toMatch(/%|Tasa de ahorro|Sin datos del mes anterior|Gastos netos/);
    expect(region.querySelector('svg')).toBeNull();
    // El importe nunca se recorta: una línea, sin truncate.
    for (const id of ['kpi-ingresos-valor', 'kpi-gastos-valor', 'kpi-balance-valor']) {
      expect(screen.getByTestId(id)).toHaveClass('whitespace-nowrap');
      expect(screen.getByTestId(id)).not.toHaveClass('truncate');
    }
  });

  it('cada columna entera es el enlace de antes, con nombre accesible y 44 px de alto como mínimo', () => {
    renderConApp(<ResumenMes hoy="2026-10-19" mes="2026-10-19" resumenActual={RESUMEN} />);
    const ingresos = screen.getByRole('link', { name: /^Ingresos: 3\.420,00\s€\. Ver los movimientos$/ });
    expect(ingresos).toHaveAttribute('href', '/movimientos?tipo=ingreso&desde=2026-10-01&hasta=2026-10-19');
    expect(ingresos).toHaveClass('min-h-11');
    expect(ingresos).toContainElement(screen.getByTestId('kpi-ingresos-valor'));
    expect(screen.getByRole('link', { name: /^Gasto neto:/ })).toHaveAttribute('href', '/movimientos?desde=2026-10-01&hasta=2026-10-19');
    expect(screen.getByRole('link', { name: /^Balance:/ })).toHaveAttribute('href', '/movimientos?desde=2026-10-01&hasta=2026-10-19');
  });

  it('mes cerrado: los enlaces llevan el mes entero', () => {
    renderConApp(<ResumenMes hoy="2026-10-19" mes="2026-09-01" resumenActual={RESUMEN} />);
    expect(screen.getByRole('link', { name: /^Ingresos:/ })).toHaveAttribute(
      'href',
      '/movimientos?tipo=ingreso&desde=2026-09-01&hasta=2026-09-30',
    );
  });

  it('en inglés y en catalán: «Net spending» y «Despesa neta»', () => {
    const { unmount } = renderConApp(<ResumenMes hoy="2026-10-19" mes="2026-10-19" resumenActual={RESUMEN} />, { idioma: 'en' });
    expect(screen.getByRole('heading', { name: 'Net spending' })).toBeInTheDocument();
    unmount();
    renderConApp(<ResumenMes hoy="2026-10-19" mes="2026-10-19" resumenActual={RESUMEN} />, { idioma: 'ca' });
    expect(screen.getByRole('heading', { name: 'Despesa neta' })).toBeInTheDocument();
  });
});

describe('ResumenMes · balance (sección 3)', () => {
  it('color del balance por céntimos exactos: verde > 0, rojo < 0, texto normal = 0', () => {
    expect(tonoBalance('0.01')).toBe('text-positivo');
    expect(tonoBalance('-0.01')).toBe('text-negativo');
    expect(tonoBalance('0.00')).toBe('text-texto');
    expect(tonoBalance('-0.00')).toBe('text-texto');
  });

  it('positivo: verde con signo; negativo: rojo con signo; 0: color normal', () => {
    const casos: [string, RegExp, string][] = [
      ['150.00', /^\+150,00\s€$/, 'text-positivo'],
      ['-900.00', /^-900,00\s€$/, 'text-negativo'],
      ['0.00', /^\+?0,00\s€$/, 'text-texto'],
    ];
    for (const [balance, texto, clase] of casos) {
      const { unmount } = renderConApp(
        <ResumenMes hoy="2026-10-19" mes="2026-10-19" resumenActual={{ ...RESUMEN, balance }} />,
      );
      expect(screen.getByTestId('kpi-balance-valor')).toHaveTextContent(texto);
      expect(screen.getByTestId('kpi-balance-valor')).toHaveClass(clase);
      unmount();
    }
  });
});
