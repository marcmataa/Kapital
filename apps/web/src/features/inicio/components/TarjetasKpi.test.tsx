import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderConApp } from '@/test/render';
import { TarjetasKpi } from './TarjetasKpi';

const tarjeta = (titulo: string) => {
  const h = screen.getByRole('heading', { name: titulo });
  const article = h.closest('article');
  if (!article) throw new Error('sin tarjeta');
  return article;
};

describe('TarjetasKpi', () => {
  it('títulos del mes en curso: patrimonio a hoy, ingresos y gastos netos de 1 a hoy', () => {
    renderConApp(
      <TarjetasKpi
        hoy="2026-10-19"
        patrimonioHoy="2458.32"
        patrimonioAnterior="1975.00"
        resumenActual={{ ingresos: '3420.00', gastos_netos: '961.68', balance: '2458.32', ahorro_pct: null }}
        resumenAnterior={{ ingresos: '3042.70', gastos_netos: '1037.40', balance: '2005.30', ahorro_pct: null }}
      />,
    );
    const patrimonio = tarjeta('Patrimonio a 19/10/2026');
    expect(within(patrimonio).getByText(/2\.458,32/)).toBeInTheDocument();
    // Sección 7: la diferencia en euros siempre y el % porque la base es > 0.
    expect(within(patrimonio).getByText(/^\+483,32\s€ \(\+24,5\s%\)$/)).toBeInTheDocument();
    // Sin «vs 19/09/2026»: con qué se compara lo dice una vez la cabecera de Inicio.
    expect(patrimonio.textContent).not.toMatch(/vs/);

    const ingresos = tarjeta('Ingresos');
    expect(ingresos.textContent).not.toMatch(/vs|1–19/);
    expect(tarjeta('Gastos netos')).toBeInTheDocument();
  });

  it('si el mes anterior tuvo 0 € de ingresos dice «Sin datos del mes anterior» (sección 11)', () => {
    renderConApp(
      <TarjetasKpi
        hoy="2026-10-19"
        patrimonioHoy="2458.32"
        patrimonioAnterior="1975.00"
        resumenActual={{ ingresos: '3420.00', gastos_netos: '961.68', balance: '2458.32', ahorro_pct: null }}
        resumenAnterior={{ ingresos: '0.00', gastos_netos: '900.00', balance: '-900.00', ahorro_pct: null }}
      />,
    );
    const ingresos = tarjeta('Ingresos');
    expect(within(ingresos).getByText('Sin datos del mes anterior')).toBeInTheDocument();
    expect(within(ingresos).queryByText(/%/)).not.toBeInTheDocument();
  });

  it('color por significado: que suban los gastos es rojo y que suban los ingresos es verde', () => {
    renderConApp(
      <TarjetasKpi
        hoy="2026-10-19"
        patrimonioHoy="1000.00"
        patrimonioAnterior="1200.00"
        resumenActual={{ ingresos: '1100.00', gastos_netos: '961.68', balance: '138.32', ahorro_pct: null }}
        resumenAnterior={{ ingresos: '1000.00', gastos_netos: '900.00', balance: '100.00', ahorro_pct: null }}
      />,
    );
    // Gastos: +6,9 % → rojo.
    const gastos = within(tarjeta('Gastos netos')).getByText('+6,9 %');
    expect(gastos.parentElement).toHaveClass('text-negativo');
    // Ingresos: +10,0 % → verde.
    const ingresos = within(tarjeta('Ingresos')).getByText('+10,0 %');
    expect(ingresos.parentElement).toHaveClass('text-positivo');
    // Patrimonio baja: −200,00 € (−16,7 %) → rojo.
    const patrimonio = within(tarjeta('Patrimonio a 19/10/2026')).getByText(/^-200,00\s€ \(-16,7\s%\)$/);
    expect(patrimonio.parentElement).toHaveClass('text-negativo');
  });

  it('que bajen los gastos es verde', () => {
    renderConApp(
      <TarjetasKpi
        hoy="2026-10-19"
        patrimonioHoy="1000.00"
        patrimonioAnterior="1000.00"
        resumenActual={{ ingresos: '1000.00', gastos_netos: '800.00', balance: '200.00', ahorro_pct: null }}
        resumenAnterior={{ ingresos: '1000.00', gastos_netos: '1000.00', balance: '0.00', ahorro_pct: null }}
      />,
    );
    const gastos = within(tarjeta('Gastos netos')).getByText('-20,0 %');
    expect(gastos.parentElement).toHaveClass('text-positivo');
  });

  it('mes cerrado: patrimonio al último día vs el último día del mes anterior y mes completo vs mes anterior completo', () => {
    renderConApp(
      <TarjetasKpi
        hoy="2026-10-19"
        mes="2026-09-01"
        patrimonioHoy="2327.44"
        patrimonioAnterior="2000.00"
        resumenActual={{ ingresos: '1508.00', gastos_netos: '1168.28', balance: '339.72', ahorro_pct: null }}
        resumenAnterior={{ ingresos: '1400.00', gastos_netos: '1000.00', balance: '400.00', ahorro_pct: null }}
      />,
    );
    const patrimonio = tarjeta('Patrimonio a 30/09/2026');
    expect(patrimonio.textContent).not.toMatch(/vs/);
    expect(within(patrimonio).getByText(/^\+327,44\s€ \(\+16,4\s%\)$/)).toBeInTheDocument();
    // El (i) explica por qué esta cifra no es el balance del mes (auditoría F10).
    // Sección 7: en un mes cerrado la base es el cierre del mes anterior (31/08), no d′ (30/08).
    expect(within(patrimonio).getByRole('tooltip')).toHaveTextContent('Compara tu patrimonio del 30/09/2026 con el del 31/08/2026.');
    expect(within(patrimonio).getByText('30/09/2026 frente a 31/08/2026')).toBeInTheDocument();
    expect(within(patrimonio).getByRole('button', { name: 'Qué significa esta cifra' })).toBeInTheDocument();
    expect(within(tarjeta('Ingresos')).getByText('+7,7 %')).toBeInTheDocument();
    expect(within(tarjeta('Gastos netos')).getByText('+16,8 %')).toBeInTheDocument();
  });

  it('mes cerrado de 31 días: d′ es el último día del mes anterior (sección 11)', () => {
    renderConApp(
      <TarjetasKpi
        hoy="2026-11-05"
        mes="2026-10-01"
        patrimonioHoy="1000.00"
        patrimonioAnterior="1000.00"
        resumenActual={{ ingresos: '0.00', gastos_netos: '0.00', balance: '0.00', ahorro_pct: null }}
        resumenAnterior={null}
      />,
    );
    expect(within(tarjeta('Patrimonio a 31/10/2026')).getByRole('tooltip')).toHaveTextContent('con el del 30/09/2026');
    expect(within(tarjeta('Ingresos')).getByText('Sin datos del mes anterior')).toBeInTheDocument();
  });

  it('sin patrimonio del día equivalente: «Sin datos del mes anterior»', () => {
    renderConApp(
      <TarjetasKpi
        hoy="2026-10-19"
        patrimonioHoy="1000.00"
        patrimonioAnterior={null}
        resumenActual={{ ingresos: '0.00', gastos_netos: '0.00', balance: '0.00', ahorro_pct: null }}
        resumenAnterior={null}
      />,
    );
    expect(within(tarjeta('Patrimonio a 19/10/2026')).getByText('Sin datos del mes anterior')).toBeInTheDocument();
  });
});

describe('TarjetasKpi · patrimonio con la cuenta demo (sección 7, tarjeta de patrimonio de Inicio)', () => {
  const RESUMEN = { ingresos: '0.00', gastos_netos: '0.00', balance: '0.00', ahorro_pct: null };

  it.each([
    ['septiembre (cerrado)', '2026-09-01', '19510.96', '17581.42', 'Patrimonio a 30/09/2026', /^\+1\.929,54\s€ \(\+11,0\s%\)$/, '30/09/2026 frente a 31/08/2026'],
    ['octubre (cerrado)', '2026-10-01', '17924.84', '19510.96', 'Patrimonio a 31/10/2026', /^-1\.586,12\s€ \(-8,1\s%\)$/, '31/10/2026 frente a 30/09/2026'],
    ['noviembre (en curso, hoy 30/11)', '2026-11-01', '18527.18', '17897.40', 'Patrimonio a 30/11/2026', /^\+629,78\s€ \(\+3,5\s%\)$/, '30/11/2026 frente a 30/10/2026'],
  ])('%s: diferencia exacta y las dos fechas comparadas', (_caso, mes, actual, anterior, titulo, diferencia, fechas) => {
    renderConApp(
      <TarjetasKpi hoy="2026-11-30" mes={mes} patrimonioHoy={actual} patrimonioAnterior={anterior} resumenActual={RESUMEN} resumenAnterior={null} />,
    );
    const patrimonio = tarjeta(titulo);
    expect(within(patrimonio).getByText(diferencia)).toBeInTheDocument();
    expect(within(patrimonio).getByText(fechas)).toBeInTheDocument();
  });

  it('marzo en curso tras febrero: 31/03 frente a 28/02', () => {
    renderConApp(
      <TarjetasKpi hoy="2027-03-31" patrimonioHoy="1250.50" patrimonioAnterior="1000.00" resumenActual={RESUMEN} resumenAnterior={null} />,
    );
    expect(within(tarjeta('Patrimonio a 31/03/2027')).getByText('31/03/2027 frente a 28/02/2027')).toBeInTheDocument();
  });

  it('junio (primer mes, sin patrimonio a 31/05): sin comparación y sin citar una fecha sin datos (B-04)', () => {
    renderConApp(
      <TarjetasKpi hoy="2026-11-30" mes="2026-06-01" patrimonioHoy="18290.60" patrimonioAnterior={null} resumenActual={RESUMEN} resumenAnterior={null} />,
    );
    const patrimonio = tarjeta('Patrimonio a 30/06/2026');
    expect(within(patrimonio).getByText('Sin datos del mes anterior')).toBeInTheDocument();
    expect(patrimonio.textContent).not.toContain('frente a');
    expect(patrimonio.textContent).not.toContain('/05/2026');
    expect(within(patrimonio).getByRole('tooltip')).toHaveTextContent('Tu patrimonio al cierre del 30/06/2026.');
  });

  it('en inglés y en catalán también dice las dos fechas', () => {
    const props = { hoy: '2026-11-30', mes: '2026-09-01', patrimonioHoy: '19510.96', patrimonioAnterior: '17581.42', resumenActual: RESUMEN, resumenAnterior: null };
    const { unmount } = renderConApp(<TarjetasKpi {...props} />, { idioma: 'en' });
    expect(screen.getByText('30/09/2026 compared with 31/08/2026')).toBeInTheDocument();
    unmount();
    renderConApp(<TarjetasKpi {...props} />, { idioma: 'ca' });
    expect(screen.getByText('30/09/2026 respecte al 31/08/2026')).toBeInTheDocument();
  });
});

describe('TarjetasKpi · desglose por cuenta', () => {
  const RESUMEN = { ingresos: '0.00', gastos_netos: '0.00', balance: '0.00', ahorro_pct: null };
  const base = {
    tipo: 'banco' as const,
    entidad: null,
    color: '#3366aa',
    emoji: null,
    es_principal: false,
    fecha_cierre: null,
    fecha_inicial: '2026-01-01',
  };

  it('mes cerrado: filtra a la fecha de cierre (30/09), no a hoy', () => {
    renderConApp(
      <TarjetasKpi
        hoy="2026-10-19"
        mes="2026-09-01"
        patrimonioHoy="1500.00"
        patrimonioAnterior={null}
        resumenActual={RESUMEN}
        resumenAnterior={null}
        cuentas={[
          { ...base, id: 'a', nombre: 'Banco Uno', orden: 0, valor: '1500.00' },
          // Abierta el 05/10: el 30/09 aún no existía.
          { ...base, id: 'b', nombre: 'Banco Octubre', orden: 1, fecha_inicial: '2026-10-05', valor: null },
          // Cerrada el 10/10: el 30/09 seguía abierta.
          { ...base, id: 'c', nombre: 'Banco Cerrado', orden: 2, fecha_cierre: '2026-10-10', valor: '0.00' },
        ]}
      />,
    );
    const lista = within(tarjeta('Patrimonio a 30/09/2026')).getByRole('list', { name: 'Patrimonio por cuenta' });
    const filas = within(lista).getAllByRole('listitem');
    expect(filas).toHaveLength(2);
    expect(filas[0]).toHaveTextContent('Banco Uno');
    expect(filas[1]).toHaveTextContent('Banco Cerrado');
    expect(within(lista).queryByText('Banco Octubre')).not.toBeInTheDocument();
  });

  it('cada cifra enlaza a los movimientos que la explican: cuentas, ingresos y el mes (F08)', () => {
    renderConApp(
      <TarjetasKpi
        hoy="2026-10-19"
        patrimonioHoy="1500.00"
        patrimonioAnterior={null}
        resumenActual={RESUMEN}
        resumenAnterior={null}
        cuentas={[{ ...base, id: 'a', nombre: 'Banco Uno', orden: 0, valor: '1500.00' }]}
      />,
    );
    const lista = screen.getByRole('list', { name: 'Patrimonio por cuenta' });
    expect(within(lista).getByRole('link', { name: /Banco Uno/ })).toHaveAttribute('href', '/movimientos?cuenta=a');
    // Ingresos: con tipo, su suma es la cifra. Gastos netos y balance: el tramo (el resumen de
    // Movimientos da el gasto neto, devoluciones incluidas, y el balance, calculados en SQL).
    expect(screen.getByRole('link', { name: /^Ingresos/ })).toHaveAttribute(
      'href',
      '/movimientos?tipo=ingreso&desde=2026-10-01&hasta=2026-10-19',
    );
    expect(screen.getByRole('link', { name: /^Gastos netos/ })).toHaveAttribute('href', '/movimientos?desde=2026-10-01&hasta=2026-10-19');
    expect(screen.getByRole('link', { name: /^Balance/ })).toHaveAttribute('href', '/movimientos?desde=2026-10-01&hasta=2026-10-19');
  });

  it('negativos con signo y en rojo; emoji para las cuentas que no son banco', () => {
    renderConApp(
      <TarjetasKpi
        hoy="2026-10-19"
        patrimonioHoy="-205.40"
        patrimonioAnterior={null}
        resumenActual={RESUMEN}
        resumenAnterior={null}
        cuentas={[
          { ...base, id: 't', nombre: 'Tarjeta Prueba', tipo: 'pasivo', orden: 1, valor: '-250.40' },
          { ...base, id: 'e', nombre: 'Efectivo', tipo: 'efectivo', emoji: '💵', orden: 0, valor: '45.00' },
        ]}
      />,
    );
    const lista = screen.getByRole('list', { name: 'Patrimonio por cuenta' });
    // El efectivo va siempre al final.
    const [tarjetaCredito, efectivo] = within(lista).getAllByRole('listitem');
    expect(efectivo).toHaveTextContent('💵');
    expect(within(efectivo as HTMLElement).getByText(/^45,00\s€$/)).toHaveClass('text-texto');
    expect(within(tarjetaCredito as HTMLElement).getByText(/^-250,40\s€$/)).toHaveClass('text-negativo');
  });

  it('sin cuentas (cargando o con error) no hay desglose ni aviso, ni en curso ni en un mes cerrado', () => {
    const props = { hoy: '2026-10-19', patrimonioHoy: '1.00', patrimonioAnterior: null, resumenActual: RESUMEN };
    const { unmount } = renderConApp(<TarjetasKpi {...props} mes="2026-09-01" resumenAnterior={null} />);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.queryByText(/desglose/)).not.toBeInTheDocument();
    unmount();
    renderConApp(<TarjetasKpi {...props} resumenAnterior={null} />);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});

describe('TarjetasKpi · balance del mes (sección 3)', () => {
  it('mes sin ingresos (sección 11): balance negativo en rojo con signo y ahorro «—»', () => {
    renderConApp(
      <TarjetasKpi
        hoy="2026-10-19"
        patrimonioHoy="1000.00"
        patrimonioAnterior={null}
        resumenActual={{ ingresos: '0.00', gastos_netos: '900.00', balance: '-900.00', ahorro_pct: null }}
        resumenAnterior={null}
      />,
    );
    const balance = tarjeta('Balance');
    expect(within(balance).getByText(/^-900,00\s€$/)).toHaveClass('text-negativo');
    expect(within(balance).getByTestId('kpi-ahorro')).toHaveTextContent('Tasa de ahorro: — · Sin ingresos este mes');
    expect(within(balance).getByText('Sin datos del mes anterior')).toBeInTheDocument();
  });

  it('ahorro fuera de −100 %…100 % (cambio del 02/11/2026): texto en vez de porcentaje', () => {
    renderConApp(
      <TarjetasKpi
        hoy="2026-11-02"
        patrimonioHoy="1000.00"
        patrimonioAnterior={null}
        resumenActual={{ ingresos: '2.71', gastos_netos: '61.94', balance: '-59.23', ahorro_pct: '-2185.6088560885608856' }}
        resumenAnterior={null}
      />,
    );
    const ahorro = within(tarjeta('Balance')).getByTestId('kpi-ahorro');
    expect(ahorro).toHaveTextContent('Aún no hay ingresos suficientes este mes para calcular el ahorro.');
    expect(ahorro).not.toHaveTextContent('%');
  });

  it('balance negativo: el ahorro también sale negativo (−15,0 %)', () => {
    renderConApp(
      <TarjetasKpi
        hoy="2026-10-19"
        patrimonioHoy="1000.00"
        patrimonioAnterior={null}
        resumenActual={{ ingresos: '1000.00', gastos_netos: '1150.00', balance: '-150.00', ahorro_pct: '-15.0000000000000000' }}
        resumenAnterior={{ ingresos: '1000.00', gastos_netos: '900.00', balance: '100.00', ahorro_pct: '10.0' }}
      />,
    );
    const balance = tarjeta('Balance');
    expect(within(balance).getByTestId('kpi-ahorro')).toHaveTextContent('Tasa de ahorro -15,0 %');
    // 100 → −150 cambia de signo: la diferencia en euros y ningún % (sección 8); que baje es rojo.
    expect(within(balance).getByText(/^-250,00\s€$/).parentElement).toHaveClass('text-negativo');
    expect(balance.textContent).not.toMatch(/vs/);
    expect(balance.textContent).not.toMatch(/250,0\s%/);
  });

  it('balance positivo en los dos periodos: diferencia en euros y, entre paréntesis, el %', () => {
    renderConApp(
      <TarjetasKpi
        hoy="2026-10-19"
        patrimonioHoy="1000.00"
        patrimonioAnterior={null}
        resumenActual={{ ingresos: '1000.00', gastos_netos: '850.00', balance: '150.00', ahorro_pct: '15.0' }}
        resumenAnterior={{ ingresos: '1000.00', gastos_netos: '900.00', balance: '100.00', ahorro_pct: '10.0' }}
      />,
    );
    const balance = tarjeta('Balance');
    expect(within(balance).getByText(/^\+50,00\s€ \(\+50,0\s%\)$/).parentElement).toHaveClass('text-positivo');
  });

});
