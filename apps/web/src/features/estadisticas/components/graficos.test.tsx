import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderConApp } from '@/test/render';
import type { ResumenMes } from '../api/estadisticasApi';
import { serieDiaria, type FilaDia } from '../lib/agregaciones';
import { GraficoDiario } from './GraficoDiario';
import { GraficoSeisMeses } from './GraficoSeisMeses';

/*
 * Interacción de los gráficos de Estadísticas (mismo patrón que «Evolución de tu capital»):
 * ratón / dedo (pointer events) y teclado (control deslizante). Datos inventados.
 */

const normal = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** jsdom no maqueta: se le da a la superficie un tamaño para traducir coordenadas a posiciones. */
function conTamano(el: HTMLElement, ancho: number, alto: number) {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    width: ancho,
    height: alto,
    right: ancho,
    bottom: alto,
    toJSON: () => ({}),
  });
}

// Octubre (31 días), hoy 19.
const FILAS: FilaDia[] = [
  {
    fecha: '2026-10-03',
    gastos: '50.00',
    devoluciones: '10.00',
    gasto_neto: '40.00',
    ingresos: '0.00',
    movimientos: [
      { id: 'm1', tipo: 'gasto', concepto: 'Cena', importe: '50.00' },
      { id: 'm2', tipo: 'devolucion', concepto: 'Ana - cena', importe: '10.00' },
    ],
  },
  {
    fecha: '2026-10-19',
    gastos: '12.35',
    devoluciones: '0.00',
    gasto_neto: '12.35',
    ingresos: '900.00',
    movimientos: [
      { id: 'm3', tipo: 'gasto', concepto: 'Pan', importe: '12.35' },
      { id: 'm4', tipo: 'ingreso', concepto: 'Nómina', importe: '900.00' },
    ],
  },
];
const DIAS = serieDiaria(FILAS, '2026-10-01', '2026-10-19');

describe('GraficoDiario · gastos', () => {
  const pintar = () => renderConApp(<GraficoDiario dias={DIAS} modo="gastos" nombreMes="Octubre de 2026" />);
  const lectura = () => normal(screen.getByTestId('lectura-diario').textContent);

  it('la lectura solo aparece al usar el gráfico; entonces lee hoy, provisional, con sus gastos (sin ingresos)', () => {
    pintar();
    expect(screen.getByRole('heading', { name: 'Gasto por día' })).toBeInTheDocument();
    expect(screen.queryByTestId('lectura-diario')).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'Shift' });
    expect(lectura()).toContain('19 oct 2026 · hoy (provisional) · 12,35 €');
    expect(lectura()).toContain('Gastos 12,35 € · Neto 12,35 €');
    // El día y su dinero; qué se compró está en Movimientos.
    expect(within(screen.getByTestId('lectura-diario')).queryByRole('list')).not.toBeInTheDocument();
    expect(lectura()).not.toContain('Pan');
    const control = screen.getByRole('slider', { name: 'Día del gráfico' });
    expect(control).toHaveAttribute('aria-valuenow', '19');
    expect(control).toHaveAttribute('aria-valuemax', '31');
  });

  it('con el teclado: día, gastos, devoluciones y neto (sin la lista de compras)', async () => {
    pintar();
    const control = screen.getByRole('slider');
    control.focus();
    await userEvent.keyboard('{Home}{ArrowRight}{ArrowRight}');
    expect(control).toHaveAttribute('aria-valuenow', '3');
    expect(lectura()).toContain('3 oct 2026 · 40,00 €');
    // «Gastos X · Devoluciones −Y · Neto Z»: la devolución resta (decisión del usuario, §6).
    expect(lectura()).toContain('Gastos 50,00 € · Devoluciones -10,00 € · Neto 40,00 €');
    expect(lectura()).not.toContain('Cena');
    expect(normal(control.getAttribute('aria-valuetext'))).toContain('Devoluciones -10,00 €');
    expect(normal(control.getAttribute('aria-valuetext'))).not.toContain('Ana - cena');
    await userEvent.keyboard('{ArrowRight}');
    expect(lectura()).toBe('4 oct 2026 · 0,00 €Gastos 0,00 € · Neto 0,00 €');
    await userEvent.keyboard('{End}');
    expect(lectura()).toBe('31 oct 2026 · aún no ha llegado');
  });

  it('al mover el puntero (ratón o dedo) elige el día bajo él; la superficie solo deja el scroll vertical', () => {
    pintar();
    const superficie = screen.getByTestId('superficie-diario');
    expect(superficie).toHaveClass('touch-pan-y');
    conTamano(superficie, 310, 192);
    // 31 columnas de 10 px: x = 25 cae en la tercera (día 3).
    fireEvent.pointerMove(superficie, { clientX: 25, clientY: 100, pointerType: 'mouse' });
    expect(lectura()).toContain('3 oct 2026 · 40,00 €');
    fireEvent.pointerDown(superficie, { clientX: 305, clientY: 100, pointerType: 'touch' });
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '31');
    fireEvent.pointerMove(superficie, { clientX: -40, clientY: 100, pointerType: 'touch' });
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '1');
    // Con el dedo la lectura se queda; con el ratón se va al salir.
    fireEvent.pointerLeave(superficie, { pointerType: 'touch' });
    expect(screen.getByTestId('lectura-diario')).toBeInTheDocument();
    fireEvent.pointerLeave(superficie, { pointerType: 'mouse' });
    expect(screen.queryByTestId('lectura-diario')).not.toBeInTheDocument();
  });
});

describe('GraficoDiario · ingresos', () => {
  it('solo ingresos reales: ni barra, ni leyenda, ni lectura, ni nota de devoluciones', async () => {
    renderConApp(<GraficoDiario dias={DIAS} modo="ingresos" nombreMes="Octubre de 2026" />);
    expect(screen.getByRole('heading', { name: 'Ingresos por día · Octubre de 2026' })).toBeInTheDocument();
    // Fuera de la definición del (i) («las devoluciones no son ingresos»), nada de devoluciones.
    expect(within(screen.getByRole('slider')).queryByText(/[Dd]evoluci/)).not.toBeInTheDocument();
    expect(screen.getByRole('tooltip')).toHaveTextContent('Ingresos del periodo. Las devoluciones no son ingresos');
    const lectura = () => normal(screen.getByTestId('lectura-diario').textContent);
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'Shift' });
    expect(lectura()).toContain('19 oct 2026 · hoy (provisional) · 900,00 €');
    expect(lectura()).not.toContain('Nómina');
    // Una sola barra por día (la del ingreso).
    const superficie = screen.getByTestId('superficie-diario');
    for (const dia of Array.from(superficie.children)) expect(dia.querySelectorAll('div').length).toBeLessThanOrEqual(1);
    const control = screen.getByRole('slider');
    control.focus();
    await userEvent.keyboard('{Home}{ArrowRight}{ArrowRight}');
    // Día 3: sin ingresos; su devolución no sale en esta vista.
    expect(lectura()).toBe('3 oct 2026 · 0,00 €');
    expect(normal(control.getAttribute('aria-valuetext'))).not.toMatch(/Devoluci|Ana/);
  });
});

const mesResumen = (mes: string, ingresos: string, gastosNetos: string, balance: string, ahorro: string | null): ResumenMes => ({
  mes,
  ingresos,
  gastos: gastosNetos,
  devoluciones: '0.00',
  gastos_netos: gastosNetos,
  balance,
  ahorro_pct: ahorro,
  ajustes: '0.00',
});

describe('GraficoDiario · las barras tienen ancho (auditoría F01)', () => {
  it('ninguna columna usa padding en % (se calcula sobre el padre); cada barra mide un 76 % y al menos 2 px', () => {
    renderConApp(<GraficoDiario dias={serieDiaria(FILAS, '2026-10-01', '2026-10-19')} modo="gastos" nombreMes="Octubre de 2026" />);
    const superficie = screen.getByTestId('superficie-diario');
    const columnas = Array.from(superficie.querySelectorAll('[data-dia]'));
    expect(columnas).toHaveLength(31);
    for (const c of columnas) expect(c.className).not.toMatch(/p[xl]?-\[\d+%\]/);
    const barras = screen.getAllByTestId('columna-barra');
    // 19 días hasta hoy (los futuros no tienen barra).
    expect(barras).toHaveLength(19);
    for (const b of barras) expect(b).toHaveClass('w-[76%]', 'min-w-[2px]');
  });
});

describe('Tablas accesibles de los gráficos (auditoría S1-01)', () => {
  /*
   * Cada gráfico lleva su tabla de datos para lectores de pantalla. En móvil, una <table> con
   * sr-only no se encoge a 1 px (mide lo que su contenido) y ensanchaba la página: la tabla va
   * dentro de un contenedor sr-only que sí la recorta. Sigue siendo una tabla con nombre,
   * cabeceras con scope y celdas; nada la oculta a la tecnología de apoyo.
   */
  const meses = [
    mesResumen('2026-09-01', '1508.00', '1168.28', '339.72', '22.5'),
    mesResumen('2026-10-01', '0.00', '80.00', '-80.00', null),
  ];
  const casos: [string, () => ReturnType<typeof renderConApp>, number, number][] = [
    ['GraficoDiario', () => renderConApp(<GraficoDiario dias={DIAS} modo="gastos" nombreMes="Octubre de 2026" />), 2, 4],
    ['GraficoSeisMeses · gastos', () => renderConApp(<GraficoSeisMeses meses={meses.map((m) => ({ mes: m.mes, importe: m.gastos_netos }))} mesElegido="2026-10-01" modo="gastos" titulo="Gasto mes a mes" columnaMes="Mes" columna="Gasto neto" />), 2, 2],
    ['GraficoSeisMeses · balance', () => renderConApp(<GraficoSeisMeses meses={meses.map((m) => ({ mes: m.mes, importe: m.balance }))} mesElegido="2026-10-01" modo="balance" titulo="Balance mes a mes" columnaMes="Mes" columna="Balance" />), 2, 2],
  ];

  it.each(casos)('%s: tabla con caption, th scope y celdas, dentro de un contenedor que recorta', (_, pintar, columnas, filas) => {
    pintar();
    const tabla = screen.getByRole('table');
    const caption = tabla.querySelector('caption');
    expect(normal(caption?.textContent)).not.toBe('');
    expect(screen.getByRole('table', { name: normal(caption?.textContent) })).toBe(tabla);

    const cabeceras = within(tabla).getAllByRole('columnheader');
    expect(cabeceras).toHaveLength(columnas);
    cabeceras.forEach((th) => expect(th).toHaveAttribute('scope', 'col'));
    const deFila = within(tabla).getAllByRole('rowheader');
    expect(deFila.length).toBeGreaterThanOrEqual(filas);
    deFila.forEach((th) => expect(th).toHaveAttribute('scope', 'row'));
    expect(within(tabla).getAllByRole('cell')).toHaveLength(deFila.length * (columnas - 1));

    // Se recorta el contenedor (un bloque sí respeta 1 × 1 px), no la tabla; y nada la oculta.
    expect(tabla.parentElement).toHaveClass('sr-only');
    expect(tabla.parentElement?.tagName).toBe('DIV');
    expect(tabla).not.toHaveClass('sr-only');
    for (let el: HTMLElement | null = tabla; el; el = el.parentElement) {
      expect(el).not.toHaveAttribute('aria-hidden', 'true');
      expect(el).not.toHaveAttribute('hidden');
    }
  });
});
