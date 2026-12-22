import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderConApp, sesionFalsa } from '@/test/render';
import PaginaEstadisticas from './pages/PaginaEstadisticas';
import { columnas, estado, PERFIL, reiniciar, type Llamada, type Respuesta } from '@/test/supabaseFalso';

vi.mock('@/shared/lib/supabase', async () => (await import('@/test/supabaseFalso')).moduloFalso);

const CEROS = {
  ingresos: '0.00',
  gastos: '0.00',
  devoluciones: '0.00',
  gastos_netos: '0.00',
  balance: '0.00',
  ahorro_pct: null,
  ajustes: '0.00',
};

// Sección 11: septiembre 2026, ingresos 1.508,00 − gastos netos 1.168,28 = 339,72 (22,5 %).
const SEPTIEMBRE = {
  ingresos: '1508.00',
  gastos: '1228.28',
  devoluciones: '60.00',
  gastos_netos: '1168.28',
  balance: '339.72',
  ahorro_pct: '22.5278514588859416',
  ajustes: '0.00',
};
const AGOSTO = { ...CEROS, ingresos: '1420.00', gastos: '1190.40', gastos_netos: '1190.40', balance: '229.60', ahorro_pct: '16.17' };

/** Respuesta de comparativa_estadisticas (todo calculado en SQL). */
const COMPARATIVA = {
  gastos_netos: '1168.28',
  gastos_netos_anterior: '1038.47',
  variacion_gastos: '12.5001',
  ingresos: '1508.00',
  ingresos_anterior: '1420.00',
  variacion_ingresos: '6.1972',
  balance: '339.72',
  balance_anterior: '229.60',
  variacion_balance: '47.9617',
  dias: 19,
  gasto_medio_diario: '61.4884210526315789',
  mayor_concepto: 'Alquiler',
  mayor_importe: '700.00',
};
const SIN_ANTERIOR = {
  ...COMPARATIVA,
  gastos_netos_anterior: null,
  variacion_gastos: null,
  ingresos_anterior: null,
  variacion_ingresos: null,
  balance_anterior: null,
  variacion_balance: null,
};

/** Respuesta de ritmo_gasto (SQL): 1–19 oct contra 1–19 sept, mes en curso con proyección. */
const RITMO = {
  devoluciones: '60.00',
  gasto_medio_diario: '61.4884210526315789',
  gasto_medio_diario_anterior: '54.6563157894736842',
  variacion_medio_diario: '12.5001',
  dias_mes: 31,
  proyeccion_fin_mes: '1906.1410526315789474',
};

type Rpc = Record<string, (args: Record<string, unknown>) => unknown>;

function servir(rpc: Rpc, inicioDatos = '2026-08-01') {
  const base: Rpc = { comparativa_estadisticas: () => COMPARATIVA, resumen_periodo: () => CEROS, ritmo_gasto: () => RITMO };
  estado.responder = (ll: Llamada): Respuesta => {
    if (ll.origen === 'rpc') {
      const f = rpc[ll.nombre] ?? base[ll.nombre];
      return { data: f ? f(ll.args ?? {}) : [], error: null };
    }
    if (ll.nombre === 'perfiles') return { data: PERFIL, error: null };
    if (ll.nombre === 'cuentas') {
      return { data: [{ id: 'c1', nombre: 'BBVA', fecha_inicial: inicioDatos, saldo_inicial: '1000.00' }], error: null };
    }
    if (ll.nombre === 'v_saldos') return { data: [], error: null };
    return { data: [], error: null };
  };
}

const llamadas = (nombre: string) => estado.llamadas.filter((l) => l.nombre === nombre);
const normal = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

function montar() {
  return renderConApp(<PaginaEstadisticas />, { sesion: sesionFalsa(), ruta: '/estadisticas' });
}

/** El selector ‹ mes › de Inicio (F16): se pulsa «Mes anterior» hasta llegar al mes pedido. */
async function elegirMes(nombre: string) {
  const anterior = await screen.findByRole('button', { name: 'Mes anterior' });
  for (let i = 0; i < 24 && screen.getByTestId('mes-seleccionado').textContent !== nombre; i++) {
    await waitFor(() => expect(anterior).toBeEnabled());
    await userEvent.click(anterior);
  }
  expect(screen.getByTestId('mes-seleccionado')).toHaveTextContent(nombre);
}

beforeEach(() => {
  reiniciar();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-19T10:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Estadísticas: mes compartido con Inicio (F16)', () => {
  it('abre en el mes que se eligió en otra pantalla y guarda el que se elige aquí', async () => {
    // Lo que deja Inicio al elegir septiembre.
    window.sessionStorage.setItem('kapital.mes', '2026-09');
    servir({});
    const { unmount } = montar();
    await waitFor(() => expect(screen.getByTestId('mes-seleccionado')).toHaveTextContent('Septiembre de 2026'));
    unmount();
    // Volver al mes en curso lo olvida: la siguiente pantalla abre en el mes en curso.
    window.sessionStorage.setItem('kapital.mes', '2026-09');
    servir({});
    montar();
    await waitFor(() => expect(screen.getByTestId('mes-seleccionado')).toHaveTextContent('Septiembre de 2026'));
    await userEvent.click(screen.getByRole('button', { name: 'Mes siguiente' }));
    expect(screen.getByTestId('mes-seleccionado')).toHaveTextContent('Octubre de 2026');
    expect(window.sessionStorage.getItem('kapital.mes')).toBeNull();
  });
});

describe('Estadísticas: gastos', () => {
  it('primero el hero; pestañas y selector siguen', async () => {
    servir({});
    montar();
    expect(await screen.findByTestId('hero-gastos')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Gasto por día' })).toBeInTheDocument();
    expect(screen.queryByText(/^Resumen de/)).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Gastos' })).toBeInTheDocument();
    // El mismo selector ‹ mes › que Inicio (F16), no un desplegable.
    expect(screen.getByRole('group', { name: 'Mes' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Mes' })).not.toBeInTheDocument();
  });

  it('mes en curso: total, comparación al día 19 (1–19 oct vs 1–19 sept), previsión, al día y devoluciones', async () => {
    servir({});
    montar();
    const hero = await screen.findByTestId('hero-gastos');
    expect(within(hero).getByTestId('hero-total')).toHaveTextContent('1.168,28 €');
    // Suben los gastos → rojo; el periodo, en la misma frase.
    const linea = within(hero).getByTestId('linea-comparacion');
    expect(normal(linea.textContent)).toBe('129,81 € más que del 1 al 19 de septiembre');
    expect(within(linea).getByText('129,81 € más')).toHaveClass('text-negativo');
    // Sin gastos fijos: previsión lineal (1.168,28 / 19 × 31) redondeada al mostrar y gasto al día.
    await waitFor(() => expect(within(hero).getByTestId('proyeccion-fin-mes')).toHaveTextContent('Previsión 1.906 €'));
    expect(within(hero).getByTestId('proyeccion-fin-mes')).toHaveTextContent('Día 19 de 31');
    expect(within(hero).getByTestId('barra-prevision')).toBeInTheDocument();
    expect(within(hero).getByTestId('al-dia-sin-fijos')).toHaveTextContent('61,49 €');
    expect(await within(hero).findByTestId('devoluciones-mes')).toHaveTextContent('60,00 €');
    expect(llamadas('ritmo_gasto')).toContainEqual(
      expect.objectContaining({
        args: { p_desde: '2026-10-01', p_hasta: '2026-10-19', p_desde_ant: '2026-09-01', p_hasta_ant: '2026-09-19' },
      }),
    );
    expect(columnas(llamadas('ritmo_gasto')[0] as Llamada)).toBe(
      'devoluciones::text, gasto_medio_diario::text, gasto_medio_diario_anterior::text, variacion_medio_diario::text, dias_mes, proyeccion_fin_mes::text',
    );
    expect(within(hero).queryByText('Ingresos')).not.toBeInTheDocument();
    expect(llamadas('comparativa_estadisticas')).toContainEqual(
      expect.objectContaining({
        args: { p_desde: '2026-10-01', p_hasta: '2026-10-19', p_desde_ant: '2026-09-01', p_hasta_ant: '2026-09-19' },
      }),
    );
  });

  it('mes cerrado: mes entero contra agosto entero, sin previsión; bajan los gastos → verde', async () => {
    servir({
      comparativa_estadisticas: () => ({ ...COMPARATIVA, variacion_gastos: '-1.8582', gastos_netos_anterior: '1190.40' }),
      ritmo_gasto: () => ({ ...RITMO, proyeccion_fin_mes: null, dias_mes: 30 }),
    });
    montar();
    await elegirMes('Septiembre de 2026');
    const hero = await screen.findByTestId('hero-gastos');
    await waitFor(() => expect(normal(within(hero).getByTestId('linea-comparacion').textContent)).toBe('22,12 € menos que en agosto'));
    expect(within(hero).getByText('22,12 € menos')).toHaveClass('text-positivo');
    // Mes cerrado: media diaria y mayor gasto en lugar de la previsión y el gasto al día.
    expect(within(hero).getByTestId('media-diaria')).toHaveTextContent('61,49 €');
    expect(within(hero).getByTestId('mayor-gasto')).toHaveTextContent('Alquiler');
    expect(within(hero).getByTestId('mayor-gasto')).toHaveTextContent('700,00 €');
    expect(within(hero).queryByTestId('al-dia-sin-fijos')).not.toBeInTheDocument();
    expect(within(hero).queryByTestId('proyeccion-fin-mes')).not.toBeInTheDocument();
    expect(within(hero).queryByTestId('barra-prevision')).not.toBeInTheDocument();
    expect(screen.queryByTestId('prevision-mes')).not.toBeInTheDocument();
    expect(await within(hero).findByTestId('devoluciones-mes')).toHaveTextContent('60,00 €');
    expect(llamadas('comparativa_estadisticas')).toContainEqual(
      expect.objectContaining({
        args: { p_desde: '2026-09-01', p_hasta: '2026-09-30', p_desde_ant: '2026-08-01', p_hasta_ant: '2026-08-31' },
      }),
    );
  });

  it('datos desde el 25/09: el 27/10 no hay tramo anterior («Sin datos del mes anterior»)', async () => {
    vi.setSystemTime(new Date('2026-10-27T10:00:00Z'));
    servir(
      {
        comparativa_estadisticas: () => SIN_ANTERIOR,
        ritmo_gasto: () => ({ ...RITMO, devoluciones: '0.00', gasto_medio_diario_anterior: null, variacion_medio_diario: null }),
      },
      '2026-09-25',
    );
    montar();
    const hero = await screen.findByTestId('hero-gastos');
    expect(within(hero).getByTestId('linea-comparacion')).toHaveTextContent('Sin datos del mes anterior para comparar.');
    // Sin devoluciones, la fila dice 0,00 €; sin mes anterior no hay «Comparar con…».
    expect(await within(hero).findByTestId('devoluciones-mes')).toHaveTextContent('0,00 €');
    expect(screen.queryByRole('radio', { name: /Comparar con/ })).not.toBeInTheDocument();
    expect(llamadas('comparativa_estadisticas').every((l) => !('p_desde_ant' in (l.args ?? {})))).toBe(true);
  });

  it('pide los importes como texto, también en funciones que devuelven tabla', async () => {
    servir({});
    montar();
    await screen.findByTestId('hero-gastos');
    await waitFor(() => expect(llamadas('movimientos_por_dia').length).toBeGreaterThan(0));
    await waitFor(() => expect(llamadas('gasto_por_metodo').length).toBeGreaterThan(0));
    const rpc = estado.llamadas.filter((l) => l.origen === 'rpc');
    for (const l of rpc) {
      expect(columnas(l)).not.toMatch(/(^|, )(ingresos|gasto|gastos|gasto_neto|importe|balance|devoluciones|gastos_netos)(,|$)/);
    }
    expect(columnas(llamadas('movimientos_por_dia')[0] as Llamada)).toBe(
      'fecha, gastos::text, devoluciones::text, gasto_neto::text, ingresos::text, movimientos',
    );
    // Gastos fijos de la previsión: este mes y los 2 anteriores, con el importe como texto.
    await waitFor(() => expect(llamadas('movimientos').length).toBeGreaterThan(0));
    expect(llamadas('movimientos').map((l) => columnas(l))).toContain('fecha, tipo, concepto, comercio, categoria_id, importe::text');
  });

  it('gasto por día con la franja del día (movimientos_por_dia) y tabla accesible', async () => {
    servir({
      movimientos_por_dia: () => [
        {
          fecha: '2026-10-03',
          gastos: '50.00',
          devoluciones: '10.00',
          gasto_neto: '40.00',
          ingresos: '0.00',
          movimientos: [
            { id: 'm1', tipo: 'gasto', concepto: 'Cena', importe: '50.00' },
            { id: 'm2', tipo: 'devolucion', concepto: 'Ana', importe: '10.00' },
          ],
        },
      ],
    });
    montar();
    const tabla = await screen.findByRole('table', { name: 'Gasto por día' });
    expect(within(tabla).getByRole('row', { name: /^3 oct 2026/ })).toHaveTextContent('40,00 €');
    expect(within(tabla).getAllByRole('row')).toHaveLength(20);
    const control = screen.getByRole('slider', { name: 'Día del gráfico' });
    control.focus();
    await userEvent.keyboard('{Home}{ArrowRight}{ArrowRight}');
    // Franja fija: gasto neto del día frente al mismo día de septiembre (sin movimientos: 0,00 €).
    await waitFor(() => expect(normal(screen.getByTestId('franja-diario').textContent)).toBe('3 de octubre 40,00 € +40,00 € frente al 3 sept'));
    // El mes anterior se pide entero (1–30 sept), una sola vez.
    expect(llamadas('movimientos_por_dia')).toContainEqual(expect.objectContaining({ args: { p_desde: '2026-09-01', p_hasta: '2026-09-30' } }));
  });

  it('en qué se fue el gasto: reparto y comparación; la negativa aparte; método de pago; últimos 6 meses', async () => {
    servir({
      gasto_por_categoria: (a) =>
        a.p_desde === '2026-10-01'
          ? [
              { categoria_id: 'ocio', nombre: 'Ocio', color: '#9b6bff', gasto: '40.00' },
              { categoria_id: 'otros', nombre: 'Otros gastos', color: '#8f9bbd', gasto: '-30.00' },
            ]
          : [{ categoria_id: 'ocio', nombre: 'Ocio', color: '#9b6bff', gasto: '25.00' }],
      gasto_por_metodo: () => [
        { metodo: 'efectivo', gasto: '20.00' },
        { metodo: 'tarjeta', gasto: '100.00' },
      ],
      resumen_mensual: () => [
        { mes: '2026-09-01', ...SEPTIEMBRE },
        { mes: '2026-10-01', ...CEROS, gastos: '80.00', gastos_netos: '80.00', balance: '-80.00' },
      ],
    });
    montar();
    const lista = await screen.findByRole('list', { name: 'En qué se fue el gasto' });
    const ocio = within(lista).getByRole('button', { name: /Ocio/ });
    expect(normal(ocio.textContent)).toBe('Ocio40,00 €100,0 %');
    // Tocar una fila la destaca y enseña sus movimientos del tramo (F08); otra vez, la suelta.
    await userEvent.click(ocio);
    expect(ocio).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('link', { name: /Ver sus movimientos/ })).toHaveAttribute(
      'href',
      '/movimientos?categoria=ocio&desde=2026-10-01&hasta=2026-10-19',
    );
    await userEvent.click(ocio);
    expect(screen.queryByRole('link', { name: /Ver sus movimientos/ })).not.toBeInTheDocument();
    expect(within(lista).queryByText('Otros gastos')).not.toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Categorías en negativo' })).getByText('-30,00 €')).toBeInTheDocument();
    // Comparar con el mismo tramo de septiembre: sube Ocio → rojo, con la marca del mes anterior.
    await userEvent.click(screen.getAllByRole('radio', { name: 'Comparar con sept' })[0] as HTMLElement);
    const fila = screen.getAllByTestId('fila-comparar').find((f) => f.textContent?.includes('Ocio')) as HTMLElement;
    expect(within(fila).getByTestId('cambio-categoria')).toHaveTextContent('+15,00 €');
    expect(within(fila).getByTestId('cambio-categoria')).toHaveClass('text-negativo');
    expect(fila).toHaveTextContent('antes 25,00 €');
    // Métodos: de mayor a menor; «sin restar devoluciones», en el (i).
    const metodos = screen.getAllByRole('list', { name: 'Por método de pago' })[0] as HTMLElement;
    expect(within(metodos).getAllByRole('listitem').map((li) => normal(li.textContent))).toEqual(['Tarjeta100,00 €', 'Efectivo20,00 €']);
    expect(screen.getAllByRole('tooltip').some((tt) => /sin restar devoluciones/.test(tt.textContent ?? ''))).toBe(true);
    // Mes en curso: la previsión, en contorno sobre la barra de octubre.
    await waitFor(() => expect(screen.getAllByTestId('barra-seis-meses')).toHaveLength(2));
    await waitFor(() => expect(screen.getByTestId('prevision-mes')).toBeInTheDocument());
  });

  it('mes cerrado: sin «hoy» ni «provisional» ni previsión', async () => {
    servir({
      resumen_mensual: () => [
        { mes: '2026-08-01', ...AGOSTO },
        { mes: '2026-09-01', ...SEPTIEMBRE },
      ],
    });
    montar();
    await elegirMes('Septiembre de 2026');
    await screen.findByTestId('hero-gastos');
    await waitFor(() => expect(screen.getAllByTestId('barra-seis-meses')).toHaveLength(2));
    expect(screen.queryByText(/provisional|hasta hoy/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('prevision-mes')).not.toBeInTheDocument();
    expect(screen.queryByTestId('proyeccion-fin-mes')).not.toBeInTheDocument();
  });
});

describe('Estadísticas: ingresos', () => {
  // movimientos_por_dia (SQL): un ingreso y, el mismo día, una devolución que no debe salir aquí.
  const POR_DIA = () => [
    {
      fecha: '2026-10-01',
      gastos: '0.00',
      devoluciones: '15.00',
      gasto_neto: '-15.00',
      ingresos: '1258.00',
      movimientos: [
        { id: 'm1', tipo: 'ingreso', concepto: 'Nómina inventada', importe: '1258.00' },
        { id: 'm2', tipo: 'devolucion', concepto: 'Devolución inventada', importe: '15.00' },
      ],
    },
  ];

  it('lista de ingresos del mes (no la serie diaria), barras del mes y 6 meses de ingresos', async () => {
    servir({
      movimientos_por_dia: POR_DIA,
      resumen_mensual: () => [
        { mes: '2026-09-01', ...SEPTIEMBRE },
        { mes: '2026-10-01', ...CEROS, ingresos: '1258.00', balance: '1258.00' },
      ],
    });
    montar();
    await userEvent.click(await screen.findByRole('radio', { name: 'Ingresos' }));
    const lista = await screen.findByRole('list', { name: 'Ingresos de octubre' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(1);
    expect(within(lista).getByRole('listitem')).toHaveTextContent('Nómina inventada');
    expect(within(lista).getByRole('listitem')).toHaveTextContent('+1.258,00 €');
    expect(screen.queryByRole('heading', { name: /Ingresos por día/ })).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Ingresos mes a mes' })).toBeInTheDocument();
    // Este mes (SQL), septiembre completo y la media de los meses anteriores con datos.
    const hero = screen.getByTestId('hero-ingresos');
    expect(normal(within(hero).getByTestId('barra-ingresos-actual').textContent)).toBe('Oct, hasta hoy1.508,00 €');
    expect(normal(within(hero).getByTestId('barra-ingresos-anterior').textContent)).toBe('Septiembre1.508,00 €');
    expect(normal(within(hero).getByTestId('barra-ingresos-media').textContent)).toBe('Media mensual1.508,00 €');
    // Sin nóminas los meses anteriores, no hay aviso.
    expect(screen.queryByTestId('aviso-nomina')).not.toBeInTheDocument();
  });

  it('comparación solo de ingresos; con dos categorías, barra segmentada; sin devoluciones', async () => {
    servir({
      movimientos_por_dia: POR_DIA,
      ingresos_por_categoria: () => [
        { categoria_id: 'nomina', nombre: 'Nómina', color: '#5fd3a0', icono: null, ingreso: '1258.00' },
        { categoria_id: 'otros', nombre: 'Otros ingresos', color: '#8f9bbd', icono: null, ingreso: '250.00' },
      ],
    });
    montar();
    await userEvent.click(await screen.findByRole('radio', { name: 'Ingresos' }));
    const hero = await screen.findByTestId('hero-ingresos');
    expect(within(hero).getByTestId('hero-total')).toHaveTextContent('1.508,00 €');
    // Suben los ingresos → verde.
    expect(normal(within(hero).getByTestId('linea-comparacion').textContent)).toBe('88,00 € más que del 1 al 19 de septiembre');
    expect(within(hero).getByText('88,00 € más')).toHaveClass('text-positivo');
    expect(within(hero).queryByText('Al día, sin gastos fijos')).not.toBeInTheDocument();
    expect(screen.queryByText('Devolución inventada')).not.toBeInTheDocument();
    expect(screen.queryByTestId('devoluciones-mes')).not.toBeInTheDocument();
    const lista = await screen.findByRole('list', { name: 'De dónde viene' });
    expect(within(lista).getAllByRole('button').map((b) => normal(b.textContent))).toEqual([
      'Nómina1.258,00 €83,4 %',
      'Otros ingresos250,00 €16,6 %',
    ]);
    // Menos de 3 categorías: barra única, no rosco.
    expect(screen.getByTestId('barra-segmentada')).toBeInTheDocument();
    expect(screen.queryByTestId('porcion-rosco')).not.toBeInTheDocument();
    expect(llamadas('ingresos_por_categoria')).toContainEqual(
      expect.objectContaining({ args: { p_desde: '2026-09-01', p_hasta: '2026-09-19' } }),
    );
    expect(columnas(llamadas('ingresos_por_categoria')[0] as Llamada)).toBe('categoria_id, nombre, color, ingreso::text');
  });
});

describe('Estadísticas: balance', () => {
  const BALANCE: Rpc = {
    resumen_mensual: () => [
      { mes: '2026-08-01', ...AGOSTO },
      { mes: '2026-09-01', ...SEPTIEMBRE },
      { mes: '2026-10-01', ...CEROS, gastos: '50.00', gastos_netos: '50.00', balance: '-50.00' },
    ],
  };

  it('lo que entró y lo que salió: últimos meses, del más reciente al más antiguo; sin «Cómo pagas»', async () => {
    servir(BALANCE);
    montar();
    await userEvent.click(await screen.findByRole('radio', { name: 'Balance' }));
    const tabla = within(await screen.findByTestId('tabla-balance')).getByRole('table', { name: 'Lo que entró y lo que salió' });
    const filas = within(tabla)
      .getAllByRole('row')
      .slice(1)
      .map((f) => Array.from(f.children, (c) => normal(c.textContent)).join(' | '));
    expect(filas.slice(0, 3)).toEqual([
      'Oct (hasta hoy) | 0,00 € | 50,00 € | -50,00 €',
      'Sept | 1.508,00 € | 1.168,28 € | +339,72 €',
      'Ago | 1.420,00 € | 1.190,40 € | +229,60 €',
    ]);
    expect(screen.queryByText(/Variación patrimonial/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Cómo pagas|método de pago/)).not.toBeInTheDocument();
    // Menos de 12 meses de datos: no hay interanual.
    expect(screen.queryByText(/Interanual/)).not.toBeInTheDocument();
    // Seis meses como máximo, desde el primero con datos; el total, de SQL con el mismo rango.
    expect(llamadas('resumen_mensual')).toContainEqual(
      expect.objectContaining({ args: { p_desde: '2026-08-01', p_hasta: '2026-10-31' } }),
    );
    expect(llamadas('resumen_periodo')).toContainEqual(expect.objectContaining({ args: { p_desde: '2026-08-01', p_hasta: '2026-10-31' } }));
  });

  it('sin «Desglose del mes» (24/11/2026): ni la tarjeta ni sus consultas', async () => {
    servir(BALANCE);
    montar();
    await userEvent.click(await screen.findByRole('radio', { name: 'Balance' }));
    expect(await screen.findByTestId('cabecera-balance')).toBeInTheDocument();
    expect(screen.queryByText(/^Desglose de/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('fuera-del-balance')).not.toBeInTheDocument();
    expect(llamadas('fuera_del_balance')).toHaveLength(0);
    expect(llamadas('ingresos_por_categoria')).toHaveLength(0);
  });

  it('cabecera: balance, diferencia en euros al mismo punto del mes anterior y tasa de ahorro de SQL', async () => {
    servir({ ...BALANCE, resumen_periodo: () => SEPTIEMBRE });
    montar();
    await userEvent.click(await screen.findByRole('radio', { name: 'Balance' }));
    const cabecera = await screen.findByTestId('cabecera-balance');
    expect(within(cabecera).getAllByRole('heading')[0]).toHaveTextContent('Te sobran en octubre');
    expect(within(cabecera).getByTestId('cabecera-balance-valor')).toHaveTextContent(/^\+339,72\s€$/);
    const linea = within(cabecera).getByTestId('linea-comparacion');
    expect(normal(linea.textContent)).toBe('Tu balance mejora 110,12 € frente al mismo punto de septiembre');
    expect(within(linea).getByText('110,12 €')).toHaveClass('text-positivo');
    expect(normal(within(cabecera).getByTestId('tasa-ahorro').textContent)).toBe('Tasa de ahorro: 22,5 % de tus ingresos');
    expect(llamadas('resumen_periodo')).toContainEqual(expect.objectContaining({ args: { p_desde: '2026-10-01', p_hasta: '2026-10-19' } }));
  });

  it('cabecera con cambio de signo: solo la diferencia en euros, sin %', async () => {
    servir({ ...BALANCE, comparativa_estadisticas: () => ({ ...COMPARATIVA, balance: '-204.13', variacion_balance: '-188.9068' }) });
    montar();
    await userEvent.click(await screen.findByRole('radio', { name: 'Balance' }));
    const linea = within(await screen.findByTestId('cabecera-balance')).getByTestId('linea-comparacion');
    expect(normal(linea.textContent)).toBe('Tu balance empeora 433,73 € frente al mismo punto de septiembre');
    expect(linea).not.toHaveTextContent('%');
    expect(linea.querySelector('.text-negativo')).not.toBeNull();
  });

  it('tasa de ahorro fuera de ±100 %: un texto en lugar del porcentaje (cambio del 02/11/2026)', async () => {
    // Inventado: 100,00 € de ingresos y 350,00 € de gastos netos → −250 %.
    const POCOS = { ...CEROS, ingresos: '100.00', gastos: '350.00', gastos_netos: '350.00', balance: '-250.00', ahorro_pct: '-250.0000' };
    servir({ ...BALANCE, resumen_periodo: () => POCOS });
    montar();
    await userEvent.click(await screen.findByRole('radio', { name: 'Balance' }));
    const tasa = within(await screen.findByTestId('cabecera-balance')).getByTestId('tasa-ahorro');
    await waitFor(() => expect(tasa).toHaveTextContent('Aún no hay ingresos suficientes este mes para calcular el ahorro.'));
    expect(tasa).not.toHaveTextContent('%');
  });

  it('sin ingresos: la tasa es «—» con su explicación (sección 3)', async () => {
    servir({ ...BALANCE, resumen_periodo: () => ({ ...CEROS, gastos: '50.00', gastos_netos: '50.00', balance: '-50.00' }) });
    montar();
    await userEvent.click(await screen.findByRole('radio', { name: 'Balance' }));
    const tasa = within(await screen.findByTestId('cabecera-balance')).getByTestId('tasa-ahorro');
    expect(normal(tasa.textContent)).toBe('Tasa de ahorro: — · Sin ingresos este mes: el ahorro no se puede calcular.');
  });

  it('ingresos y gastos en la misma escala, sin «De tus ingresos a tu balance»; el enlace abre Gastos', async () => {
    servir(BALANCE);
    montar();
    await userEvent.click(await screen.findByRole('radio', { name: 'Balance' }));
    const cabecera = await screen.findByTestId('cabecera-balance');
    expect(within(cabecera).getAllByTestId('barra-resultado').map((b) => b.getAttribute('data-tipo'))).toEqual(['ingresos', 'gastos']);
    expect(normal(within(cabecera).getByRole('list', { name: 'Ingresos y gastos' }).textContent)).toBe('Ingresos1.508,00 €Gastos1.168,28 €');
    expect(screen.queryByTestId('resultado-mes')).not.toBeInTheDocument();
    expect(screen.queryByText('En qué se fue el gasto')).not.toBeInTheDocument();
    await userEvent.click(within(cabecera).getByRole('button', { name: 'Ver en qué se fue el gasto' }));
    expect(screen.getByRole('radio', { name: 'Gastos' })).toBeChecked();
    expect(await screen.findByTestId('hero-gastos')).toBeInTheDocument();
  });

  it('resultado negativo de un mes cerrado: «Te faltan» en rojo', async () => {
    servir({ ...BALANCE, comparativa_estadisticas: () => ({ ...COMPARATIVA, ingresos: '400.00', gastos_netos: '604.13', balance: '-204.13' }) });
    montar();
    await elegirMes('Septiembre de 2026');
    await userEvent.click(screen.getByRole('radio', { name: 'Balance' }));
    const cabecera = await screen.findByTestId('cabecera-balance');
    expect(within(cabecera).getAllByRole('heading')[0]).toHaveTextContent('Te faltan en septiembre');
    expect(within(cabecera).getByTestId('cabecera-balance-valor')).toHaveClass('text-negativo');
    expect(within(cabecera).getByTestId('cabecera-balance-valor')).toHaveTextContent('-204,13 €');
  });

  it('primer mes con datos: sin «agosto» y «Sin datos del mes anterior» una sola vez', async () => {
    servir({ ...BALANCE, comparativa_estadisticas: () => SIN_ANTERIOR }, '2026-09-01');
    montar();
    await elegirMes('Septiembre de 2026');
    await userEvent.click(screen.getByRole('radio', { name: 'Balance' }));
    expect(await screen.findByTestId('cabecera-balance')).toBeInTheDocument();
    expect(screen.queryByText(/agosto/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Sin datos del mes anterior/)).toHaveLength(1);
  });

  it('el histórico arranca en el mes elegido aunque las cuentas lleguen después (F04)', async () => {
    servir(BALANCE);
    montar();
    await userEvent.click(await screen.findByRole('radio', { name: 'Balance' }));
    const cabecera = await screen.findByTestId('cabecera-balance');
    await waitFor(() => expect(within(cabecera).getAllByTestId('barra-seis-meses')).toHaveLength(3));
    expect(within(cabecera).getAllByTestId('barra-seis-meses').at(-1)).toHaveAttribute('data-mes', '2026-10-01');
    expect(within(cabecera).getByText('Octubre, hasta hoy.')).toBeInTheDocument();
  });

  it('mes cerrado: comparado con agosto completo, dicho una vez', async () => {
    servir(BALANCE);
    montar();
    await elegirMes('Septiembre de 2026');
    await userEvent.click(screen.getByRole('radio', { name: 'Balance' }));
    const cabecera = await screen.findByTestId('cabecera-balance');
    expect(normal(within(cabecera).getByTestId('linea-comparacion').textContent)).toBe('Tu balance mejora 110,12 € frente a agosto');
  });
});
