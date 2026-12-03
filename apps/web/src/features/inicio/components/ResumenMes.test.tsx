import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderConApp } from '@/test/render';
import { ResumenMes, tonoBalance } from './ResumenMes';

const columna = (titulo: string) => {
  const article = screen.getByRole('heading', { name: titulo }).closest('article');
  if (!article) throw new Error('sin columna');
  return article;
};

describe('ResumenMes', () => {
  it('tres columnas en orden: Ingresos, Gastos netos y Balance, cada título sobre su importe', () => {
    renderConApp(
      <ResumenMes
        hoy="2026-10-19"
        mes="2026-10-19"
        resumenActual={{ ingresos: '3420.00', gastos_netos: '961.68', balance: '2458.32', ahorro_pct: '71.9' }}
        resumenAnterior={{ ingresos: '3042.70', gastos_netos: '1037.40', balance: '2005.30', ahorro_pct: null }}
      />,
    );
    const region = screen.getByRole('region', { name: 'Resumen del mes' });
    expect(within(region).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Ingresos', 'Gastos netos', 'Balance']);
    expect(region.firstElementChild).toHaveClass('grid-cols-3');
    expect(within(columna('Ingresos')).getByTestId('kpi-ingresos-valor')).toHaveTextContent(/^3\.420,00\s€$/);
    expect(within(columna('Gastos netos')).getByTestId('kpi-gastos-valor')).toHaveTextContent(/^961,68\s€$/);
    // El importe nunca se recorta: sin truncate y en una sola línea.
    for (const id of ['kpi-ingresos-valor', 'kpi-gastos-valor', 'kpi-balance-valor']) {
      expect(screen.getByTestId(id)).toHaveClass('whitespace-nowrap');
      expect(screen.getByTestId(id)).not.toHaveClass('truncate');
    }
    expect(columna('Ingresos').textContent).not.toMatch(/vs|1–19/);
  });

  it('si el mes anterior tuvo 0 € de ingresos dice «Sin datos del mes anterior» (sección 11)', () => {
    renderConApp(
      <ResumenMes
        hoy="2026-10-19"
        mes="2026-10-19"
        resumenActual={{ ingresos: '3420.00', gastos_netos: '961.68', balance: '2458.32', ahorro_pct: null }}
        resumenAnterior={{ ingresos: '0.00', gastos_netos: '900.00', balance: '-900.00', ahorro_pct: null }}
      />,
    );
    const ingresos = columna('Ingresos');
    expect(within(ingresos).getByText('Sin datos del mes anterior')).toBeInTheDocument();
    expect(within(ingresos).queryByText(/%/)).not.toBeInTheDocument();
  });

  it('color por significado: que suban los gastos es rojo, que suban los ingresos verde y que bajen los gastos verde', () => {
    const { unmount } = renderConApp(
      <ResumenMes
        hoy="2026-10-19"
        mes="2026-10-19"
        resumenActual={{ ingresos: '1100.00', gastos_netos: '961.68', balance: '138.32', ahorro_pct: null }}
        resumenAnterior={{ ingresos: '1000.00', gastos_netos: '900.00', balance: '100.00', ahorro_pct: null }}
      />,
    );
    expect(within(columna('Gastos netos')).getByText('+6,9 %').parentElement).toHaveClass('text-negativo');
    expect(within(columna('Ingresos')).getByText('+10,0 %').parentElement).toHaveClass('text-positivo');
    unmount();
    renderConApp(
      <ResumenMes
        hoy="2026-10-19"
        mes="2026-10-19"
        resumenActual={{ ingresos: '1000.00', gastos_netos: '800.00', balance: '200.00', ahorro_pct: null }}
        resumenAnterior={{ ingresos: '1000.00', gastos_netos: '1000.00', balance: '0.00', ahorro_pct: null }}
      />,
    );
    expect(within(columna('Gastos netos')).getByText('-20,0 %').parentElement).toHaveClass('text-positivo');
  });

  it('mes cerrado: mes completo frente al mes anterior completo y enlaces con el mes entero', () => {
    renderConApp(
      <ResumenMes
        hoy="2026-10-19"
        mes="2026-09-01"
        resumenActual={{ ingresos: '1508.00', gastos_netos: '1168.28', balance: '339.72', ahorro_pct: '22.5' }}
        resumenAnterior={{ ingresos: '1400.00', gastos_netos: '1000.00', balance: '400.00', ahorro_pct: null }}
      />,
    );
    expect(within(columna('Ingresos')).getByText('+7,7 %')).toBeInTheDocument();
    expect(within(columna('Gastos netos')).getByText('+16,8 %')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Ingresos/ })).toHaveAttribute(
      'href',
      '/movimientos?tipo=ingreso&desde=2026-09-01&hasta=2026-09-30',
    );
  });

  it('cada cifra enlaza a los movimientos que la explican (F08)', () => {
    renderConApp(
      <ResumenMes
        hoy="2026-10-19"
        mes="2026-10-19"
        resumenActual={{ ingresos: '0.00', gastos_netos: '0.00', balance: '0.00', ahorro_pct: null }}
        resumenAnterior={null}
      />,
    );
    expect(screen.getByRole('link', { name: /^Ingresos/ })).toHaveAttribute(
      'href',
      '/movimientos?tipo=ingreso&desde=2026-10-01&hasta=2026-10-19',
    );
    expect(screen.getByRole('link', { name: /^Gastos netos/ })).toHaveAttribute('href', '/movimientos?desde=2026-10-01&hasta=2026-10-19');
    expect(screen.getByRole('link', { name: /^Balance/ })).toHaveAttribute('href', '/movimientos?desde=2026-10-01&hasta=2026-10-19');
  });
});

describe('ResumenMes · balance (sección 3)', () => {
  it('color del balance por céntimos exactos: verde > 0, rojo < 0, texto normal = 0', () => {
    expect(tonoBalance('0.01')).toBe('text-positivo');
    expect(tonoBalance('-0.01')).toBe('text-negativo');
    expect(tonoBalance('0.00')).toBe('text-texto');
    expect(tonoBalance('-0.00')).toBe('text-texto');
  });

  it('balance positivo: verde con signo; balance 0: color normal', () => {
    const { unmount } = renderConApp(
      <ResumenMes
        hoy="2026-10-19"
        mes="2026-10-19"
        resumenActual={{ ingresos: '1000.00', gastos_netos: '850.00', balance: '150.00', ahorro_pct: '15.0' }}
        resumenAnterior={{ ingresos: '1000.00', gastos_netos: '900.00', balance: '100.00', ahorro_pct: '10.0' }}
      />,
    );
    expect(screen.getByTestId('kpi-balance-valor')).toHaveTextContent(/^\+150,00\s€$/);
    expect(screen.getByTestId('kpi-balance-valor')).toHaveClass('text-positivo');
    // Positivo en los dos periodos: diferencia en euros y, entre paréntesis, el %.
    expect(within(columna('Balance')).getByText(/^\+50,00\s€ \(\+50,0\s%\)$/).parentElement).toHaveClass('text-positivo');
    unmount();
    renderConApp(
      <ResumenMes
        hoy="2026-10-19"
        mes="2026-10-19"
        resumenActual={{ ingresos: '0.00', gastos_netos: '0.00', balance: '0.00', ahorro_pct: null }}
        resumenAnterior={null}
      />,
    );
    expect(screen.getByTestId('kpi-balance-valor')).toHaveClass('text-texto');
    expect(screen.getByTestId('kpi-balance-valor')).not.toHaveClass('text-positivo');
  });

  it('mes sin ingresos (sección 11): balance negativo en rojo con signo y ahorro «—»', () => {
    renderConApp(
      <ResumenMes
        hoy="2026-10-19"
        mes="2026-10-19"
        resumenActual={{ ingresos: '0.00', gastos_netos: '900.00', balance: '-900.00', ahorro_pct: null }}
        resumenAnterior={null}
      />,
    );
    const balance = columna('Balance');
    expect(within(balance).getByText(/^-900,00\s€$/)).toHaveClass('text-negativo');
    expect(within(balance).getByTestId('kpi-ahorro')).toHaveTextContent('Tasa de ahorro: — · Sin ingresos este mes');
    expect(within(balance).getByText('Sin datos del mes anterior')).toBeInTheDocument();
  });

  it('ahorro fuera de −100 %…100 % (cambio del 02/11/2026): texto en vez de porcentaje', () => {
    renderConApp(
      <ResumenMes
        hoy="2026-11-02"
        mes="2026-11-02"
        resumenActual={{ ingresos: '2.71', gastos_netos: '61.94', balance: '-59.23', ahorro_pct: '-2185.6088560885608856' }}
        resumenAnterior={null}
      />,
    );
    const ahorro = within(columna('Balance')).getByTestId('kpi-ahorro');
    expect(ahorro).toHaveTextContent('Aún no hay ingresos suficientes este mes para calcular el ahorro.');
    expect(ahorro).not.toHaveTextContent('%');
  });

  it('balance que cambia de signo: diferencia en euros sin %, en rojo, y ahorro negativo (−15,0 %)', () => {
    renderConApp(
      <ResumenMes
        hoy="2026-10-19"
        mes="2026-10-19"
        resumenActual={{ ingresos: '1000.00', gastos_netos: '1150.00', balance: '-150.00', ahorro_pct: '-15.0000000000000000' }}
        resumenAnterior={{ ingresos: '1000.00', gastos_netos: '900.00', balance: '100.00', ahorro_pct: '10.0' }}
      />,
    );
    const balance = columna('Balance');
    expect(within(balance).getByTestId('kpi-ahorro')).toHaveTextContent('Tasa de ahorro -15,0 %');
    expect(within(balance).getByText(/^-250,00\s€$/).parentElement).toHaveClass('text-negativo');
    expect(balance.textContent).not.toMatch(/250,0\s%/);
  });
});
