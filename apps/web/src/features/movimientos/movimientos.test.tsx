import { Route, Routes, useLocation } from 'react-router';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import toast from 'react-hot-toast';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderConApp, sesionFalsa } from '@/test/render';
import { CATEGORIAS, CUENTAS, ID, movimiento } from './test/datos';
import { operacion, paso, pasos, type Llamada, type Respuesta, type crearSupabaseFalso } from './test/supabaseFalso';
import type { Movimiento } from './lib/tipos';
import type { GastoDevolvible } from './api/sqlApi';

const falso = vi.hoisted(() => ({ mod: null as null | ReturnType<typeof crearSupabaseFalso> }));

vi.mock('@/shared/lib/supabase', async () => {
  const { crearSupabaseFalso: crear } = await import('./test/supabaseFalso');
  falso.mod = crear();
  return { supabase: falso.mod.supabase };
});

const { default: PaginaMovimientos } = await import('./pages/PaginaMovimientos');
const { default: PaginaNuevoMovimiento } = await import('./pages/PaginaNuevoMovimiento');
const { default: PaginaDetalleMovimiento } = await import('./pages/PaginaDetalleMovimiento');
const { default: PaginaEditarMovimiento } = await import('./pages/PaginaEditarMovimiento');
const { default: PaginaRevision } = await import('./pages/PaginaRevision');

function db() {
  if (!falso.mod) throw new Error('supabase falso sin iniciar');
  return falso.mod.estado;
}

/** Respuestas por defecto: catálogos + `movs` para las consultas de movimientos. */
function responderCon(movs: Movimiento[], extra?: (l: Llamada) => Respuesta | undefined) {
  db().responder = (l) => {
    const propia = extra?.(l);
    if (propia) return propia;
    if (l.tabla === 'cuentas') return { data: CUENTAS, error: null };
    if (l.tabla === 'v_saldos') return { data: [], error: null };
    if (l.tabla === 'categorias') return { data: CATEGORIAS, error: null };
    if (l.tabla === 'movimientos') {
      const porId = paso(l, 'eq');
      if (paso(l, 'maybeSingle') && porId?.[1] === 'id') {
        return { data: movs.find((m) => m.id === porId[2]) ?? null, error: null };
      }
      // Devoluciones vinculadas a un gasto.
      if (porId?.[1] === 'devolucion_de') return { data: movs.filter((m) => m.devolucion_de === porId[2]), error: null };
      return { data: movs, error: null };
    }
    return { data: [], error: null };
  };
}

const llamadasMovimientos = (op: 'select' | 'insert' | 'update' | 'delete') =>
  db().llamadas.filter((l) => l.tabla === 'movimientos' && operacion(l) === op);

function Ubicacion() {
  const { pathname, search } = useLocation();
  return <output data-testid="ubicacion">{`${pathname}${search}`}</output>;
}

function renderRuta(ruta: string) {
  return renderConApp(
    <>
      <Routes>
        <Route path="/movimientos" element={<PaginaMovimientos />} />
        <Route path="/movimientos/nuevo" element={<PaginaNuevoMovimiento />} />
        <Route path="/movimientos/revision" element={<PaginaRevision />} />
        <Route path="/movimientos/:id" element={<PaginaDetalleMovimiento />} />
        <Route path="/movimientos/:id/editar" element={<PaginaEditarMovimiento />} />
      </Routes>
      <Ubicacion />
    </>,
    { ruta, sesion: sesionFalsa() },
  );
}

/** Categoría del formulario: cuadrícula de chips (radiogroup). */
async function elegirCategoria(nombre: string) {
  const grupo = await screen.findByRole('radiogroup', { name: 'Categoría' });
  await userEvent.click(within(grupo).getByRole('radio', { name: new RegExp(`^${nombre}`) }));
}

const ubicacion = () => screen.getByTestId('ubicacion').textContent ?? '';
/** Intl separa «€» con espacio duro: se compara con espacios normales. */
const conTexto = (texto: string) => (_: string, el: Element | null) =>
  el !== null && el.children.length === 0 && (el.textContent ?? '').replace(/\s/g, ' ') === texto;

beforeEach(() => {
  db().llamadas.length = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  // Martes 20/10/2026 a las 10:00 en Madrid (sección 11, «Fecha real»).
  vi.setSystemTime(new Date('2026-10-20T08:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

const LISTA: Movimiento[] = [
  movimiento({ id: ID.mov1, fecha: '2026-10-14', tipo: 'devolucion', importe: '24.00', concepto: 'Devolución entradas', metodo: 'bizum' }),
  movimiento({ id: ID.mov2, fecha: '2026-10-12', tipo: 'gasto', importe: '38.50', concepto: 'Cena con amigos', categoria_id: ID.restaurantes }),
  movimiento({
    id: ID.mov3,
    fecha: '2026-10-10',
    tipo: 'traspaso',
    importe: '100.00',
    concepto: 'Ahorro del mes',
    categoria_id: null,
    metodo: null,
    cuenta_destino_id: ID.ing,
  }),
  movimiento({
    id: ID.mov4,
    fecha: '2026-10-03',
    tipo: 'ajuste',
    importe: '3.12',
    sentido: 'suma',
    concepto: 'Ajuste de saldo',
    categoria_id: null,
    metodo: null,
    cuenta_id: ID.ing,
  }),
  movimiento({ id: ID.mov5, fecha: '2026-09-30', tipo: 'ingreso', importe: '1258.00', concepto: 'Nómina', categoria_id: ID.nomina, metodo: 'transferencia' }),
];

describe('Lista de movimientos', () => {
  it('agrupa por día con el subtotal de SQL y pone el signo según el tipo; las filas no repiten la fecha', async () => {
    responderCon(LISTA, (l) =>
      l.tabla === 'rpc:subtotales_por_dia'
        ? {
            data: [
              { fecha: '2026-10-14', n: 1, balance: '24.00' },
              { fecha: '2026-10-12', n: 1, balance: '-38.50' },
              { fecha: '2026-10-10', n: 1, balance: null },
            ],
            error: null,
          }
        : undefined,
    );
    renderRuta('/movimientos');

    const dia14 = await screen.findByRole('heading', { name: /^14 oct/ });
    await waitFor(() => expect(dia14.textContent?.replace(/\s/g, ' ')).toBe('14 octNeto del día por fecha real (entradas menos salidas): +24,00 €'));
    const dia12 = screen.getByRole('heading', { name: /^12 oct/ });
    expect(dia12.textContent?.replace(/\s/g, ' ')).toContain('-38,50 €');
    // Un día solo con traspasos no tiene balance (no se inventa un 0)
    expect(screen.getByRole('heading', { name: /^10 oct/ }).textContent).toBe('10 oct');
    expect(screen.getByRole('heading', { name: /^30 sept|^30 sep/ })).toBeInTheDocument();

    // El subtotal se pide a SQL con los mismos filtros (periodo por defecto: últimos 30 días, del
    // 21/09 al 20/10), desde el día más antiguo cargado.
    const rpc = db().llamadas.find((l) => l.tabla === 'rpc:subtotales_por_dia');
    expect(paso(rpc, 'rpc')?.[1]).toMatchObject({ p_desde: '2026-09-30', p_hasta: '2026-10-20', p_tipos: null, p_q: null });
    expect(String(paso(rpc, 'select')?.[1])).toContain('balance::text');

    const lista = screen.getByRole('region', { name: 'Lista de movimientos' });
    expect(within(lista).getByText(conTexto('+24,00 €'), { selector: 'a span' })).toHaveClass('text-positivo');
    expect(within(lista).getByText(conTexto('-38,50 €'), { selector: 'a span' })).toHaveClass('text-texto');
    expect(within(lista).getByText(conTexto('100,00 €'))).toHaveClass('text-apagado');
    expect(within(lista).getByText(conTexto('+3,12 €'))).toHaveClass('text-apagado');
    expect(within(lista).getByText(conTexto('+1.258,00 €'))).toHaveClass('text-positivo');
    // Meta sin fecha; traspasos y ajustes: icono + texto para lectores de pantalla
    expect(within(lista).getByText('Traspaso de Banco Uno a Banco Dos')).toHaveClass('sr-only');
    expect(within(lista).getByText('Banco Uno')).toHaveClass('truncate');
    expect(within(lista).getByText('No cuenta en el balance')).toHaveClass('sr-only');
    expect(within(lista).getByText('Ajuste · Banco Dos')).toBeInTheDocument();
    expect(within(lista).getByText('No cuenta en el balance: se muestra aparte')).toHaveClass('sr-only');
    expect(within(lista).getByText('Restaurantes · Tarjeta')).toBeInTheDocument();
    expect(within(lista).queryByText(/12 oct ·/)).not.toBeInTheDocument();
    // Cada fila es un enlace al detalle
    expect(screen.getByRole('link', { name: /Cena con amigos/ })).toHaveAttribute('href', `/movimientos/${ID.mov2}`);
  });

  it('tipo desde el panel: «Ingresos» filtra, sale el chip «Solo ingresos» y su ✕ lo quita (sin pastilla)', async () => {
    responderCon(LISTA);
    renderRuta('/movimientos?periodo=todo');
    await screen.findByRole('heading', { name: /^14 oct/ });
    expect(screen.queryByTestId('pastilla-tipo')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Filtros activos' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Filtros' }));
    const panel = await screen.findByRole('dialog', { name: 'Filtros' });
    await userEvent.click(within(panel).getByRole('checkbox', { name: 'Ingresos' }));
    await userEvent.click(within(panel).getByRole('button', { name: 'Aplicar filtros' }));
    expect(new URL(ubicacion(), 'http://x').searchParams.get('tipo')).toBe('ingreso');
    await waitFor(() => expect(pasos(llamadasMovimientos('select').at(-1), 'in')).toContainEqual(['in', 'tipo', ['ingreso']]));

    const grupo = screen.getByRole('group', { name: 'Filtros activos' });
    expect(within(grupo).getAllByTestId('filtro-activo').map((c) => c.textContent)).toEqual(['Solo ingresos']);
    await userEvent.click(within(grupo).getByRole('button', { name: 'Quitar filtro: Solo ingresos' }));
    expect(new URL(ubicacion(), 'http://x').searchParams.get('tipo')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Filtros activos' })).not.toBeInTheDocument();
  });

  it('varios tipos: el chip los nombra y las funciones SQL reciben p_tipos', async () => {
    responderCon(LISTA);
    renderRuta('/movimientos?tipo=devolucion,gasto&periodo=todo');
    const grupo = await screen.findByRole('group', { name: 'Filtros activos' });
    expect(within(grupo).getAllByTestId('filtro-activo').map((c) => c.textContent)).toEqual(['Gastos + Devoluciones']);
    await waitFor(() => {
      const rpc = db().llamadas.find((l) => l.tabla === 'rpc:subtotales_por_dia');
      expect(paso(rpc, 'rpc')?.[1]).toMatchObject({ p_tipos: ['gasto', 'devolucion'] });
    });
    expect(pasos(llamadasMovimientos('select')[0], 'in')).toContainEqual(['in', 'tipo', ['gasto', 'devolucion']]);
  });

  it('filtros activos como chips con ✕ sobre la lista; quitarlos actualiza la URL (F17)', async () => {
    responderCon(LISTA);
    renderRuta(`/movimientos?desde=2026-10-01&hasta=2026-10-31&categoria=${ID.restaurantes}&q=cena`);
    const grupo = await screen.findByRole('group', { name: 'Filtros activos' });
    await waitFor(() =>
      expect(within(grupo).getAllByTestId('filtro-activo').map((c) => c.textContent)).toEqual([
        '01/10/2026 – 31/10/2026',
        'Restaurantes',
        '«cena»',
      ]),
    );
    await userEvent.click(within(grupo).getByRole('button', { name: 'Quitar filtro: Restaurantes' }));
    await waitFor(() => expect(ubicacion()).not.toContain('categoria='));
    expect(ubicacion()).toContain('desde=2026-10-01');
    await userEvent.click(within(grupo).getByRole('button', { name: 'Quitar todos' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Filtros activos' })).not.toBeInTheDocument());
    expect(ubicacion()).not.toMatch(/desde=|hasta=|q=/);
  });

  it('día cortado por la paginación: su total es del día entero y se avisa de lo que falta (F09)', async () => {
    const muchos = Array.from({ length: 51 }, (_, i) =>
      movimiento({
        id: `eeeeeeee-0000-4000-8000-${String(i).padStart(12, '0')}`,
        fecha: i < 48 ? '2026-10-14' : '2026-10-13',
        created_at: `2026-10-14T10:${String(59 - i).padStart(2, '0')}:00+00:00`,
        concepto: `Gasto ${i}`,
      }),
    );
    responderCon([], (l) => {
      if (l.tabla === 'rpc:subtotales_por_dia') {
        // El 13 tiene 5 movimientos; la primera página solo trae 2.
        return { data: [{ fecha: '2026-10-14', n: 48, balance: '-480.00' }, { fecha: '2026-10-13', n: 5, balance: '-50.00' }], error: null };
      }
      return l.tabla === 'movimientos' ? { data: muchos, error: null } : undefined;
    });
    renderRuta('/movimientos');
    expect(await screen.findByTestId('mas-del-dia')).toHaveTextContent('Ver 3 movimientos más de este día');
    expect(screen.getAllByTestId('mas-del-dia')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: /^13 oct/ })).toHaveTextContent('incluidos los movimientos aún no cargados');
  });

  it('panel de filtros: periodo y varios tipos; «Aplicar» y «Limpiar filtros»; sin «Personalizado» de momento', async () => {
    responderCon(LISTA);
    renderRuta('/movimientos');
    await screen.findByRole('heading', { name: /^14 oct/ });
    await userEvent.click(screen.getByRole('button', { name: 'Filtros' }));
    const panel = await screen.findByRole('dialog', { name: 'Filtros' });
    await userEvent.click(within(panel).getByRole('button', { name: /^Periodo:/ }));
    expect(screen.queryByRole('option', { name: /Personalizado/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('option', { name: 'Últimos 7 días' }));
    expect(within(panel).queryByLabelText('Desde')).not.toBeInTheDocument();
    expect(within(panel).getByRole('checkbox', { name: 'Todos' })).toBeChecked();
    await userEvent.click(within(panel).getByRole('checkbox', { name: 'Devoluciones' }));
    await userEvent.click(within(panel).getByRole('checkbox', { name: 'Gastos' }));
    expect(within(panel).getByRole('checkbox', { name: 'Todos' })).not.toBeChecked();
    await userEvent.click(within(panel).getByRole('button', { name: 'Aplicar filtros' }));
    const url = new URL(ubicacion(), 'http://x');
    expect(url.searchParams.get('periodo')).toBe('7d');
    expect(url.searchParams.get('tipo')).toBe('gasto,devolucion');

    await userEvent.click(screen.getByRole('button', { name: /^Filtros/ }));
    const otra = await screen.findByRole('dialog', { name: 'Filtros' });
    await userEvent.click(within(otra).getByRole('button', { name: 'Limpiar filtros' }));
    expect(ubicacion()).toBe('/movimientos');
  });

  const RESUMEN_FILTRO = {
    n: 5,
    ingresos: '1258.00',
    gastos_netos: '14.50',
    balance: '1243.50',
    ajustes: '3.12',
    dias: 21,
    gasto_medio_diario: '0.6904761904761905',
    categoria_id: ID.restaurantes,
    categoria_gasto: '38.50',
  };

  it('escritorio con filtros además del periodo: Entradas, Salidas y Neto por fecha real con la aclaración de la sección 8 (S4-01)', async () => {
    responderCon(LISTA, (l) => {
      if (l.tabla === 'rpc:resumen_filtro') return { data: [RESUMEN_FILTRO], error: null };
      if (l.tabla === 'rpc:entradas_salidas_filtro') {
        return {
          data: [{ n: 4, entradas: '1282.00', ingresos: '1258.00', devoluciones: '24.00', salidas: '38.50', neto: '1243.50' }],
          error: null,
        };
      }
      return undefined;
    });
    // Un filtro además del periodo (sin fechas: todo el historial) → resumen de lo filtrado.
    renderRuta('/movimientos?metodo=tarjeta');
    const panel = await screen.findByRole('complementary', { name: 'Resumen de tus movimientos' });
    await within(panel).findByText('5');
    const valor = (etiqueta: string) =>
      within(panel).getByText(etiqueta).nextElementSibling?.textContent?.replace(/\s/g, ' ');
    expect(within(panel).getByTestId('aclaracion-fecha-real')).toHaveTextContent(
      'Movimientos de dinero por su fecha real. No equivalen necesariamente a los ingresos y gastos del periodo, donde cada devolución cuenta en el mes de su compra.',
    );
    expect(valor('Entradas')).toBe('1.282,00 €');
    expect(within(panel).getByText('de ellas, 24,00 € de devoluciones')).toBeInTheDocument();
    expect(valor('Salidas')).toBe('38,50 €');
    expect(valor('Neto')).toBe('+1.243,50 €');
    // Lo que va por fecha real no se llama «Balance» ni «Gastos netos» (sección 8).
    expect(within(panel).queryByText('Balance')).not.toBeInTheDocument();
    expect(within(panel).queryByText('Gastos netos')).not.toBeInTheDocument();
    expect(valor('Media diaria de salidas menos devoluciones')).toBe('0,69 €');
    expect(within(panel).getByText('en 21 días, por fecha real')).toBeInTheDocument();
    expect(valor('Categoría principal')).toBe('Restaurantes');
    expect(valor('Ajustes (aparte: no son entradas ni salidas)')).toBe('+3,12 €');
    // Mismos filtros que la lista.
    const rpc = db().llamadas.find((l) => l.tabla === 'rpc:entradas_salidas_filtro');
    expect(paso(rpc, 'rpc')?.[1]).toMatchObject({ p_tipos: null, p_desde: null, p_hasta: null });
    expect(String(paso(rpc, 'select')?.[1])).toContain('entradas::text');
  });

  const COMPARATIVA = {
    gastos_netos: '741.67',
    gastos_netos_anterior: '662.21',
    variacion_gastos: '11.9992',
    ingresos: '1258.00',
    ingresos_anterior: '1258.00',
    variacion_ingresos: '0.0000',
    balance: '516.33',
    balance_anterior: '595.79',
    variacion_balance: null,
    dias: 20,
    gasto_medio_diario: '37.0835',
    mayor_concepto: null,
    mayor_importe: null,
  };

  function responderPanelPeriodo(comparativa: Record<string, string | null> = {}) {
    responderCon(LISTA, (l) => {
      if (l.tabla === 'rpc:comparativa_estadisticas') return { data: { ...COMPARATIVA, ...comparativa }, error: null };
      if (l.tabla === 'rpc:gasto_por_categoria') {
        return {
          data: [
            { categoria_id: ID.restaurantes, nombre: 'Restaurantes', color: '#ff8a3d', gasto: '500.00' },
            { categoria_id: ID.ocio, nombre: 'Ocio', color: '#7c5cff', gasto: '241.67' },
          ],
          error: null,
        };
      }
      if (l.tabla === 'rpc:resumen_filtro') return { data: [RESUMEN_FILTRO], error: null };
      if (l.tabla === 'rpc:entradas_salidas_filtro') {
        return { data: [{ n: 4, entradas: '1282.00', ingresos: '1258.00', devoluciones: '24.00', salidas: '38.50', neto: '1243.50' }], error: null };
      }
      return undefined;
    });
  }

  it('escritorio, solo periodo: gastos netos imputados, comparación en rojo si suben y gasto por categoría (secciones 3 y 8)', async () => {
    responderPanelPeriodo();
    renderRuta('/movimientos');
    const panel = await screen.findByRole('complementary', { name: 'Resumen de tus movimientos' });
    const total = await within(panel).findByTestId('total-periodo');
    expect(total.textContent?.replace(/\s/g, ' ')).toBe('741,67 €');
    expect(within(panel).getByText(/^Gastos netos · 21 sept – 20 oct$/)).toBeInTheDocument();

    // Mismo tramo del mes anterior (regla d'); que suban los gastos es rojo (color por significado).
    const comparacion = within(panel).getByTestId('comparacion-periodo');
    expect(comparacion.textContent?.replace(/\s/g, ' ')).toBe('Suben 12,0 %vs. 22 ago – 20 sept');
    expect(within(comparacion).getByText(/12,0/).closest('span.font-semibold')).toHaveClass('text-negativo');
    const rpc = db().llamadas.find((l) => l.tabla === 'rpc:comparativa_estadisticas');
    expect(paso(rpc, 'rpc')?.[1]).toEqual({ p_desde: '2026-09-21', p_hasta: '2026-10-20', p_desde_ant: '2026-08-22', p_hasta_ant: '2026-09-20' });

    // Categorías: % sobre la suma de las positivas (sección 8).
    const categorias = within(panel).getByRole('list', { name: 'Gasto por categoría' });
    expect(within(categorias).getAllByRole('listitem').map((li) => li.textContent?.replace(/\s/g, ' '))).toEqual([
      'Restaurantes67,4 %',
      'Ocio32,6 %',
    ]);
    expect(within(panel).getByText('Media diaria').nextElementSibling?.textContent?.replace(/\s/g, ' ')).toBe('37,08 €');
    // Los totales de la lista por fecha real, aparte y con su aclaración.
    expect(within(panel).getByTestId('aclaracion-fecha-real')).toBeInTheDocument();
    expect(within(panel).getByText('Salidas').nextElementSibling?.textContent?.replace(/\s/g, ' ')).toBe('38,50 €');
    expect(within(panel).getByRole('link', { name: 'Ver estadísticas' })).toHaveAttribute('href', '/estadisticas');
  });

  it('escritorio: si bajan los gastos, verde; sin base del periodo anterior, «Sin datos del periodo anterior»; con «Todo», sin comparación', async () => {
    responderPanelPeriodo({ variacion_gastos: '-8.5000' });
    const { unmount } = renderRuta('/movimientos?periodo=7d');
    let panel = await screen.findByRole('complementary', { name: 'Resumen de tus movimientos' });
    const comparacion = await within(panel).findByTestId('comparacion-periodo');
    expect(comparacion.textContent?.replace(/\s/g, ' ')).toBe('Bajan 8,5 %vs. 7 oct – 13 oct');
    expect(within(comparacion).getByText(/8,5/).closest('span.font-semibold')).toHaveClass('text-positivo');
    unmount();

    responderPanelPeriodo({ variacion_gastos: null, gastos_netos_anterior: '0.00' });
    const otra = renderRuta('/movimientos');
    panel = await screen.findByRole('complementary', { name: 'Resumen de tus movimientos' });
    expect(await within(panel).findByTestId('comparacion-periodo')).toHaveTextContent('Sin datos del periodo anterior');
    otra.unmount();

    responderPanelPeriodo();
    renderRuta('/movimientos?periodo=todo');
    panel = await screen.findByRole('complementary', { name: 'Resumen de tus movimientos' });
    await within(panel).findByTestId('total-periodo');
    expect(within(panel).queryByTestId('comparacion-periodo')).not.toBeInTheDocument();
    // «Todo»: desde el primer día con datos (la cuenta más antigua) hasta hoy, sin tramo anterior.
    const rpc = db().llamadas.filter((l) => l.tabla === 'rpc:comparativa_estadisticas').at(-1);
    expect(paso(rpc, 'rpc')?.[1]).toEqual({ p_desde: '2026-01-01', p_hasta: '2026-10-20' });
  });

  it('escritorio, solo ingresos: ingresos del periodo en verde si suben, por categoría de ingreso, media diaria y último ingreso', async () => {
    const INGRESOS: Movimiento[] = [
      movimiento({ id: ID.mov1, fecha: '2026-10-19', tipo: 'ingreso', importe: '1258.00', concepto: 'Nómina', categoria_id: ID.nomina, metodo: 'transferencia' }),
      movimiento({ id: ID.mov2, fecha: '2026-10-02', tipo: 'ingreso', importe: '42.00', concepto: 'Bizum cena', categoria_id: ID.nomina, metodo: 'bizum' }),
    ];
    responderCon(INGRESOS, (l) => {
      if (l.tabla === 'rpc:comparativa_estadisticas') {
        return { data: { ...COMPARATIVA, ingresos: '3900.00', ingresos_anterior: '3305.08', variacion_ingresos: '18.0000', dias: 30 }, error: null };
      }
      if (l.tabla === 'rpc:ingresos_por_categoria') {
        return {
          data: [
            { categoria_id: ID.nomina, nombre: 'Nómina', color: '#5fd3a0', ingreso: '2340.00' },
            { categoria_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', nombre: 'Otros ingresos', color: '#4cc9f0', ingreso: '1560.00' },
          ],
          error: null,
        };
      }
      return undefined;
    });
    renderRuta('/movimientos?tipo=ingreso&periodo=30d');
    const panel = await screen.findByRole('complementary', { name: 'Resumen de tus movimientos' });
    const total = await within(panel).findByTestId('total-periodo');
    expect(total.textContent?.replace(/\s/g, ' ')).toBe('+3.900,00 €');
    expect(total).toHaveClass('text-positivo');
    expect(within(panel).getByText(/^Ingresos en el periodo · 21 sept – 20 oct$/)).toBeInTheDocument();
    // Que suban los ingresos es bueno: verde (sección 8).
    const comparacion = within(panel).getByTestId('comparacion-periodo');
    expect(comparacion.textContent?.replace(/\s/g, ' ')).toBe('Suben 18,0 %vs. 22 ago – 20 sept');
    expect(within(comparacion).getByText(/18,0/).closest('span.font-semibold')).toHaveClass('text-positivo');
    const categorias = within(panel).getByRole('list', { name: 'Ingresos por categoría' });
    expect(within(categorias).getAllByRole('listitem').map((li) => li.textContent?.replace(/\s/g, ' '))).toEqual([
      'Nómina60,0 %',
      'Otros ingresos40,0 %',
    ]);
    // 3.900,00 / 30 días = 130,00; el último ingreso es el más reciente de la lista.
    expect(within(panel).getByText('Media diaria').nextElementSibling?.textContent?.replace(/\s/g, ' ')).toBe('+130,00 €');
    const ultimo = within(panel).getByText('Último ingreso');
    expect(ultimo.nextElementSibling?.textContent?.replace(/\s/g, ' ')).toBe('+1.258,00 €');
    expect(ultimo.nextElementSibling?.nextElementSibling).toHaveTextContent('19 oct');
    // En ingresos no se mezclan gastos ni categorías de gasto.
    expect(panel.textContent).not.toMatch(/Gastos netos|Salidas/);
    expect(db().llamadas.some((l) => l.tabla === 'rpc:gasto_por_categoria')).toBe(false);
  });

  it('con tipo=ingreso no dice «Balance» ni «Gastos netos 0,00» ni la media de gasto (C-01)', async () => {
    responderCon(LISTA, (l) => {
      if (l.tabla === 'rpc:resumen_filtro') {
        return { data: [{ ...RESUMEN_FILTRO, n: 1, gastos_netos: '0.00', balance: '1639.59', gasto_medio_diario: '0', categoria_id: null, categoria_gasto: null, ajustes: '0.00' }], error: null };
      }
      if (l.tabla === 'rpc:entradas_salidas_filtro') {
        return { data: [{ n: 1, entradas: '1639.59', ingresos: '1639.59', devoluciones: '0.00', salidas: '0.00', neto: '1639.59' }], error: null };
      }
      return undefined;
    });
    // Con otro filtro además de «solo ingresos» (método) sale el resumen de lo filtrado.
    renderRuta('/movimientos?tipo=ingreso&metodo=transferencia&desde=2026-11-01&hasta=2026-11-30');
    const panel = await screen.findByRole('complementary', { name: 'Resumen de tus movimientos' });
    await within(panel).findByText('Entradas');
    expect(within(panel).getByText('Entradas').nextElementSibling).toHaveTextContent('1.639,59 €');
    expect(panel.textContent).not.toMatch(/Balance|Gastos netos|Media diaria|Categoría principal/);
    // Con filtro de tipo no se concilian los gastos netos del periodo.
    expect(screen.queryByTestId('conciliacion-gastos-netos')).not.toBeInTheDocument();
  });

  /*
   * Destino del KPI «Gastos netos» de Inicio (S4-02). Cifras de la cuenta demo (inventadas):
   * noviembre 1.371,47 por compra y 1.153,67 por abono; octubre 3.019,45 y 3.237,25.
   */
  const MOV6 = 'dddddddd-0000-4000-8000-000000000006';
  const DESPLAZADAS_NOV = [
    { id: ID.mov1, fecha: '2026-11-30', importe: '54.80', concepto: 'Reembolso hotel', cuenta_id: ID.caixa, gasto_id: ID.mov2, gasto_fecha: '2026-10-23', gasto_concepto: 'Hotel congreso', gasto_importe: '54.80', efecto: 'abonada_en_periodo' },
    { id: ID.mov3, fecha: '2026-11-30', importe: '128.00', concepto: 'Reembolso vuelo', cuenta_id: ID.caixa, gasto_id: ID.mov4, gasto_fecha: '2026-10-23', gasto_concepto: 'Vuelo congreso', gasto_importe: '128.00', efecto: 'abonada_en_periodo' },
    { id: ID.mov5, fecha: '2026-11-30', importe: '35.00', concepto: 'Reembolso taxis', cuenta_id: ID.caixa, gasto_id: MOV6, gasto_fecha: '2026-10-24', gasto_concepto: 'Taxis congreso', gasto_importe: '46.30', efecto: 'abonada_en_periodo' },
  ];
  const conciliacionDemo = (l: Llamada): Respuesta | undefined => {
    const args = paso(l, 'rpc')?.[1] as { p_desde?: string } | undefined;
    const nov = args?.p_desde === '2026-11-01';
    if (l.tabla === 'rpc:conciliacion_gastos_netos') {
      return {
        data: [
          nov
            ? { gastos: '1421.47', devoluciones_compra: '50.00', gastos_netos_compra: '1371.47', devoluciones_abono: '267.80', gastos_netos_abono: '1153.67', diferencia: '217.80' }
            : { gastos: '3540.24', devoluciones_compra: '520.79', gastos_netos_compra: '3019.45', devoluciones_abono: '302.99', gastos_netos_abono: '3237.25', diferencia: '-217.80' },
        ],
        error: null,
      };
    }
    if (l.tabla === 'rpc:devoluciones_desplazadas_periodo') {
      return {
        data: nov ? DESPLAZADAS_NOV : DESPLAZADAS_NOV.map((d) => ({ ...d, efecto: 'comprada_en_periodo' })),
        error: null,
      };
    }
    return undefined;
  };

  it('noviembre (destino del KPI): 1.371,47 por compra, 1.153,67 por abono y las 3 devoluciones que suman 217,80', async () => {
    responderCon(LISTA, conciliacionDemo);
    renderRuta('/movimientos?desde=2026-11-01&hasta=2026-11-30');
    const bloque = await screen.findByTestId('conciliacion-gastos-netos');
    // Fuera del panel lateral (oculto en móvil): se ve en móvil y en escritorio.
    expect(bloque.closest('aside')).toBeNull();
    expect(
      within(bloque).getByRole('heading', { name: 'Cómo se llega a tus gastos netos del 01/11/2026 al 30/11/2026' }),
    ).toBeInTheDocument();
    expect(await within(bloque).findByTestId('gastos-netos-compra')).toHaveTextContent('1.371,47 €');
    expect(within(bloque).getByTestId('gastos-netos-abono')).toHaveTextContent('1.153,67 €');
    expect(within(bloque).getByTestId('diferencia')).toHaveTextContent('+217,80 €');
    expect(within(bloque).getByText('Gastos netos por fecha de compra (Inicio y Estadísticas)')).toBeInTheDocument();
    expect(within(bloque).getByText('Gastos menos devoluciones abonadas en el periodo (fecha real)')).toBeInTheDocument();
    // §8: «Gastos netos» solo nombra la cifra por fecha de compra; la lista no muestra la otra cifra.
    expect(within(bloque).getAllByText(/gastos netos/i).map((n) => n.textContent)).toEqual([
      'Cómo se llega a tus gastos netos del 01/11/2026 al 30/11/2026',
      'Gastos netos por fecha de compra (Inicio y Estadísticas)',
    ]);
    expect(bloque.textContent).not.toContain('esta lista)');
    const filas = within(bloque).getAllByTestId('devolucion-desplazada').map((f) => f.textContent?.replace(/\s/g, ' '));
    expect(filas).toEqual([
      'Reembolso hotel (54,80 €) abonada el 30/11/2026, de una compra del 23/10/2026 de 54,80 €: «Hotel congreso»+54,80 €',
      'Reembolso vuelo (128,00 €) abonada el 30/11/2026, de una compra del 23/10/2026 de 128,00 €: «Vuelo congreso»+128,00 €',
      'Reembolso taxis (35,00 €) abonada el 30/11/2026, de una compra del 24/10/2026 de 46,30 €: «Taxis congreso»+35,00 €',
    ]);
    // Cada devolución y su compra enlazan a su detalle.
    expect(within(bloque).getByRole('link', { name: '«Taxis congreso»' })).toHaveAttribute('href', `/movimientos/${MOV6}`);
    expect(within(bloque).getByRole('link', { name: 'Reembolso taxis' })).toHaveAttribute('href', `/movimientos/${ID.mov5}`);
    const rpc = db().llamadas.find((l) => l.tabla === 'rpc:conciliacion_gastos_netos');
    expect(paso(rpc, 'rpc')?.[1]).toEqual({ p_desde: '2026-11-01', p_hasta: '2026-11-30' });
    expect(String(paso(rpc, 'select')?.[1])).toContain('gastos_netos_compra::text');
  });

  it('octubre: 3.019,45 por compra y 3.237,25 por abono; las 3 compras de octubre abonadas en noviembre restan', async () => {
    responderCon(LISTA, conciliacionDemo);
    renderRuta('/movimientos?desde=2026-10-01&hasta=2026-10-31');
    const bloque = await screen.findByTestId('conciliacion-gastos-netos');
    expect(await within(bloque).findByTestId('gastos-netos-compra')).toHaveTextContent('3.019,45 €');
    expect(within(bloque).getByTestId('gastos-netos-abono')).toHaveTextContent('3.237,25 €');
    expect(within(bloque).getByTestId('diferencia')).toHaveTextContent('-217,80 €');
    const filas = within(bloque).getAllByTestId('devolucion-desplazada').map((f) => f.textContent?.replace(/\s/g, ' '));
    expect(filas[0]).toBe(
      'Reembolso hotel (54,80 €) de una compra del 23/10/2026 de 54,80 €, abonada fuera del periodo, el 30/11/2026: «Hotel congreso»-54,80 €',
    );
  });

  it('sin devoluciones: «0,00 €», nunca «-0,00 €», y lo dice', async () => {
    responderCon(LISTA, (l) => {
      if (l.tabla === 'rpc:conciliacion_gastos_netos') {
        return {
          data: [{ gastos: '80.00', devoluciones_compra: '0.00', gastos_netos_compra: '80.00', devoluciones_abono: '0.00', gastos_netos_abono: '80.00', diferencia: '0.00' }],
          error: null,
        };
      }
      return l.tabla === 'rpc:devoluciones_desplazadas_periodo' ? { data: [], error: null } : undefined;
    });
    renderRuta('/movimientos?desde=2026-09-01&hasta=2026-09-30');
    const bloque = await screen.findByTestId('conciliacion-gastos-netos');
    await within(bloque).findByTestId('gastos-netos-compra');
    expect(bloque.textContent).not.toContain('-0,00');
    expect(within(bloque).getByText('Devoluciones de compras de este periodo').nextElementSibling).toHaveTextContent(/^0,00\s€$/);
    expect(within(bloque).getByText('Ninguna devolución cruza de periodo: los dos criterios coinciden.')).toBeInTheDocument();
  });

  it('al cambiar las fechas no enseña las cifras del rango anterior bajo el título nuevo', async () => {
    let soltar: () => void = () => {};
    const pendiente = new Promise<void>((r) => {
      soltar = r;
    });
    responderCon(LISTA, (l) => {
      const args = paso(l, 'rpc')?.[1] as { p_desde?: string } | undefined;
      if (args?.p_desde === '2026-10-01' && ['rpc:conciliacion_gastos_netos', 'rpc:devoluciones_desplazadas_periodo'].includes(l.tabla)) {
        // Octubre tarda: mientras tanto no puede verse noviembre.
        return pendiente.then(() => conciliacionDemo(l)) as unknown as Respuesta;
      }
      return conciliacionDemo(l);
    });
    renderRuta('/movimientos?desde=2026-11-01&hasta=2026-11-30');
    const bloque = await screen.findByTestId('conciliacion-gastos-netos');
    expect(await within(bloque).findByTestId('gastos-netos-compra')).toHaveTextContent('1.371,47 €');
    await userEvent.click(screen.getByRole('button', { name: /^Filtros/ }));
    const dialogo = await screen.findByRole('dialog', { name: 'Filtros' });
    fireEvent.change(within(dialogo).getByLabelText('Desde'), { target: { value: '2026-10-01' } });
    fireEvent.change(within(dialogo).getByLabelText('Hasta'), { target: { value: '2026-10-31' } });
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Aplicar filtros' }));
    const nuevo = await screen.findByRole('heading', { name: 'Cómo se llega a tus gastos netos del 01/10/2026 al 31/10/2026' });
    const bloqueNuevo = nuevo.closest('section') as HTMLElement;
    expect(within(bloqueNuevo).queryByText(/1\.371,47/)).not.toBeInTheDocument();
    soltar();
    expect(await within(bloqueNuevo).findByTestId('gastos-netos-compra')).toHaveTextContent('3.019,45 €');
  });

  it('sin rango de fechas completo, o con más filtros, no hay conciliación', async () => {
    responderCon(LISTA, conciliacionDemo);
    const { unmount } = renderRuta('/movimientos?desde=2026-11-01');
    await screen.findByRole('heading', { name: /^14 oct/ });
    expect(screen.queryByTestId('conciliacion-gastos-netos')).not.toBeInTheDocument();
    unmount();
    renderRuta(`/movimientos?desde=2026-11-01&hasta=2026-11-30&categoria=${ID.restaurantes}`);
    await screen.findByRole('heading', { name: /^14 oct/ });
    expect(screen.queryByTestId('conciliacion-gastos-netos')).not.toBeInTheDocument();
  });

  it('móvil: deslizar una fila muestra Editar y Borrar; borrar pide confirmación', async () => {
    responderCon(LISTA, (l) =>
      l.tabla === 'movimientos' && operacion(l) === 'delete' ? { data: [{ id: ID.mov2 }], error: null } : undefined,
    );
    renderRuta('/movimientos');
    const fila = await screen.findByRole('link', { name: /Cena con amigos/ });
    const acciones = within(fila.closest('li') as HTMLElement).getByTestId('acciones-fila');
    expect(acciones).toHaveAttribute('inert');
    // En reposo no asoma ni un píxel del panel por las esquinas de la fila (F12).
    expect(acciones).toHaveClass('invisible');

    fireEvent.touchStart(fila, { touches: [{ clientX: 300, clientY: 20 }] });
    fireEvent.touchMove(fila, { touches: [{ clientX: 120, clientY: 24 }] });
    fireEvent.touchEnd(fila, { touches: [] });
    expect(acciones).not.toHaveAttribute('inert');
    expect(acciones).not.toHaveClass('invisible');
    expect(within(acciones).getByRole('link', { name: 'Editar' })).toHaveAttribute('href', `/movimientos/${ID.mov2}/editar`);

    await userEvent.click(within(acciones).getByRole('button', { name: 'Borrar' }));
    const dialogo = await screen.findByRole('dialog', { name: '¿Borrar este movimiento?' });
    expect(llamadasMovimientos('delete')).toHaveLength(0);
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Borrar' }));
    await waitFor(() => expect(llamadasMovimientos('delete')).toHaveLength(1));
    expect(pasos(llamadasMovimientos('delete')[0], 'eq')).toEqual([['eq', 'id', ID.mov2]]);
  });

  it('un desplazamiento vertical no abre las acciones (es scroll)', async () => {
    responderCon(LISTA);
    renderRuta('/movimientos');
    const fila = await screen.findByRole('link', { name: /Cena con amigos/ });
    fireEvent.touchStart(fila, { touches: [{ clientX: 300, clientY: 20 }] });
    fireEvent.touchMove(fila, { touches: [{ clientX: 290, clientY: 200 }] });
    fireEvent.touchEnd(fila, { touches: [] });
    expect(within(fila.closest('li') as HTMLElement).getByTestId('acciones-fila')).toHaveAttribute('inert');
  });

  it('pide importes como texto, en orden keyset y de 50 en 50 (+1 para saber si hay más)', async () => {
    const muchos = Array.from({ length: 51 }, (_, i) =>
      movimiento({
        id: `eeeeeeee-0000-4000-8000-${String(i).padStart(12, '0')}`,
        fecha: '2026-10-14',
        created_at: `2026-10-14T10:${String(59 - i).padStart(2, '0')}:00+00:00`,
        concepto: `Gasto ${i}`,
      }),
    );
    let pagina = 0;
    responderCon([], (l) => {
      if (l.tabla !== 'movimientos') return undefined;
      pagina += 1;
      return { data: pagina === 1 ? muchos : [movimiento({ id: ID.mov5, fecha: '2026-10-01', concepto: 'Último' })], error: null };
    });
    renderRuta('/movimientos');

    expect(await screen.findByText('Gasto 49')).toBeInTheDocument();
    expect(screen.queryByText('Gasto 50')).not.toBeInTheDocument();
    const primera = llamadasMovimientos('select')[0];
    expect(String(paso(primera, 'select')?.[1])).toContain('importe::text');
    expect(pasos(primera, 'order').map((p) => p[1])).toEqual(['fecha', 'created_at', 'id']);
    expect(paso(primera, 'limit')?.[1]).toBe(51);

    await userEvent.click(screen.getByRole('button', { name: 'Cargar más' }));
    expect(await screen.findByText('Último')).toBeInTheDocument();
    const segunda = llamadasMovimientos('select')[1];
    const ultimo = muchos[49];
    expect(String(paso(segunda, 'or')?.[1])).toContain(`id.lt."${ultimo?.id}"`);
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
  });

  it('la búsqueda va a la URL y llega a la consulta sin caracteres reservados', async () => {
    responderCon(LISTA);
    renderRuta('/movimientos');
    await screen.findByRole('heading', { name: /^14 oct/ });

    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'cena),id.neq.0');
    await waitFor(() => expect(ubicacion()).toContain('q=cena'));
    await waitFor(() => {
      const ors = llamadasMovimientos('select').flatMap((l) => pasos(l, 'or').map((p) => String(p[1])));
      expect(ors).toContain('concepto.ilike."*cena id neq 0*",comercio.ilike."*cena id neq 0*"');
    });
  });

  it('filtros en la URL: se leen al entrar; quitar el chip del tipo conserva los demás', async () => {
    responderCon(LISTA);
    renderRuta(`/movimientos?tipo=gasto&cuenta=${ID.caixa}`);
    await screen.findByRole('heading', { name: /^14 oct/ });

    const consulta = llamadasMovimientos('select')[0];
    expect(pasos(consulta, 'in')).toContainEqual(['in', 'tipo', ['gasto']]);
    expect(pasos(consulta, 'or')).toContainEqual(['or', `cuenta_id.eq.${ID.caixa},cuenta_destino_id.eq.${ID.caixa}`]);

    const grupo = await screen.findByRole('group', { name: 'Filtros activos' });
    await waitFor(() => expect(within(grupo).getAllByTestId('filtro-activo')[0]).toHaveTextContent('Solo gastos'));
    await userEvent.click(within(grupo).getByRole('button', { name: 'Quitar filtro: Solo gastos' }));
    expect(ubicacion()).toBe(`/movimientos?cuenta=${ID.caixa}`);
  });

  it('con fechas a mano (llegan por enlace), el panel deja retocarlas y escribe fechas y método en la URL', async () => {
    responderCon(LISTA);
    renderRuta('/movimientos?desde=2026-10-01&hasta=2026-10-15');
    await screen.findByRole('heading', { name: /^14 oct/ });
    expect(screen.getByTestId('selector-periodo')).toHaveAccessibleName('Periodo: Personalizado');

    await userEvent.click(screen.getByRole('button', { name: /^Filtros/ }));
    const hoja = await screen.findByRole('dialog', { name: 'Filtros' });
    expect(within(hoja).getByLabelText('Desde')).toHaveValue('2026-10-01');
    fireEvent.change(within(hoja).getByLabelText('Hasta'), { target: { value: '2026-10-31' } });
    await userEvent.click(within(hoja).getByRole('button', { name: /^Método de pago:/ }));
    await userEvent.click(screen.getByRole('option', { name: 'Bizum' }));
    await userEvent.click(within(hoja).getByRole('button', { name: 'Aplicar filtros' }));

    expect(ubicacion()).toBe('/movimientos?desde=2026-10-01&hasta=2026-10-31&metodo=bizum');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('sin resultados con filtros ofrece quitarlos', async () => {
    responderCon([]);
    renderRuta('/movimientos?tipo=gasto&q=nada');
    await userEvent.click(await screen.findByRole('button', { name: 'Quitar filtros' }));
    // Se quitan los filtros y se conserva el periodo (sin fechas en la URL era «Todo»).
    expect(ubicacion()).toBe('/movimientos?periodo=todo');
  });

  it('sin movimientos en el periodo (y sin más filtros) ofrece ver todo el historial', async () => {
    responderCon([]);
    renderRuta('/movimientos');
    expect(await screen.findByText('No hay movimientos en este periodo')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver todo el historial' }));
    expect(ubicacion()).toBe('/movimientos?periodo=todo');
  });

  it('selector de periodo: por defecto «Últimos 30 días»; al cambiarlo, la URL guarda el periodo y la consulta sus fechas', async () => {
    responderCon(LISTA);
    renderRuta('/movimientos');
    await screen.findByRole('heading', { name: /^14 oct/ });
    expect(pasos(llamadasMovimientos('select')[0], 'gte')).toContainEqual(['gte', 'fecha', '2026-09-21']);
    const selector = screen.getByTestId('selector-periodo');
    expect(selector).toHaveAccessibleName('Periodo: Últimos 30 días');
    await userEvent.click(selector);
    const opciones = screen.getAllByRole('option').map((o) => o.textContent);
    // «Personalizado (desde / hasta)» no se ofrece de momento.
    expect(opciones).toEqual(['Últimos 7 días', 'Últimos 30 días', 'Últimos 3 meses', 'Este año', 'Todo']);
    // Teclado: flecha abajo e Intro eligen la siguiente opción.
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(ubicacion()).toBe('/movimientos?periodo=3m');
    await waitFor(() => expect(pasos(llamadasMovimientos('select').at(-1), 'gte')).toContainEqual(['gte', 'fecha', '2026-07-21']));
    // Con un periodo rápido no hay chip de fechas ni bloque de conciliación (eso es para fechas a mano).
    expect(screen.queryByRole('group', { name: 'Filtros activos' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('conciliacion-gastos-netos')).not.toBeInTheDocument();
  });

  it('una tarjeta por día: la fecha encima y las filas del día dentro de la misma lista', async () => {
    responderCon(LISTA);
    renderRuta('/movimientos?periodo=todo');
    const dia = await screen.findByRole('region', { name: /^14 oct/ });
    const filas = within(dia).getAllByRole('listitem');
    expect(filas).toHaveLength(1);
    expect(within(dia).getByRole('list')).toHaveClass('rounded-2xl', 'border');
  });

  it('sin ajustes (y sin más filtros) no es «sin resultados»: todavía no has hecho ninguno', async () => {
    responderCon([]);
    renderRuta('/movimientos?tipo=ajuste');
    expect(await screen.findByText('Todavía no has hecho ningún ajuste')).toBeInTheDocument();
    expect(screen.queryByText('No hay movimientos con estos filtros')).not.toBeInTheDocument();
  });
});

describe('Categorías por defecto traducidas', () => {
  // Ocio y Nómina son las por defecto (con clave); «Comidas fuera» es una por defecto que el
  // usuario renombró (ya sin clave) y se ve tal cual en cualquier idioma.
  const CATEGORIAS_CON_CLAVE = CATEGORIAS.map((c) =>
    c.id === ID.ocio
      ? { ...c, clave: 'ocio' }
      : c.id === ID.nomina
        ? { ...c, clave: 'nomina' }
        : { ...c, nombre: 'Comidas fuera', clave: null },
  );
  const responder = () =>
    responderCon(LISTA, (l) => (l.tabla === 'categorias' ? { data: CATEGORIAS_CON_CLAVE, error: null } : undefined));
  const renderConIdioma = (ruta: string, idioma: 'en' | 'ca') =>
    renderConApp(
      <Routes>
        <Route path="/movimientos" element={<PaginaMovimientos />} />
        <Route path="/movimientos/nuevo" element={<PaginaNuevoMovimiento />} />
      </Routes>,
      { ruta, sesion: sesionFalsa(), idioma },
    );

  it('en inglés, la lista y el panel de filtros muestran el nombre traducido; las propias, tal cual', async () => {
    responder();
    renderConIdioma('/movimientos', 'en');
    expect(await screen.findByText(/^Leisure · /)).toBeInTheDocument();
    expect(screen.getByText(/^Comidas fuera · /)).toBeInTheDocument();
    expect(screen.getByText(/^Salary · /)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    const hoja = await screen.findByRole('dialog', { name: 'Filters' });
    await userEvent.click(within(hoja).getByRole('button', { name: /^Category:/ }));
    const opciones = screen.getAllByRole('option').map((o) => o.textContent);
    expect(opciones).toEqual(expect.arrayContaining(['Leisure', 'Comidas fuera', 'Salary']));
    expect(opciones).not.toContain('Ocio');
  });

  it('en catalán, el selector del formulario también', async () => {
    responder();
    renderConIdioma('/movimientos/nuevo', 'ca');
    const selector = await screen.findByRole('radiogroup', { name: 'Categoria' });
    const oci = within(selector).getByRole('radio', { name: 'Oci' });
    expect(oci).not.toHaveTextContent('🎉');
    expect(oci.querySelector('[data-icono]')).toHaveAttribute('data-icono', 'wine');
    expect(within(selector).getByRole('radio', { name: 'Comidas fuera' })).toBeInTheDocument();
  });
});

describe('Detalle y borrado', () => {
  it('muestra la fecha real, cuándo se apuntó y si cuenta en el balance', async () => {
    const m = movimiento({
      id: ID.mov2,
      fecha: '2026-10-17',
      created_at: '2026-10-19T22:30:00+00:00', // 20/10 a las 00:30 en Madrid
      concepto: 'Cena con amigos',
      categoria_id: ID.restaurantes,
      metodo: 'apple_pay',
      origen: 'apple_pay',
      importe: '38.00',
      notas: 'Cena en el centro',
    });
    responderCon([m]);
    renderRuta(`/movimientos/${ID.mov2}`);

    expect(await screen.findByRole('heading', { name: 'Cena con amigos' })).toBeInTheDocument();
    expect(screen.getByText('17/10/2026 · apuntado el 20/10/2026')).toBeInTheDocument();
    expect(screen.getByText(conTexto('-38,00 €'))).toBeInTheDocument();
    expect(screen.getByText('Sale de Banco Uno')).toBeInTheDocument();
    expect(screen.getByText('Apple Pay (atajo)')).toBeInTheDocument();
    expect(screen.getByText('Sí, suma a los gastos del mes.')).toBeInTheDocument();
    expect(screen.getByText('Cena en el centro')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Editar' })).toHaveAttribute('href', `/movimientos/${ID.mov2}/editar`);
  });

  it('traspaso: explica que no cuenta en el balance', async () => {
    responderCon([LISTA[2] as Movimiento]);
    renderRuta(`/movimientos/${ID.mov3}`);
    expect(await screen.findByText('Banco Uno → Banco Dos')).toBeInTheDocument();
    expect(screen.getByText(/No: es dinero tuyo moviéndose entre tus cuentas/)).toBeInTheDocument();
  });

  it('borrar pide confirmación; cancelar no borra', async () => {
    responderCon(LISTA, (l) =>
      l.tabla === 'movimientos' && operacion(l) === 'delete' ? { data: [{ id: ID.mov2 }], error: null } : undefined,
    );
    renderRuta(`/movimientos/${ID.mov2}`);
    await screen.findByRole('heading', { name: 'Cena con amigos' });

    await userEvent.click(screen.getByRole('button', { name: 'Borrar' }));
    const dialogo = await screen.findByRole('dialog', { name: '¿Borrar este movimiento?' });
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(llamadasMovimientos('delete')).toHaveLength(0);

    await userEvent.click(screen.getByRole('button', { name: 'Borrar' }));
    const otra = await screen.findByRole('dialog', { name: '¿Borrar este movimiento?' });
    await userEvent.click(within(otra).getByRole('button', { name: 'Borrar' }));

    await waitFor(() => expect(ubicacion()).toBe('/movimientos'));
    const borrado = llamadasMovimientos('delete')[0];
    expect(pasos(borrado, 'eq')).toEqual([['eq', 'id', ID.mov2]]);
  });

  it('con una cuenta cerrada no deja editar ni borrar', async () => {
    responderCon([movimiento({ id: ID.mov1, concepto: 'Antiguo', cuenta_id: ID.cerrada, fecha: '2026-03-01' })]);
    renderRuta(`/movimientos/${ID.mov1}`);
    expect(await screen.findByText(/La cuenta Banco Viejo está cerrada/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Borrar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Editar' })).toBeDisabled();
  });
});

describe('Formulario', () => {
  const respuestaInsert = (l: Llamada): Respuesta | undefined =>
    l.tabla === 'movimientos' && operacion(l) === 'insert' ? { data: { id: 'nuevo' }, error: null } : undefined;

  const insertado = () => paso(llamadasMovimientos('insert')[0], 'insert')?.[1];

  it('fecha real (sección 11): un gasto apuntado el martes 20/10 con fecha sábado 17/10 se envía con fecha 2026-10-17', async () => {
    responderCon([], respuestaInsert);
    renderRuta('/movimientos/nuevo');

    const importe = await screen.findByLabelText('Importe');
    // Tablet: el formulario se centra y no pasa de 640 px (F24); Hoy/Ayer, 44 px pulsables con el dedo (F27).
    expect(importe.closest('[data-testid="contenido-formulario"]')).toHaveClass('mx-auto', 'md:max-w-[40rem]');
    expect(screen.getByRole('button', { name: 'Hoy' })).toHaveClass('area-tactil');
    await userEvent.type(importe, '38,5');
    await elegirCategoria('Restaurantes');
    expect(screen.getByLabelText('Sale de')).toHaveValue(ID.caixa); // principal por defecto
    expect(screen.getByLabelText('Fecha en que ocurrió')).toHaveValue('2026-10-20'); // hoy en Madrid
    fireEvent.change(screen.getByLabelText('Fecha en que ocurrió'), { target: { value: '2026-10-17' } });
    await userEvent.type(screen.getByLabelText('Concepto'), 'Cena');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(insertado()).toBeDefined());
    expect(insertado()).toEqual({
      tipo: 'gasto',
      importe: '38.50',
      fecha: '2026-10-17',
      concepto: 'Cena',
      notas: null,
      categoria_id: ID.restaurantes,
      metodo: 'tarjeta',
      cuenta_id: ID.caixa,
      cuenta_destino_id: null,
      devolucion_de: null,
      sentido: null,
      origen: 'app',
    });
  });

  it('no envía nada inválido: importe 0 y fecha futura', async () => {
    responderCon([], respuestaInsert);
    renderRuta('/movimientos/nuevo');
    await userEvent.type(await screen.findByLabelText('Importe'), '0');
    fireEvent.change(screen.getByLabelText('Fecha en que ocurrió'), { target: { value: '2026-10-21' } });
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Introduce un importe mayor que 0.')).toBeInTheDocument();
    expect(screen.getByText('La fecha no puede ser futura: apunta el día en que ocurrió.')).toBeInTheDocument();
    expect(llamadasMovimientos('insert')).toHaveLength(0);
  });

  it('método según la cuenta: banco → Tarjeta (se puede cambiar, sin Efectivo); efectivo → sin preguntar', async () => {
    responderCon([]);
    renderRuta('/movimientos/nuevo');
    const metodo = await screen.findByRole('radiogroup', { name: 'Método de pago' });
    expect(within(metodo).getAllByRole('radio').map((r) => r.textContent)).toEqual([
      'Tarjeta',
      'Apple Pay',
      'Bizum',
      'Domiciliación',
      'Transferencia',
    ]);
    expect(within(metodo).getByRole('radio', { name: 'Tarjeta' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(within(metodo).getByRole('radio', { name: 'Domiciliación' }));
    expect(within(metodo).getByRole('radio', { name: 'Domiciliación' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.selectOptions(screen.getByLabelText('Sale de'), ID.efectivo);
    expect(screen.queryByRole('radiogroup', { name: 'Método de pago' })).not.toBeInTheDocument();
    // Al volver a un banco, vuelve el de por defecto (Tarjeta).
    await userEvent.selectOptions(screen.getByLabelText('Sale de'), ID.caixa);
    expect(
      within(await screen.findByRole('radiogroup', { name: 'Método de pago' })).getByRole('radio', { name: 'Tarjeta' }),
    ).toHaveAttribute('aria-checked', 'true');
    // las cuentas cerradas no se ofrecen
    expect(within(screen.getByLabelText('Sale de')).queryByRole('option', { name: 'Banco Viejo' })).not.toBeInTheDocument();
  });

  it('ingreso: la cuenta es la de destino («Entra en»); la nómina no pregunta el método (transferencia)', async () => {
    responderCon([], respuestaInsert);
    renderRuta('/movimientos/nuevo');
    await userEvent.click(await screen.findByRole('radio', { name: 'Ingreso' }));
    await userEvent.type(screen.getByLabelText('Importe'), '1.258,00');
    await elegirCategoria('Nómina');
    await userEvent.selectOptions(screen.getByLabelText('Entra en'), ID.ing);
    expect(screen.queryByRole('radiogroup', { name: 'Método de pago' })).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Concepto'), 'Nómina');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(insertado()).toBeDefined());
    expect(insertado()).toMatchObject({
      tipo: 'ingreso',
      importe: '1258.00',
      cuenta_id: ID.ing,
      cuenta_destino_id: null,
      categoria_id: ID.nomina,
      metodo: 'transferencia',
    });
  });

  it('traspaso: rechaza la misma cuenta y envía origen y destino', async () => {
    responderCon([], respuestaInsert);
    renderRuta('/movimientos/nuevo');
    await userEvent.click(await screen.findByRole('radio', { name: 'Traspaso' }));
    expect(screen.queryByLabelText('Categoría')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Método de pago/)).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Importe'), '100');
    await userEvent.type(screen.getByLabelText('Concepto'), 'Ahorro');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Elige una cuenta.')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Hacia (otra cuenta tuya, distinta)'), ID.efectivo);
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(insertado()).toBeDefined());
    expect(insertado()).toMatchObject({
      tipo: 'traspaso',
      importe: '100.00',
      cuenta_id: ID.caixa,
      cuenta_destino_id: ID.efectivo,
      categoria_id: null,
      metodo: null,
    });
  });

  it('ajuste por saldo real: la diferencia la calcula SQL, se enseña antes de guardar y exige la nota', async () => {
    responderCon([], (l) => {
      if (l.tabla === 'rpc:calcular_ajuste') {
        return { data: [{ saldo_app: '100.00', saldo_real: '103.12', diferencia: '3.12', sentido: 'suma' }], error: null };
      }
      if (l.tabla === 'rpc:crear_ajuste') return { data: [{ id: 'nuevo', diferencia: '3.12' }], error: null };
      return undefined;
    });
    renderRuta(`/movimientos/nuevo?tipo=ajuste&cuenta=${ID.ing}`);

    expect(await screen.findByRole('radio', { name: 'Ajuste' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByLabelText('Cuenta a corregir')).toHaveValue(ID.ing);
    expect(screen.getByRole('note')).toHaveTextContent('No cuenta en el balance');

    const saldo = screen.getByLabelText('¿Cuánto tienes ahora en Banco Dos?');
    expect(saldo).toHaveFocus();
    await userEvent.type(saldo, '103,12');
    expect(await screen.findByText(conTexto('Se creará un ajuste de +3,12 €'))).toBeInTheDocument();
    const calculo = db().llamadas.find((l) => l.tabla === 'rpc:calcular_ajuste');
    expect(paso(calculo, 'rpc')?.[1]).toEqual({ p_cuenta: ID.ing, p_saldo_real: '103.12' });

    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Un ajuste necesita una nota que explique el descuadre.')).toBeInTheDocument();
    expect(db().llamadas.some((l) => l.tabla === 'rpc:crear_ajuste')).toBe(false);

    await userEvent.type(screen.getByLabelText(/Nota \(obligatoria\)/), 'Diferencia con el extracto');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(db().llamadas.some((l) => l.tabla === 'rpc:crear_ajuste')).toBe(true));
    const creado = db().llamadas.find((l) => l.tabla === 'rpc:crear_ajuste');
    expect(paso(creado, 'rpc')?.[1]).toEqual({
      p_cuenta: ID.ing,
      p_saldo_real: '103.12',
      p_nota: 'Diferencia con el extracto',
      p_concepto: 'Ajuste de saldo',
    });
    // El importe nunca lo manda la web: no hay insert directo en movimientos
    expect(llamadasMovimientos('insert')).toHaveLength(0);
  });

  it('ajuste: si el saldo cuadra no se guarda nada; un descubierto se envía con signo', async () => {
    responderCon([], (l) =>
      l.tabla === 'rpc:calcular_ajuste'
        ? { data: [{ saldo_app: '-20.00', saldo_real: '-20.00', diferencia: '0.00', sentido: null }], error: null }
        : undefined,
    );
    renderRuta(`/movimientos/nuevo?tipo=ajuste&cuenta=${ID.caixa}`);
    await userEvent.type(await screen.findByLabelText('¿Cuánto tienes ahora en Banco Uno?'), '-20');
    expect(await screen.findByText('El saldo cuadra: no hace falta ningún ajuste.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    const calculo = db().llamadas.find((l) => l.tabla === 'rpc:calcular_ajuste');
    expect(paso(calculo, 'rpc')?.[1]).toEqual({ p_cuenta: ID.caixa, p_saldo_real: '-20.00' });
  });

  describe('ajuste de un pasivo (S3-01 / B-03): deuda o saldo a favor', () => {
    const TARJETA = '55555555-5555-4555-8555-555555555555';
    const cuentasConTarjeta = [
      ...CUENTAS,
      { ...CUENTAS[0]!, id: TARJETA, nombre: 'Tarjeta', tipo: 'pasivo' as const, entidad: null, es_principal: false, orden: 5, saldo_inicial: '52.51', valor: '-52.51' },
    ];
    /** Simula calcular_ajuste / crear_ajuste de la base para una tarjeta que vale −52,51. */
    const calculoTarjeta = (args: Record<string, unknown> | undefined) => {
      const importe = String(args?.p_saldo_real);
      const real = args?.p_tipo_saldo === 'a_favor' ? importe : `-${importe}`;
      if (real === '-52.51') return { saldo_app: '-52.51', saldo_real: real, diferencia: '0.00', sentido: null };
      if (real === '52.51') return { saldo_app: '-52.51', saldo_real: real, diferencia: '105.02', sentido: 'suma' };
      if (real === '-60.00') return { saldo_app: '-52.51', saldo_real: real, diferencia: '7.49', sentido: 'resta' };
      return undefined;
    };
    const responderTarjeta = () =>
      responderCon([], (l) => {
        if (l.tabla === 'cuentas') return { data: cuentasConTarjeta, error: null };
        if (l.tabla === 'rpc:calcular_ajuste') {
          const fila = calculoTarjeta(paso(l, 'rpc')?.[1] as Record<string, unknown>);
          return { data: fila ? [fila] : [], error: null };
        }
        if (l.tabla === 'rpc:crear_ajuste') {
          const fila = calculoTarjeta(paso(l, 'rpc')?.[1] as Record<string, unknown>);
          return {
            data: [
              fila?.diferencia === '0.00'
                ? { id: null, diferencia: '0.00', sentido: null, saldo_anterior: '-52.51', saldo_final: '-52.51' }
                : { id: 'nuevo', diferencia: fila?.diferencia, sentido: fila?.sentido, saldo_anterior: '-52.51', saldo_final: fila?.saldo_real },
            ],
            error: null,
          };
        }
        return undefined;
      });
    const espacios = (s: unknown) => String(s).replace(/\s/g, ' ');

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('pregunta cuánto debes; una deuda de 52,51 sobre −52,51 cuadra y no se guarda nada', async () => {
      responderTarjeta();
      renderRuta(`/movimientos/nuevo?tipo=ajuste&cuenta=${TARJETA}`);
      const saldo = await screen.findByLabelText('¿Cuánto debes ahora en Tarjeta?');
      expect(screen.getByRole('radio', { name: 'Debo dinero' })).toHaveAttribute('aria-checked', 'true');
      await userEvent.type(saldo, '52,51');
      expect(await screen.findByText('El saldo cuadra: no hace falta ningún ajuste.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
      const calculo = db().llamadas.find((l) => l.tabla === 'rpc:calcular_ajuste');
      expect(paso(calculo, 'rpc')?.[1]).toEqual({ p_cuenta: TARJETA, p_saldo_real: '52.51', p_tipo_saldo: 'deuda' });
      expect(db().llamadas.some((l) => l.tabla === 'rpc:crear_ajuste')).toBe(false);
    });

    it('una deuda de 60,00 anticipa un ajuste de −7,49 € y la deuda resultante', async () => {
      responderTarjeta();
      renderRuta(`/movimientos/nuevo?tipo=ajuste&cuenta=${TARJETA}`);
      await userEvent.type(await screen.findByLabelText('¿Cuánto debes ahora en Tarjeta?'), '60');
      expect(await screen.findByText(conTexto('Se creará un ajuste de -7,49 €'))).toBeInTheDocument();
      expect(screen.getByText(conTexto('Ahora: debes 52,51 € · Después: debes 60,00 €'))).toBeInTheDocument();
      expect(screen.getByText(conTexto('Efecto en tu patrimonio: -7,49 €'))).toBeInTheDocument();
      expect(screen.queryByText(/pasará de deber dinero/)).not.toBeInTheDocument();
    });

    it('saldo a favor: enseña antes, después y +105,02 €, y el mensaje final dice lo que ha pasado', async () => {
      const exito = vi.spyOn(toast, 'success');
      responderTarjeta();
      renderRuta(`/movimientos/nuevo?tipo=ajuste&cuenta=${TARJETA}`);
      await screen.findByLabelText('¿Cuánto debes ahora en Tarjeta?');
      await userEvent.click(screen.getByRole('radio', { name: 'Tengo saldo a favor' }));
      await userEvent.type(screen.getByLabelText('¿Cuánto tienes a favor en Tarjeta?'), '52,51');
      expect(await screen.findByText(conTexto('Ahora: debes 52,51 € · Después: 52,51 € a favor'))).toBeInTheDocument();
      expect(screen.getByText(conTexto('Efecto en tu patrimonio: +105,02 €'))).toBeInTheDocument();
      expect(screen.getByText(/pasará de deber dinero a tener saldo a favor/)).toBeInTheDocument();

      await userEvent.type(screen.getByLabelText(/Nota \(obligatoria\)/), 'Abono del comercio');
      await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
      await waitFor(() => expect(exito).toHaveBeenCalled());
      const creado = db().llamadas.find((l) => l.tabla === 'rpc:crear_ajuste');
      expect(paso(creado, 'rpc')?.[1]).toEqual({
        p_cuenta: TARJETA,
        p_saldo_real: '52.51',
        p_nota: 'Abono del comercio',
        p_concepto: 'Ajuste de saldo',
        p_tipo_saldo: 'a_favor',
      });
      const mensaje = espacios(exito.mock.calls[0]?.[0]);
      expect(mensaje).toBe('Ajuste guardado. Tarjeta: antes debes 52,51 €, ahora 52,51 € a favor. Efecto en tu patrimonio: +105,02 €.');
      expect(mensaje).not.toMatch(/cuadra/);
    });

    it('un «-52,51» copiado del banco se lee como deuda de 52,51 (sin signo)', async () => {
      responderTarjeta();
      renderRuta(`/movimientos/nuevo?tipo=ajuste&cuenta=${TARJETA}`);
      await userEvent.type(await screen.findByLabelText('¿Cuánto debes ahora en Tarjeta?'), '-52,51');
      expect(await screen.findByText('El saldo cuadra: no hace falta ningún ajuste.')).toBeInTheDocument();
      const calculo = db().llamadas.find((l) => l.tabla === 'rpc:calcular_ajuste');
      expect(paso(calculo, 'rpc')?.[1]).toEqual({ p_cuenta: TARJETA, p_saldo_real: '52.51', p_tipo_saldo: 'deuda' });
    });
  });


  it('orden: Importe → Concepto → Categoría → Cuenta → Método → Fecha → Notas; el importe recibe el foco', async () => {
    responderCon([]);
    renderRuta('/movimientos/nuevo');
    const importe = await screen.findByLabelText('Importe');
    await waitFor(() => expect(importe).toHaveFocus());
    expect(importe).toHaveAttribute('inputmode', 'decimal');
    const campos = [
      importe,
      screen.getByLabelText('Concepto'),
      screen.getByRole('radiogroup', { name: 'Categoría' }),
      screen.getByLabelText('Sale de'),
      screen.getByLabelText('Método de pago'),
      screen.getByLabelText('Fecha en que ocurrió'),
      screen.getByLabelText(/^Notas/),
    ];
    for (let i = 1; i < campos.length; i++) {
      const anterior = campos[i - 1] as HTMLElement;
      expect(anterior.compareDocumentPosition(campos[i] as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('valida al salir del campo, no antes de escribir', async () => {
    responderCon([]);
    renderRuta('/movimientos/nuevo');
    const importe = await screen.findByLabelText('Importe');
    expect(screen.queryByText('Introduce un importe mayor que 0.')).not.toBeInTheDocument();
    await userEvent.type(importe, '0');
    expect(screen.queryByText('Introduce un importe mayor que 0.')).not.toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Concepto'));
    expect(await screen.findByText('Introduce un importe mayor que 0.')).toBeInTheDocument();
  });

  it('categorías: en el orden de Configuración (no por uso) y sugerencia por el concepto', async () => {
    responderCon([], (l) => (l.tabla === 'rpc:sugerir_categoria' ? { data: ID.ocio, error: null } : undefined));
    renderRuta('/movimientos/nuevo');
    const grupo = await screen.findByRole('radiogroup', { name: 'Categoría' });
    expect(within(grupo).getAllByRole('radio').map((r) => r.textContent)).toEqual([
      expect.stringContaining('Ocio'),
      expect.stringContaining('Restaurantes'),
    ]);
    expect(db().llamadas.some((l) => l.tabla === 'rpc:categorias_mas_usadas')).toBe(false);
    await userEvent.type(screen.getByLabelText('Concepto'), 'Cine Yelmo');
    await waitFor(() => expect(within(grupo).getByRole('radio', { name: /^Ocio/ })).toHaveAttribute('aria-checked', 'true'));
    expect(within(grupo).getByRole('radio', { name: /^Ocio/ })).toHaveTextContent('Sugerida');
    const sugerencia = db().llamadas.find((l) => l.tabla === 'rpc:sugerir_categoria');
    expect(paso(sugerencia, 'rpc')?.[1]).toEqual({ p_concepto: 'Cine Yelmo', p_tipo: 'gasto' });
  });

  it('chips «Hoy» y «Ayer» junto a la fecha', async () => {
    responderCon([]);
    renderRuta('/movimientos/nuevo');
    const fecha = await screen.findByLabelText('Fecha en que ocurrió');
    expect(screen.getByRole('button', { name: 'Hoy' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Ayer' }));
    expect(fecha).toHaveValue('2026-10-19');
    expect(screen.getByRole('button', { name: 'Ayer' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('traspaso: las cuentas salen sin su saldo, principal primero y efectivo al final', async () => {
    responderCon([], (l) =>
      l.tabla === 'v_saldos' ? { data: [{ id: ID.caixa, valor: '98.32' }], error: null } : undefined,
    );
    renderRuta('/movimientos/nuevo');
    await userEvent.click(await screen.findByRole('radio', { name: 'Traspaso' }));
    const desde = screen.getByLabelText('Desde');
    await waitFor(() =>
      expect(within(desde).getAllByRole('option').map((o) => o.textContent)).toEqual([
        'Elige una cuenta',
        'Banco Uno',
        'Banco Dos',
        'Efectivo',
      ]),
    );
  });

  it('un error de la base se traduce y nunca se enseña el mensaje crudo', async () => {
    responderCon([], (l) =>
      l.tabla === 'movimientos' && operacion(l) === 'insert'
        ? {
            data: null,
            error: { code: '23514', message: 'La cuenta Banco Uno está cerrada: reábrela para cambiar sus datos' },
          }
        : undefined,
    );
    renderRuta('/movimientos/nuevo');
    await userEvent.type(await screen.findByLabelText('Importe'), '10');
    await elegirCategoria('Ocio');
    await userEvent.type(screen.getByLabelText('Concepto'), 'Algo');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Una de las cuentas está cerrada. Reábrela en Configuración para cambiar sus movimientos.',
    );
    expect(screen.queryByText(/reábrela para cambiar sus datos/)).not.toBeInTheDocument();
  });

  it('editar: carga el movimiento y actualiza con el importe como texto', async () => {
    const m = movimiento({ id: ID.mov2, concepto: 'Cena', importe: '38.50', categoria_id: ID.restaurantes, fecha: '2026-10-12' });
    responderCon([m], (l) => {
      if (l.tabla !== 'movimientos') return undefined;
      if (operacion(l) === 'update') return { data: [{ id: ID.mov2 }], error: null };
      if (paso(l, 'eq')?.[1] === 'devolucion_de') return { data: [], error: null };
      return undefined;
    });
    renderRuta(`/movimientos/${ID.mov2}/editar`);

    const importe = await screen.findByLabelText('Importe');
    expect(importe).toHaveValue('38,50');
    await userEvent.clear(importe);
    await userEvent.type(importe, '40');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(llamadasMovimientos('update')).toHaveLength(1));
    const update = llamadasMovimientos('update')[0];
    expect(paso(update, 'update')?.[1]).toMatchObject({ importe: '40.00', fecha: '2026-10-12', tipo: 'gasto' });
    expect(paso(update, 'update')?.[1]).not.toHaveProperty('origen');
    expect(pasos(update, 'eq')).toEqual([['eq', 'id', ID.mov2]]);
  });
});

describe('Devolución: gasto original obligatorio', () => {
  const ID_AMAZON = 'eeeeeeee-0000-4000-8000-000000000001';
  const ID_IKEA = 'eeeeeeee-0000-4000-8000-000000000002';
  const ID_OTROS = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';

  function candidato(c: Partial<GastoDevolvible> & Pick<GastoDevolvible, 'id' | 'concepto'>): GastoDevolvible {
    return {
      fecha: '2026-10-12',
      comercio: null,
      importe: '100.00',
      pendiente: '85.00',
      categoria_id: ID.ocio,
      cuenta_id: ID.ing,
      puntuacion: 0,
      motivo: 'reciente',
      ...c,
    };
  }

  const ENTRADAS = candidato({ id: ID.mov2, concepto: 'Entradas' });
  const AMAZON = candidato({
    id: ID_AMAZON,
    fecha: '2026-10-15',
    concepto: 'Pedido auriculares',
    comercio: 'Amazon',
    importe: '24.50',
    pendiente: '24.50',
    categoria_id: ID.restaurantes,
    cuenta_id: ID.ing,
    puntuacion: 94,
    motivo: 'importe_exacto',
  });
  const IKEA = candidato({ id: ID_IKEA, fecha: '2024-01-05', concepto: 'Estantería', comercio: 'IKEA', importe: '149.00', pendiente: '149.00' });

  type ArgsRpc = { p_concepto: string | null; p_importe: string | null; p_busqueda: string | null };
  const rpcArgs = (l: Llamada) => paso(l, 'rpc')?.[1] as ArgsRpc;
  const llamadasBuscar = () => db().llamadas.filter((l) => l.tabla === 'rpc:buscar_gastos_devolvibles').map(rpcArgs);

  /** Sugerencias (con concepto o importe), resultados del buscador o recientes. */
  function responderDevolucion(
    movs: Movimiento[],
    o: { sugerencias?: GastoDevolvible[] | 'error'; recientes?: GastoDevolvible[]; busqueda?: GastoDevolvible[] } = {},
    categorias?: typeof CATEGORIAS,
    errorRpc?: { code: string; message: string },
  ) {
    responderCon(movs, (l) => {
      if (categorias && l.tabla === 'categorias') return { data: categorias, error: null };
      if (l.tabla === 'rpc:registrar_devoluciones') {
        return errorRpc ? { data: null, error: errorRpc } : { data: [{ id: 'nuevo' }], error: null };
      }
      if (l.tabla === 'movimientos' && operacion(l) === 'insert') return { data: { id: 'nuevo' }, error: null };
      if (l.tabla === 'movimientos' && operacion(l) === 'update') return { data: [{ id: ID.mov1 }], error: null };
      if (l.tabla !== 'rpc:buscar_gastos_devolvibles') return undefined;
      const a = rpcArgs(l);
      if (a.p_concepto !== null || a.p_importe !== null) {
        if (o.sugerencias === 'error') return { data: null, error: { code: '57014', message: 'timeout' } };
        return { data: o.sugerencias ?? [], error: null };
      }
      if (a.p_busqueda !== null) return { data: o.busqueda ?? [], error: null };
      return { data: o.recientes ?? [ENTRADAS], error: null };
    });
  }

  async function abrirDevolucion() {
    renderRuta('/movimientos/nuevo');
    await userEvent.click(await screen.findByRole('radio', { name: 'Devolución' }));
  }

  /** Despliega la lista plegada de gastos recientes y la devuelve. */
  async function verRecientes() {
    const boton = await screen.findByRole('button', { name: 'Ver gastos recientes' });
    expect(boton).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(boton);
    expect(screen.getByRole('button', { name: 'Ocultar gastos recientes' })).toHaveAttribute('aria-expanded', 'true');
    return screen.findByRole('group', { name: 'Gastos recientes' });
  }

  const llamadasRegistrar = () =>
    db().llamadas.filter((l) => l.tabla === 'rpc:registrar_devoluciones').map((l) => paso(l, 'rpc')?.[1]);

  it('orden: Importe → Concepto → Gasto original → Cuenta…; recientes plegados; sin selector de categoría ni «Sin vincular»', async () => {
    responderDevolucion([]);
    await abrirDevolucion();
    // Plegados: no se piden ni se pintan hasta pulsar el botón (Guardar queda cerca).
    expect(screen.queryByRole('group', { name: 'Gastos recientes' })).not.toBeInTheDocument();
    expect(llamadasBuscar().filter((a) => a.p_concepto === null && a.p_importe === null)).toHaveLength(0);
    const campos = [
      screen.getByLabelText('Importe'),
      screen.getByLabelText('Concepto'),
      screen.getByRole('heading', { name: 'Gasto original' }),
      screen.getByRole('button', { name: 'Ver gastos recientes' }),
      screen.getByLabelText('Entra en'),
      screen.getByLabelText(/Método de pago/),
      screen.getByLabelText('Fecha en que ocurrió'),
      screen.getByRole('button', { name: 'Guardar' }),
    ];
    for (let i = 1; i < campos.length; i++) {
      const anterior = campos[i - 1] as HTMLElement;
      expect(anterior.compareDocumentPosition(campos[i] as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    const recientes = await verRecientes();
    expect(within(recientes).getByRole('checkbox', { name: /Entradas/ })).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByRole('radiogroup', { name: 'Categoría' })).not.toBeInTheDocument();
    expect(screen.queryByText('Sin vincular')).not.toBeInTheDocument();
    expect(screen.queryByText(/opcional/i, { selector: 'h2 *, h2' })).not.toBeInTheDocument();
    expect(screen.getByText('Todavía no has elegido el gasto original.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ocultar gastos recientes' }));
    expect(screen.queryByRole('group', { name: 'Gastos recientes' })).not.toBeInTheDocument();
  });

  it('las sugerencias llegan con su motivo y no se eligen solas; al marcar una se vincula y se guarda con la RPC', async () => {
    responderDevolucion([], { sugerencias: [AMAZON], recientes: [ENTRADAS, AMAZON] });
    await abrirDevolucion();
    await userEvent.type(screen.getByLabelText('Importe'), '24,5');
    await userEvent.type(screen.getByLabelText('Concepto'), 'Devolución Amazon');

    await waitFor(() =>
      expect(llamadasBuscar()).toContainEqual({
        p_concepto: 'Devolución Amazon',
        p_importe: '24.50',
        p_fecha: '2026-10-20',
        p_busqueda: null,
        p_excluir: null,
        p_limite: 10,
      }),
    );
    const sugerencias = await screen.findByRole('group', { name: 'Sugerencias' });
    const sugerida = within(sugerencias).getByRole('checkbox', { name: /Pedido auriculares · Amazon/ });
    expect(sugerida).toHaveTextContent('Mismo importe');
    expect(sugerida.textContent?.replace(/\s/g, ' ')).toContain('15/10/2026 · Importe 24,50 € · Quedan 24,50 €');
    expect(sugerida).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('Todavía no has elegido el gasto original.')).toBeInTheDocument();
    // Las sugeridas no se repiten en la lista de recientes.
    const recientes = await verRecientes();
    expect(within(recientes).queryByRole('checkbox', { name: /Pedido auriculares/ })).not.toBeInTheDocument();

    await userEvent.click(sugerida);
    expect(sugerida).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('Categoría: Restaurantes (la del gasto original)')).toBeInTheDocument();
    expect(screen.getByLabelText('Entra en')).toHaveValue(ID.ing);
    expect(screen.getByLabelText('Importe')).toHaveValue('24,50'); // lo escrito (formateado al salir), no lo pendiente
    // La cuenta sigue siendo editable.
    await userEvent.selectOptions(screen.getByLabelText('Entra en'), ID.caixa);
    // Métodos de una devolución con banco: transferencia (por defecto), Bizum o domiciliación.
    const metodo = screen.getByRole('radiogroup', { name: 'Método de pago' });
    expect(within(metodo).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Transferencia', 'Bizum', 'Domiciliación']);

    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(llamadasRegistrar()).toHaveLength(1));
    expect(llamadasRegistrar()[0]).toEqual({
      p_fecha: '2026-10-20',
      p_cuenta: ID.caixa,
      p_concepto: 'Devolución Amazon',
      p_metodo: 'transferencia',
      p_notas: null,
      p_repartos: [{ gasto: ID_AMAZON, importe: '24.50' }],
      p_sobrante: null,
      p_categoria_sobrante: null,
    });
    // Una devolución nueva no se inserta a mano: todo va por la RPC (atómica).
    expect(llamadasMovimientos('insert')).toHaveLength(0);
  });

  it('las sugerencias con palabras en común se proponen aunque la puntuación sea baja', async () => {
    const RAZZ = candidato({ id: ID_IKEA, concepto: 'Razzmatazz', puntuacion: 25, motivo: 'palabras_en_comun' });
    const FLOJA = candidato({ id: ID_AMAZON, concepto: 'Cena', puntuacion: 20, motivo: 'fecha_cercana' });
    responderDevolucion([], { sugerencias: [RAZZ, FLOJA] });
    await abrirDevolucion();
    await userEvent.type(screen.getByLabelText('Concepto'), 'entrada razz');
    const sugerencias = await screen.findByRole('group', { name: 'Sugerencias' });
    expect(within(sugerencias).getByRole('checkbox', { name: /Razzmatazz/ })).toHaveTextContent('Palabras en común');
    expect(within(sugerencias).queryByRole('checkbox', { name: /Cena/ })).not.toBeInTheDocument();
  });

  it('no se guarda sin gasto original; si el importe supera lo pendiente, avisa del sobrante y su categoría antes de guardar', async () => {
    const OTROS = { ...(CATEGORIAS[2] as (typeof CATEGORIAS)[number]), id: ID_OTROS, nombre: 'Otros ingresos', clave: 'otros_ingresos' };
    responderDevolucion([], {}, [...CATEGORIAS, OTROS]);
    await abrirDevolucion();
    await userEvent.type(screen.getByLabelText('Importe'), '90');
    await userEvent.type(screen.getByLabelText('Concepto'), 'Bizum entradas');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Elige el gasto original que te devuelven.')).toBeInTheDocument();

    const recientes = await verRecientes();
    await userEvent.click(within(recientes).getByRole('checkbox', { name: /Entradas/ }));
    expect(screen.queryByText('Elige el gasto original que te devuelven.')).not.toBeInTheDocument();
    // 90,00 € sobre 85,00 € pendientes: 85,00 € de devolución y 5,00 € de ingreso en Otros ingresos.
    expect(
      screen.getByText(
        conTexto('De los 90,00 €, 85,00 € son devolución de «Entradas» y 5,00 € se guardarán como ingreso en Otros ingresos.'),
      ),
    ).toBeInTheDocument();
    const categoria = screen.getByLabelText('Categoría del ingreso sobrante');
    expect(categoria).toHaveValue(ID_OTROS);
    await userEvent.selectOptions(categoria, ID.nomina);
    expect(screen.getByText(/se guardarán como ingreso en Nómina\.$/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(llamadasRegistrar()).toHaveLength(1));
    expect(llamadasRegistrar()[0]).toMatchObject({
      p_repartos: [{ gasto: ID.mov2, importe: '85.00' }],
      p_sobrante: '5.00',
      p_categoria_sobrante: ID.nomina,
    });
  });

  it('al marcar un gasto con el importe vacío se propone lo pendiente', async () => {
    responderDevolucion([]);
    await abrirDevolucion();
    const recientes = await verRecientes();
    await userEvent.click(within(recientes).getByRole('checkbox', { name: /Entradas/ }));
    expect(screen.getByLabelText('Importe')).toHaveValue('85,00');
    expect(screen.getByText(conTexto('Quedan 85,00 € por devolver de ese gasto.'))).toBeInTheDocument();
  });

  it('varios gastos: el total se reparte en el orden elegido, se puede ajustar y la suma tiene que cuadrar', async () => {
    const clase = (n: number) =>
      candidato({ id: `eeeeeeee-0000-4000-8000-00000000001${n}`, concepto: 'Clase pádel', fecha: `2026-10-0${n}`, importe: '20.00', pendiente: '20.00' });
    const [c1, c2, c3] = [clase(1), clase(2), clase(3)];
    responderDevolucion([], { recientes: [c1, c2, c3] });
    await abrirDevolucion();
    await userEvent.type(screen.getByLabelText('Importe'), '56');
    await userEvent.type(screen.getByLabelText('Concepto'), 'Bizum pádel');
    const recientes = await verRecientes();
    for (const fecha of ['01/10/2026', '03/10/2026', '02/10/2026']) {
      const casilla = within(recientes).getAllByRole('checkbox').find((b) => b.textContent?.includes(fecha));
      await userEvent.click(casilla as HTMLElement);
    }
    expect(screen.getByText('Repartida entre 3 gastos')).toBeInTheDocument();
    // En el orden elegido: 01/10, 03/10 y 02/10.
    expect(screen.getByLabelText('Clase pádel (01/10/2026)')).toHaveValue('20,00');
    expect(screen.getByLabelText('Clase pádel (03/10/2026)')).toHaveValue('20,00');
    expect(screen.getByLabelText('Clase pádel (02/10/2026)')).toHaveValue('16,00');

    // Ajuste a mano: los demás se llenan con lo que queda y, si no cuadra, se explica.
    await userEvent.clear(screen.getByLabelText('Clase pádel (03/10/2026)'));
    await userEvent.type(screen.getByLabelText('Clase pádel (03/10/2026)'), '10');
    expect(screen.getByLabelText('Clase pádel (02/10/2026)')).toHaveValue('20,00');
    expect(
      screen.getByText(conTexto('Los importes repartidos suman 50,00 € y el total es 56,00 €: tienen que cuadrar.')),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(
      await screen.findByText('Revisa el reparto entre los gastos: los importes tienen que cuadrar con el total.'),
    ).toBeInTheDocument();
    expect(llamadasRegistrar()).toHaveLength(0);

    await userEvent.clear(screen.getByLabelText('Clase pádel (03/10/2026)'));
    await userEvent.type(screen.getByLabelText('Clase pádel (03/10/2026)'), '16');
    expect(screen.queryByText(/tienen que cuadrar/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(llamadasRegistrar()).toHaveLength(1));
    expect(llamadasRegistrar()[0]).toMatchObject({
      p_concepto: 'Bizum pádel',
      p_repartos: [
        { gasto: c1?.id, importe: '20.00' },
        { gasto: c3?.id, importe: '16.00' },
        { gasto: c2?.id, importe: '20.00' },
      ],
      p_sobrante: null,
    });
  });

  it('el buscador encuentra gastos antiguos; Enter no envía el formulario', async () => {
    responderDevolucion([], { recientes: [ENTRADAS, AMAZON], busqueda: [IKEA] });
    await abrirDevolucion();
    await userEvent.type(screen.getByLabelText('Buscar el gasto'), 'ikea{Enter}');
    const resultados = await screen.findByRole('group', { name: 'Resultados de la búsqueda' });
    // Al buscar, los resultados se ven aunque los recientes estén plegados.
    expect(within(resultados).getByRole('checkbox', { name: /Estantería · IKEA/ }).textContent?.replace(/\s/g, ' ')).toContain(
      '05/01/2024 · Importe 149,00 € · Quedan 149,00 €',
    );
    expect(llamadasBuscar()).toContainEqual(expect.objectContaining({ p_busqueda: 'ikea', p_concepto: null }));
    expect(llamadasMovimientos('insert')).toHaveLength(0);
    expect(llamadasRegistrar()).toHaveLength(0);
  });

  it('si las sugerencias fallan, el formulario sigue funcionando con la lista', async () => {
    responderDevolucion([], { sugerencias: 'error' });
    await abrirDevolucion();
    await userEvent.type(screen.getByLabelText('Importe'), '10');
    await userEvent.type(screen.getByLabelText('Concepto'), 'Bizum');
    expect(await screen.findByText('No se han podido cargar las sugerencias. Puedes buscar el gasto en la lista.')).toBeInTheDocument();
    await userEvent.click(within(await verRecientes()).getByRole('checkbox', { name: /Entradas/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect(llamadasRegistrar()[0]).toMatchObject({ p_repartos: [{ gasto: ID.mov2, importe: '10.00' }], p_sobrante: null }),
    );
  });

  it('un error de la RPC se traduce y no se guarda nada', async () => {
    responderDevolucion([], {}, undefined, { code: '23514', message: 'El reparto no cuadra: solo puede sobrar dinero si cada gasto se devuelve entero' });
    await abrirDevolucion();
    await userEvent.type(screen.getByLabelText('Concepto'), 'Bizum');
    await userEvent.click(within(await verRecientes()).getByRole('checkbox', { name: /Entradas/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(
      await screen.findByText('El reparto no cuadra: solo puede sobrar dinero si cada gasto se devuelve entero.'),
    ).toBeInTheDocument();
  });

  it('el detalle de una parte enseña la devolución entera y enlaza las otras partes', async () => {
    const GRUPO = 'ffffffff-0000-4000-8000-000000000001';
    const parte = movimiento({ id: ID.mov1, tipo: 'devolucion', importe: '20.00', concepto: 'Bizum pádel', devolucion_de: ID.mov2, grupo_devolucion: GRUPO });
    const partes = [
      { id: ID.mov1, tipo: 'devolucion', importe: '20.00', devolucion_de: ID.mov2 },
      { id: ID.mov3, tipo: 'devolucion', importe: '20.00', devolucion_de: ID.mov4 },
      { id: ID.mov5, tipo: 'ingreso', importe: '16.00', devolucion_de: null },
    ];
    responderCon([parte], (l) =>
      l.tabla === 'movimientos' && paso(l, 'eq')?.[1] === 'grupo_devolucion' ? { data: partes, error: null } : undefined,
    );
    renderRuta(`/movimientos/${ID.mov1}`);
    expect(
      await screen.findByText(conTexto('Parte de una devolución de 56,00 € repartida entre 2 gastos.')),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: conTexto('Devolución de 20,00 €') })).toHaveAttribute('href', `/movimientos/${ID.mov3}`);
    expect(screen.getByRole('link', { name: conTexto('Ingreso del sobrante de 16,00 €') })).toHaveAttribute(
      'href',
      `/movimientos/${ID.mov5}`,
    );
  });

  it('editar una devolución antigua sin vincular avisa de que hay que vincularla antes de guardar', async () => {
    const antigua = movimiento({ id: ID.mov1, tipo: 'devolucion', importe: '24.00', concepto: 'Bizum', devolucion_de: null });
    responderDevolucion([antigua]);
    renderRuta(`/movimientos/${ID.mov1}/editar`);
    expect(
      await screen.findByText(
        'Esta devolución es antigua y no está vinculada a ningún gasto. Para guardar cambios, elige antes el gasto original que devuelve.',
      ),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Elige el gasto original que te devuelven.')).toBeInTheDocument();
    expect(llamadasMovimientos('update')).toHaveLength(0);
  });

  it('editar una devolución vinculada: lo pendiente incluye su propio importe', async () => {
    const entradas = movimiento({ id: ID.mov2, tipo: 'gasto', importe: '100.00', concepto: 'Entradas', fecha: '2026-10-12' });
    const propia = movimiento({ id: ID.mov1, tipo: 'devolucion', importe: '24.00', concepto: 'Bizum', devolucion_de: ID.mov2, fecha: '2026-10-14' });
    const otra = movimiento({ id: ID.mov3, tipo: 'devolucion', importe: '15.00', concepto: 'Bizum', devolucion_de: ID.mov2, fecha: '2026-10-14' });
    responderDevolucion([entradas, propia, otra], { recientes: [] });
    renderRuta(`/movimientos/${ID.mov1}/editar`);

    // 100,00 − (24,00 + 15,00) + 24,00 = 85,00
    expect(await screen.findByText(conTexto('Quedan 85,00 € por devolver de ese gasto.'))).toBeInTheDocument();
    expect(screen.getByText('Vinculada a')).toBeInTheDocument();
    expect(screen.getByText('Entradas')).toBeInTheDocument();
    const excluye = llamadasBuscar()[0] as unknown as { p_excluir: string };
    expect(excluye.p_excluir).toBe(ID.mov1);

    await userEvent.clear(screen.getByLabelText('Importe'));
    await userEvent.type(screen.getByLabelText('Importe'), '85,01');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(
      await screen.findByText(conTexto('De ese gasto solo quedan 85,00 € por devolver: el importe no puede ser mayor.')),
    ).toBeInTheDocument();
    // Antes de la compra, tampoco.
    fireEvent.change(screen.getByLabelText('Fecha en que ocurrió'), { target: { value: '2026-10-11' } });
    await userEvent.clear(screen.getByLabelText('Importe'));
    await userEvent.type(screen.getByLabelText('Importe'), '85');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('La devolución no puede ser anterior a la compra (12/10/2026).')).toBeInTheDocument();
    expect(llamadasMovimientos('update')).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Fecha en que ocurrió'), { target: { value: '2026-10-12' } });
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(llamadasMovimientos('update')).toHaveLength(1));
    expect(paso(llamadasMovimientos('update')[0], 'update')?.[1]).toMatchObject({
      importe: '85.00',
      devolucion_de: ID.mov2,
      categoria_id: null,
    });
  });

  it('un gasto con devoluciones no se puede borrar: el aviso dice cuántas tiene y cuánto suman', async () => {
    const entradas = movimiento({ id: ID.mov2, tipo: 'gasto', importe: '100.00', concepto: 'Entradas' });
    const a = movimiento({ id: ID.mov1, tipo: 'devolucion', importe: '24.00', devolucion_de: ID.mov2 });
    const b = movimiento({ id: ID.mov3, tipo: 'devolucion', importe: '15.00', devolucion_de: ID.mov2 });
    responderDevolucion([entradas, a, b]);
    renderRuta(`/movimientos/${ID.mov2}`);
    await screen.findByRole('heading', { name: 'Entradas' });
    await userEvent.click(screen.getByRole('button', { name: 'Borrar' }));
    const dialogo = await screen.findByRole('dialog', { name: '¿Borrar este movimiento?' });
    expect(
      await within(dialogo).findByText(
        conTexto(
          'Este gasto tiene 2 devoluciones vinculadas que suman 39,00 €. No se puede borrar: borra antes las devoluciones o corrige a qué gasto pertenecen.',
        ),
      ),
    ).toBeInTheDocument();
    expect(within(dialogo).queryByRole('button', { name: 'Borrar' })).not.toBeInTheDocument();
    expect(llamadasMovimientos('delete')).toHaveLength(0);
  });
});

describe('Devoluciones pendientes de revisión (sección 3)', () => {
  const PENDIENTES = [
    {
      id: ID.mov1,
      fecha: '2026-09-25',
      concepto: 'Devolución Amazon',
      importe: '9.91',
      categoria_id: ID.ocio,
      cuenta_id: CUENTAS[0]?.id,
      motivo: 'sin_vincular',
      gasto_id: null,
      gasto_fecha: null,
      gasto_concepto: null,
    },
    {
      id: ID.mov2,
      fecha: '2026-10-09',
      concepto: 'Bizum cena',
      importe: '10.00',
      categoria_id: ID.ocio,
      cuenta_id: CUENTAS[0]?.id,
      motivo: 'fecha_anterior',
      gasto_id: ID.mov3,
      gasto_fecha: '2026-10-10',
      gasto_concepto: 'Cena',
    },
  ];
  const conPendientes = (filas: unknown[]) =>
    responderCon(LISTA, (l) => (l.tabla === 'rpc:devoluciones_pendientes_revision' ? { data: filas, error: null } : undefined));

  it('la lista avisa de cuántas hay y lleva a revisarlas', async () => {
    conPendientes(PENDIENTES);
    renderRuta('/movimientos');
    expect(await screen.findByText('Tienes 2 devoluciones por revisar: elige el gasto original de cada una.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Revisar' }));
    await waitFor(() => expect(ubicacion()).toBe('/movimientos/revision'));
  });

  it('sin pendientes no hay aviso', async () => {
    conPendientes([]);
    renderRuta('/movimientos');
    expect(await screen.findByText('Cena con amigos')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Revisar' })).not.toBeInTheDocument();
  });

  it('cada devolución dice por qué está pendiente y se corrige en su formulario, sin vincular nada sola', async () => {
    conPendientes(PENDIENTES);
    renderRuta('/movimientos/revision');
    const lista = await screen.findByRole('list', { name: 'Devoluciones por revisar' });
    const filas = within(lista).getAllByRole('listitem');
    expect(filas).toHaveLength(2);
    expect(filas[0]).toHaveTextContent('Sin gasto original');
    expect(filas[1]).toHaveTextContent('vinculada a «Cena»');
    expect(filas[1]).toHaveTextContent('Su fecha es anterior a la compra');
    expect(llamadasMovimientos('update')).toHaveLength(0);
    await userEvent.click(within(filas[0] as HTMLElement).getByRole('link', { name: 'Corregir la devolución «Devolución Amazon»' }));
    await waitFor(() => expect(ubicacion()).toBe(`/movimientos/${ID.mov1}/editar`));
  });

  it('sin pendientes lo dice', async () => {
    conPendientes([]);
    renderRuta('/movimientos/revision');
    expect(await screen.findByText('No hay devoluciones por revisar')).toBeInTheDocument();
  });
});
