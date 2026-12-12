import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderConApp } from '@/test/render';
import type { CuentaDesglose } from '../lib/desglose';
import { TarjetaCuentas } from './TarjetaCuentas';

const cuenta = (c: Partial<CuentaDesglose> & Pick<CuentaDesglose, 'id' | 'orden'>): CuentaDesglose => ({
  nombre: `Banco ${c.id}`,
  clave: null,
  tipo: 'banco',
  entidad: null,
  color: '#3366aa',
  emoji: null,
  es_principal: false,
  fecha_cierre: null,
  fecha_inicial: '2026-01-01',
  valor: '100.00',
  ...c,
});

const filas = () => within(screen.getByRole('list', { name: 'Patrimonio por cuenta' })).getAllByRole('listitem');

describe('TarjetaCuentas', () => {
  it('es su propia tarjeta «Cuentas y efectivo»', () => {
    renderConApp(<TarjetaCuentas fecha="2026-10-19" cuentas={[cuenta({ id: 'a', orden: 0 })]} />);
    expect(screen.getByRole('heading', { name: 'Cuentas y efectivo' })).toBeInTheDocument();
  });

  it('mes cerrado: filtra a la fecha de cierre (30/09), no a hoy', () => {
    renderConApp(
      <TarjetaCuentas
        fecha="2026-09-30"
        cuentas={[
          cuenta({ id: 'a', nombre: 'Banco Uno', orden: 0, valor: '1500.00' }),
          // Abierta el 05/10: el 30/09 aún no existía.
          cuenta({ id: 'b', nombre: 'Banco Octubre', orden: 1, fecha_inicial: '2026-10-05', valor: null }),
          // Cerrada el 10/10: el 30/09 seguía abierta.
          cuenta({ id: 'c', nombre: 'Banco Cerrado', orden: 2, fecha_cierre: '2026-10-10', valor: '0.00' }),
        ]}
      />,
    );
    expect(filas()).toHaveLength(2);
    expect(filas()[0]).toHaveTextContent('Banco Uno');
    expect(filas()[1]).toHaveTextContent('Banco Cerrado');
    expect(screen.queryByText('Banco Octubre')).not.toBeInTheDocument();
  });

  it('cada cuenta enlaza a sus movimientos (F08); negativos en rojo; emoji para las que no son banco', () => {
    renderConApp(
      <TarjetaCuentas
        fecha="2026-10-19"
        cuentas={[
          cuenta({ id: 't', nombre: 'Tarjeta Prueba', tipo: 'pasivo', orden: 1, valor: '-250.40' }),
          cuenta({ id: 'e', nombre: 'Efectivo', tipo: 'efectivo', emoji: '💵', orden: 0, valor: '45.00' }),
        ]}
      />,
    );
    expect(screen.getByRole('link', { name: /Tarjeta Prueba/ })).toHaveAttribute('href', '/movimientos?cuenta=t');
    // El efectivo va siempre al final.
    const [tarjetaCredito, efectivo] = filas();
    expect(efectivo).toHaveTextContent('💵');
    expect(within(efectivo as HTMLElement).getByText(/^45,00\s€$/)).toHaveClass('text-texto');
    expect(within(tarjetaCredito as HTMLElement).getByText(/^-250,40\s€$/)).toHaveClass('text-negativo');
    expect(screen.queryByRole('button', { name: /Ver todas las cuentas/ })).not.toBeInTheDocument();
  });

  it('más de 6: 5 cuentas + Efectivo y «Ver todas las cuentas» despliega el resto con sus saldos y enlaces', async () => {
    const usuario = userEvent.setup();
    const cuentas = [
      ...Array.from({ length: 8 }, (_, i) => cuenta({ id: `b${i}`, orden: i + 1, valor: `${i + 1}00.00` })),
      cuenta({ id: 'ef', nombre: 'Efectivo', clave: 'efectivo', tipo: 'efectivo', orden: 0, valor: '58.38' }),
    ];
    renderConApp(<TarjetaCuentas fecha="2026-10-19" cuentas={cuentas} />);
    expect(filas()).toHaveLength(6);
    expect(filas()[5]).toHaveTextContent('Efectivo');
    expect(filas()[4]).toHaveTextContent('Banco b4');
    expect(screen.queryByText('Banco b5')).not.toBeInTheDocument();
    // Centrado al pie, sin contador ni chevron.
    const boton = screen.getByRole('button', { name: 'Ver todas las cuentas' });
    expect(boton).toHaveClass('justify-center');
    expect(boton.querySelector('svg')).toBeNull();
    expect(boton).toHaveAttribute('aria-expanded', 'false');
    await usuario.click(boton);
    expect(filas()).toHaveLength(9);
    expect(screen.getByRole('link', { name: /Banco b7/ })).toHaveAttribute('href', '/movimientos?cuenta=b7');
    expect(within(filas()[7] as HTMLElement).getByText(/^800,00\s€$/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver menos cuentas' })).toHaveAttribute('aria-expanded', 'true');
    await usuario.click(screen.getByRole('button', { name: 'Ver menos cuentas' }));
    expect(filas()).toHaveLength(6);
  });

  it('cargando: sin lista; con error: «Reintentar»', () => {
    const { unmount } = renderConApp(<TarjetaCuentas fecha="2026-10-19" cuentas={undefined} />);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    unmount();
    renderConApp(<TarjetaCuentas fecha="2026-10-19" cuentas={undefined} error onReintentar={() => undefined} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});
