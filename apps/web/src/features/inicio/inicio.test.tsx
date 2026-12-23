import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderConApp, sesionFalsa } from '@/test/render';

/*
 * Supabase simulado: registra cada consulta (tabla o RPC, columnas pedidas, argumentos) y
 * responde con los datos del escenario. Así se comprueba que los importes se piden con ::text.
 */
interface Llamada {
  origen: string;
  args?: Record<string, unknown>;
  select?: string;
  insert?: Record<string, unknown>;
  update?: Record<string, unknown>;
  delete?: boolean;
  filtros?: [string, unknown][];
  limite?: number;
}
type Respuesta = { data: unknown; error: unknown };

const sb = vi.hoisted(() => ({
  llamadas: [] as Llamada[],
  responder: (_l: Llamada): Respuesta => ({ data: null, error: null }),
}));

vi.mock('@/shared/lib/supabase', () => {
  const consulta = (llamada: Llamada) => {
    sb.llamadas.push(llamada);
    const q = {
      select: (columnas: string) => {
        llamada.select = columnas;
        return q;
      },
      insert: (fila: Record<string, unknown>) => {
        llamada.insert = fila;
        return q;
      },
      update: (fila: Record<string, unknown>) => {
        llamada.update = fila;
        return q;
      },
      delete: () => {
        llamada.delete = true;
        return q;
      },
      eq: (columna: string, valor: unknown) => {
        (llamada.filtros ??= []).push([columna, valor]);
        return q;
      },
      order: () => q,
      limit: (n: number) => {
        llamada.limite = n;
        return q;
      },
      maybeSingle: () => q,
      then: (ok: (r: Respuesta) => unknown, ko: (e: unknown) => unknown) =>
        Promise.resolve().then(() => sb.responder(llamada)).then(ok, ko),
    };
    return q;
  };
  return {
    supabase: {
      from: (tabla: string) => consulta({ origen: tabla }),
      rpc: (fn: string, args: Record<string, unknown>) => consulta({ origen: `rpc:${fn}`, args }),
    },
  };
});

const { default: PaginaInicio } = await import('./pages/PaginaInicio');
const { FormObjetivo } = await import('./components/FormObjetivo');
const { default: PaginaObjetivos } = await import('./pages/PaginaObjetivos');

const ok = (data: unknown): Respuesta => ({ data, error: null });

const PERFIL = { user_id: 'u1', idioma: 'es', zona_horaria: 'Europe/Madrid', onboarding_completado: true };
const CATEGORIAS = [
  { id: 'ocio', nombre: 'Ocio', tipo: 'gasto', color: '#9b6bff', icono: null, orden: 1, archivada: false },
  { id: 'trans', nombre: 'Transporte', tipo: 'gasto', color: '#3b82ff', icono: null, orden: 2, archivada: false },
  { id: 'nomina', nombre: 'Nómina', tipo: 'ingreso', color: '#5fd3a0', icono: null, orden: 3, archivada: false },
];

interface Escenario {
  analisis?: unknown;
  objetivos?: unknown[];
  movimientos?: unknown[];
  insertError?: unknown;
  /** Error de las escrituras update en objetivos (editar o eliminar). */
  updateError?: unknown;
  /** fecha_inicial de la cuenta más antigua (primer día con datos). */
  inicioDatos?: string;
  /** Filas de `cuentas` y de `v_saldos` (valor de hoy) para el desglose por cuenta. */
  cuentas?: unknown[];
  saldos?: unknown[];
  /** Respuesta de valores_cuentas por p_fecha. */
  valoresCierre?: Record<string, unknown[]>;
  /** Filas de progreso_objetivos (SQL). */
  progreso?: unknown[];
  /** Filas de peso_otros_gastos (SQL). */
  pesoOtros?: unknown[];
  /** Filas de ingresos_por_categoria (SQL). */
  ingresosCategorias?: unknown[];
  /** Filas de `categorias` (por defecto, CATEGORIAS). */
  categorias?: unknown[];
  /**
   * Patrimonio al cierre de algunos días. Si se da, serie_patrimonio devuelve un punto por día
   * real del mes, desde el inicio de los datos hasta p_hoy (como SQL); los días no listados, 1,00.
   */
  patrimonio?: Record<string, string>;
}

/** serie_patrimonio simulada: días reales del mes, sin días anteriores a los datos ni futuros. */
function serieSimulada(desde: string, hasta: string, hoy: string, inicioDatos: string, valores: Record<string, string>) {
  const puntos = [];
  for (let d = new Date(`${desde}T00:00:00Z`); d.toISOString().slice(0, 10) <= hasta; d.setUTCDate(d.getUTCDate() + 1)) {
    const fecha = d.toISOString().slice(0, 10);
    if (fecha >= inicioDatos && fecha <= hoy) {
      puntos.push({ fecha, patrimonio: valores[fecha] ?? '1.00', provisional: fecha === hoy });
    }
  }
  return puntos;
}

function escenario({
  analisis = null,
  objetivos = [],
  movimientos = [],
  insertError = null,
  updateError = null,
  inicioDatos = '2026-01-01',
  cuentas,
  saldos = [],
  valoresCierre = {},
  progreso = [],
  pesoOtros = [],
  ingresosCategorias = [],
  categorias = CATEGORIAS,
  patrimonio,
}: Escenario = {}) {
  sb.responder = (l) => {
    switch (l.origen) {
      case 'cuentas':
        return ok(
          cuentas ?? [{ id: 'c1', nombre: 'BBVA', tipo: 'banco', fecha_inicial: inicioDatos, saldo_inicial: '1000.00' }],
        );
      case 'v_saldos':
        return ok(saldos);
      case 'rpc:progreso_objetivos':
        return ok(progreso);
      case 'rpc:peso_otros_gastos':
        return ok(pesoOtros);
      case 'rpc:ingresos_por_categoria':
        return ok(ingresosCategorias);
      case 'rpc:valores_cuentas':
        return ok(valoresCierre[String(l.args?.p_fecha)] ?? []);
      case 'perfiles':
        return ok(PERFIL);
      case 'categorias':
        return ok(categorias);
      case 'objetivos':
        if (l.update || l.delete) return { data: null, error: updateError };
        return l.insert ? { data: null, error: insertError } : ok(objetivos);
      case 'movimientos':
        return ok(movimientos);
      case 'analisis_mensuales':
        return ok(analisis);
      case 'rpc:resumen_periodo':
        // Meses completos (selector de mes): septiembre (sección 3) y agosto.
        if (l.args?.p_desde === '2026-09-01' && l.args.p_hasta === '2026-09-30') {
          return ok([{ ingresos: '1508.00', gastos_netos: '1168.28', balance: '339.72', ahorro_pct: '22.5278514588859416' }]);
        }
        if (l.args?.p_desde === '2026-08-01' && l.args.p_hasta === '2026-08-31') {
          return ok([{ ingresos: '1400.00', gastos_netos: '1000.00', balance: '400.00', ahorro_pct: '28.5714285714285714' }]);
        }
        return l.args?.p_desde === '2026-10-01'
          ? ok([{ ingresos: '3420.00', gastos_netos: '961.68', balance: '342.00', ahorro_pct: '10.0000000000000000' }])
          : ok([{ ingresos: '0.00', gastos_netos: '900.00', balance: '-900.00', ahorro_pct: null }]);
      case 'rpc:serie_patrimonio': {
        if (patrimonio) {
          const a = l.args ?? {};
          return ok(serieSimulada(String(a.p_desde), String(a.p_hasta), String(a.p_hoy), inicioDatos, patrimonio));
        }
        const mes = String(l.args?.p_desde).slice(0, 7);
        const dias = mes === '2026-10' ? 19 : 30;
        return ok(
          Array.from({ length: dias }, (_, i) => {
            const fecha = `${mes}-${String(i + 1).padStart(2, '0')}`;
            return { fecha, patrimonio: `${2000 + i}.00`, provisional: fecha === '2026-10-19' };
          }),
        );
      }
      case 'rpc:gasto_por_categoria':
        return ok([
          { categoria_id: 'ocio', nombre: 'Ocio', color: '#9b6bff', gasto: '215.00' },
          { categoria_id: 'trans', nombre: 'Transporte', color: '#3b82ff', gasto: '746.68' },
        ]);
      default:
        return ok([]);
    }
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-19T10:00:00Z'));
  sb.llamadas = [];
  escenario();
});

afterEach(() => {
  vi.useRealTimers();
});

const pintar = () => renderConApp(<PaginaInicio />, { sesion: sesionFalsa('u1') });
/** Listado completo de objetivos (desde «Ver todos los objetivos»), con su gestión. */
const pintarObjetivos = () => renderConApp(<PaginaObjetivos />, { sesion: sesionFalsa('u1') });

describe('PaginaInicio · datos', () => {
  it('pide todos los importes como texto (::text), también en las RPC de tabla', async () => {
    pintar();
    await screen.findByText('Patrimonio a 19/10/2026');
    await waitFor(() => expect(sb.llamadas.some((l) => l.origen === 'movimientos')).toBe(true));

    const de = (origen: string) => sb.llamadas.filter((l) => l.origen === origen);
    for (const l of de('rpc:resumen_periodo')) {
      expect(l.select).toBe('ingresos::text, gastos_netos::text, balance::text, ahorro_pct::text');
    }
    expect(de('rpc:progreso_objetivos')[0]?.select).toBe(
      'objetivo_id, tipo, categoria_id, importe::text, actual::text, exceso::text, restante::text, dias_restantes, ahorro_diario_necesario::text',
    );
    expect(de('rpc:peso_otros_gastos')[0]?.select).toBe('categoria_id, gasto::text, porcentaje::text, supera_umbral');
    for (const l of de('rpc:serie_patrimonio')) expect(l.select).toBe('fecha, patrimonio::text, provisional');
    expect(de('movimientos')[0]?.select).toContain('importe::text');
    // Nunca la función escalar patrimonio() (devolvería un número JSON).
    expect(sb.llamadas.some((l) => l.origen === 'rpc:patrimonio')).toBe(false);
  });

  it('usa los periodos de la sección 7: resumen de 1..hoy y series con p_hoy', async () => {
    pintar();
    await screen.findByText('Patrimonio a 19/10/2026');
    const args = sb.llamadas.filter((l) => l.origen.startsWith('rpc:')).map((l) => [l.origen, l.args]);
    expect(args).toContainEqual(['rpc:resumen_periodo', { p_desde: '2026-10-01', p_hasta: '2026-10-19' }]);
    // El resumen ya no lleva variación: no se pide el del mes anterior.
    expect(args).not.toContainEqual(['rpc:resumen_periodo', { p_desde: '2026-09-01', p_hasta: '2026-09-19' }]);
    expect(args).toContainEqual([
      'rpc:serie_patrimonio',
      { p_desde: '2026-10-01', p_hasta: '2026-10-31', p_hoy: '2026-10-19' },
    ]);
    expect(args).toContainEqual([
      'rpc:serie_patrimonio',
      { p_desde: '2026-09-01', p_hasta: '2026-09-30', p_hoy: '2026-10-19' },
    ]);
    // Sin «Gastos por categoría» en Inicio: no se pide su reparto.
    expect(args.some(([o]) => o === 'rpc:gasto_por_categoria')).toBe(false);
  });

  it('las tarjetas muestran el patrimonio a hoy y el resumen de 1..hoy', async () => {
    pintar();
    const titulo = await screen.findByRole('heading', { name: 'Patrimonio a 19/10/2026' });
    const tarjeta = titulo.closest('section');
    if (!tarjeta) throw new Error('sin tarjeta');
    // Hoy = 2.018,00 €; 19 sept = 2.018,00 € → +0,0 %.
    expect(within(tarjeta).getByText(/2\.018,00/)).toBeInTheDocument();
    expect(await screen.findByTestId('kpi-ingresos-valor')).toHaveTextContent(/^3\.420,00\s€$/);
    expect(screen.getByTestId('kpi-gastos-valor')).toHaveTextContent(/^961,68\s€$/);
    expect(screen.getByRole('heading', { name: 'Gasto neto' })).toBeInTheDocument();
  });

  it('con qué se compara se explica en el (i) del patrimonio; ninguna cifra repite «vs …» ni el tramo 1–19', async () => {
    escenario({ inicioDatos: '2026-09-01' });
    pintar();
    const patrimonio = (await screen.findByRole('heading', { name: 'Patrimonio a 19/10/2026' })).closest('section');
    if (!patrimonio) throw new Error('sin tarjeta');
    // Mes en curso: hoy frente al mismo día del mes anterior (d′), con las dos fechas.
    expect(within(patrimonio).getByRole('tooltip')).toHaveTextContent(
      'Compara tu patrimonio de hoy, 19/10/2026, con el del 19/09/2026: el mismo día del mes anterior',
    );
    expect(screen.queryByTestId('nota-comparacion')).not.toBeInTheDocument();
    expect(screen.queryByText(/mismo punto del mes pasado|Comparado con/)).not.toBeInTheDocument();
    const resumen = await screen.findByRole('region', { name: 'Resumen del mes' });
    expect(resumen.textContent).not.toMatch(/\bvs\b|1–19|al día|%/);
  });
});

describe('PaginaInicio · cabecera', () => {
  it('móvil: sin saludo; el h1 «Inicio» se ve (solo lectores desde lg) y la pestaña sigue en «Hola · Kapital»', async () => {
    renderConApp(<PaginaInicio />, {
      sesion: sesionFalsa('u1', { user_metadata: { given_name: 'Lucía', full_name: 'Lucía Prueba Gómez' } }),
    });
    await screen.findByText('Patrimonio a 19/10/2026');
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveTextContent(/^Inicio$/);
    expect(h1).toHaveClass('lg:sr-only');
    expect(h1).not.toHaveClass('sr-only');
    // El saludo existe solo para escritorio: oculto por debajo de lg.
    expect(screen.getByTestId('saludo-inicio')).toHaveClass('hidden', 'lg:block');
    expect(document.title).toBe('Hola · Kapital');
  });

  it('escritorio: «Hola, {nombre}» en una línea (puntos suspensivos si no cabe), sin «Datos hasta el …»', async () => {
    renderConApp(<PaginaInicio />, {
      sesion: sesionFalsa('u1', { user_metadata: { given_name: 'Lucía', full_name: 'Lucía Prueba Gómez' } }),
    });
    const saludo = await screen.findByTestId('saludo-inicio');
    expect(saludo).toHaveTextContent(/^Hola, Lucía$/);
    expect(saludo.firstElementChild).toHaveClass('truncate', 'sm:text-3xl');
  });

  it('escritorio, mes cerrado y sin nombre: solo «Hola»', async () => {
    pintarEn('/?mes=2026-09');
    const saludo = await screen.findByTestId('saludo-inicio');
    expect(saludo).toHaveTextContent(/^Hola$/);
  });

  it('el resumen del mes no se repite: UNA sola tarjeta, que en escritorio se coloca en la cabecera', async () => {
    pintar();
    await screen.findByTestId('kpi-ingresos-valor');
    expect(screen.getAllByRole('region', { name: 'Resumen del mes' })).toHaveLength(1);
    const colocacion = screen.getByRole('region', { name: 'Resumen del mes' }).parentElement;
    expect(colocacion).toHaveClass('lg:row-start-1', 'lg:col-start-2');
  });

  it('no hay botón «Recargar» (los datos se actualizan solos); en móvil, título a la izquierda y mes a la derecha', async () => {
    pintar();
    await screen.findByText('Patrimonio a 19/10/2026');
    expect(screen.queryByRole('button', { name: /recargar/i })).not.toBeInTheDocument();
    const grupo = screen.getByRole('group', { name: 'Mes' });
    const cabecera = grupo.closest('header');
    expect(cabecera).toHaveClass('justify-between');
    expect(cabecera?.firstElementChild).toBe(screen.getByRole('heading', { level: 1 }));
  });
});

/** Ruta completa (con hash) para comprobar adónde se vuelve. */
function UbicacionCompleta() {
  const { pathname, search, hash } = useLocation();
  return <output data-testid="ubicacion-completa">{pathname + search + hash}</output>;
}

describe('Vuelta desde /objetivos a la sección de Objetivos de Inicio', () => {
  /** Varios objetivos (más de los 3 que caben en Inicio). */
  const masDeTres = () => [1, 2, 3, 4].map((n) => ({ ...PROGRESO_LIMITE, objetivo_id: `o${n}` }));
  const pintarApp = (ruta: string) =>
    renderConApp(
      <>
        <Routes>
          <Route path="/" element={<PaginaInicio />} />
          <Route path="/objetivos" element={<PaginaObjetivos />} />
        </Routes>
        <UbicacionCompleta />
      </>,
      { sesion: sesionFalsa('u1'), ruta },
    );
  let desplazar: ReturnType<typeof vi.fn>;
  let arriba: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    desplazar = vi.fn();
    Element.prototype.scrollIntoView = desplazar as unknown as Element['scrollIntoView'];
    arriba = vi.fn();
    window.scrollTo = arriba as unknown as typeof window.scrollTo;
  });

  it('«Ver todos los objetivos» abre /objetivos arriba del todo, sin hash y sin desplazarse a la sección', async () => {
    escenario({ progreso: masDeTres() });
    pintarApp('/?mes=2026-09');
    await userEvent.click(await screen.findByRole('link', { name: 'Ver todos los objetivos' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Objetivos' })).toBeInTheDocument();
    expect(arriba).toHaveBeenCalledWith(0, 0);
    expect(screen.getByTestId('ubicacion-completa')).toHaveTextContent(/^\/objetivos$/);
    expect(desplazar).not.toHaveBeenCalled();
  });

  it('entrada directa a /objetivos: también arriba del todo', async () => {
    escenario({ progreso: masDeTres() });
    pintarApp('/objetivos');
    await screen.findByRole('heading', { level: 1, name: 'Objetivos' });
    expect(arriba).toHaveBeenCalledWith(0, 0);
  });

  it('«Ver todos» → «Volver»: vuelve atrás, al mismo ?mes= y a #objetivos, y se desplaza a la sección', async () => {
    escenario({ progreso: masDeTres() });
    pintarApp('/?mes=2026-09');
    await userEvent.click(await screen.findByRole('link', { name: 'Ver todos los objetivos' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Objetivos' })).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion-completa')).toHaveTextContent(/^\/objetivos$/);
    await userEvent.click(screen.getByRole('button', { name: 'Volver' }));
    // navigate(-1): la entrada anterior lleva #objetivos (la misma para el botón atrás del navegador);
    // tras colocar la sección, el hash se quita (replace) conservando ?mes=.
    await waitFor(() => expect(desplazar).toHaveBeenCalled());
    expect(desplazar.mock.contexts.at(-1)).toHaveAttribute('id', 'objetivos');
    await waitFor(() => expect(screen.getByTestId('ubicacion-completa')).toHaveTextContent(/^\/\?mes=2026-09$/));
  });

  it('entrada directa a /objetivos: «Volver» lleva a /#objetivos', async () => {
    escenario({ progreso: masDeTres() });
    pintarApp('/objetivos');
    await userEvent.click(await screen.findByRole('button', { name: 'Volver' }));
    await waitFor(() => expect(desplazar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('ubicacion-completa')).toHaveTextContent(/^\/$/));
  });

  it('Inicio con #objetivos solo se desplaza cuando ya ha cargado lo de encima, y una sola vez', async () => {
    escenario({ progreso: [PROGRESO_LIMITE] });
    pintarApp('/?mes=2026-09#objetivos');
    expect(desplazar).not.toHaveBeenCalled();
    await screen.findByTestId('kpi-ingresos-valor');
    await screen.findByTestId('objetivo');
    await waitFor(() => expect(desplazar).toHaveBeenCalledTimes(1));
    expect(desplazar.mock.calls[0]?.[0]).toEqual({ block: 'start' });
    // La sección deja hueco para la cabecera fija.
    expect(document.getElementById('objetivos')?.className).toContain('scroll-mt-[calc(var(--alto-header-movil)+env(safe-area-inset-top)+0.75rem)]');
    expect(document.getElementById('objetivos')).toHaveClass('lg:scroll-mt-3');
  });

  it('tres idas y vueltas seguidas (flecha, flecha, flecha): siempre vuelve a Objetivos y sin hash al final', async () => {
    escenario({ progreso: masDeTres() });
    pintarApp('/?mes=2026-09');
    for (let i = 1; i <= 3; i++) {
      await userEvent.click(await screen.findByRole('link', { name: 'Ver todos los objetivos' }));
      expect(await screen.findByRole('heading', { level: 1, name: 'Objetivos' })).toBeInTheDocument();
      expect(screen.getByTestId('ubicacion-completa')).toHaveTextContent(/^\/objetivos$/);
      await userEvent.click(screen.getByRole('button', { name: 'Volver' }));
      await waitFor(() => expect(desplazar).toHaveBeenCalledTimes(i));
      await waitFor(() => expect(screen.getByTestId('ubicacion-completa')).toHaveTextContent(/^\/\?mes=2026-09$/));
    }
  });

  it('mientras vuelve a #objetivos el navegador no restaura el scroll (scrollRestoration manual); al acabar, como estaba', async () => {
    window.history.scrollRestoration = 'auto';
    escenario({ progreso: masDeTres() });
    pintarApp('/?mes=2026-09#objetivos');
    await waitFor(() => expect(window.history.scrollRestoration).toBe('manual'));
    await waitFor(() => expect(desplazar).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByTestId('ubicacion-completa')).toHaveTextContent(/^\/\?mes=2026-09$/));
    expect(window.history.scrollRestoration).toBe('auto');
  });

  it('«Ver todos» deja la entrada de Inicio en scrollRestoration manual antes de irse (es de cada entrada)', async () => {
    window.history.scrollRestoration = 'auto';
    escenario({ progreso: masDeTres() });
    pintarApp('/?mes=2026-09');
    await userEvent.click(await screen.findByRole('link', { name: 'Ver todos los objetivos' }));
    await screen.findByRole('heading', { level: 1, name: 'Objetivos' });
    expect(window.history.scrollRestoration).toBe('manual');
  });

  it('una restauración tardía del scroll (no del usuario) se corrige', async () => {
    escenario({ progreso: masDeTres() });
    pintarApp('/?mes=2026-09#objetivos');
    await waitFor(() => expect(desplazar).toHaveBeenCalledTimes(1));
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 1234 });
    window.dispatchEvent(new Event('scroll'));
    expect(desplazar).toHaveBeenCalledTimes(2);
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  });

  describe('con el layout cambiando (ResizeObserver)', () => {
    let avisar: () => void = () => undefined;
    const original = globalThis.ResizeObserver;
    beforeEach(() => {
      // Solo cuenta el observador de la página (el que mira <main> o <body>), no el del gráfico.
      globalThis.ResizeObserver = class {
        private cb: ResizeObserverCallback;
        constructor(cb: ResizeObserverCallback) {
          this.cb = cb;
        }
        observe(el: Element) {
          if (el !== document.body && el.tagName !== 'MAIN') return;
          avisar = () => this.cb([], this as unknown as ResizeObserver);
          avisar(); // como el navegador: una primera llamada al observar
        }
        unobserve() {}
        disconnect() {
          avisar = () => undefined;
        }
      } as unknown as typeof ResizeObserver;
    });
    afterEach(() => {
      globalThis.ResizeObserver = original;
    });

    it('si el alto cambia tras colocarla, la vuelve a colocar (reajuste)', async () => {
      escenario({ progreso: [PROGRESO_LIMITE] });
      pintarApp('/?mes=2026-09#objetivos');
      await waitFor(() => expect(desplazar).toHaveBeenCalledTimes(1));
      avisar();
      expect(desplazar).toHaveBeenCalledTimes(2);
      await waitFor(() => expect(screen.getByTestId('ubicacion-completa')).toHaveTextContent(/^\/\?mes=2026-09$/));
    });

    it('si el usuario hace scroll (rueda), deja de reajustar', async () => {
      escenario({ progreso: [PROGRESO_LIMITE] });
      pintarApp('/?mes=2026-09#objetivos');
      await waitFor(() => expect(desplazar).toHaveBeenCalledTimes(1));
      window.dispatchEvent(new Event('wheel'));
      avisar();
      expect(desplazar).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(screen.getByTestId('ubicacion-completa')).toHaveTextContent(/^\/\?mes=2026-09$/));
    });

    it('un toque o una tecla también cancelan el reajuste', async () => {
      escenario({ progreso: [PROGRESO_LIMITE] });
      pintarApp('/?mes=2026-09#objetivos');
      await waitFor(() => expect(desplazar).toHaveBeenCalledTimes(1));
      window.dispatchEvent(new Event('touchstart'));
      avisar();
      expect(desplazar).toHaveBeenCalledTimes(1);
    });
  });

  it('sin #objetivos no se desplaza', async () => {
    escenario({ progreso: [PROGRESO_LIMITE] });
    pintarApp('/');
    await screen.findByTestId('objetivo');
    expect(desplazar).not.toHaveBeenCalled();
  });
});

describe('PaginaInicio · secciones que ya no están en Inicio', () => {
  it('ni «Gastos por categoría» ni el análisis (la página de Análisis sigue en su ruta)', async () => {
    escenario({
      analisis: { mes: '2026-09-01', contenido: { resumen: 'Bien.', destacados: ['Uno.'], recomendaciones: ['A.'] } },
    });
    pintar();
    await screen.findByRole('heading', { name: 'Últimos movimientos' });
    expect(screen.queryByRole('heading', { name: 'Gastos por categoría' })).not.toBeInTheDocument();
    // Del análisis solo queda el enlace «Ver análisis» del plan del mes (sin pedir análisis).
    expect(screen.queryAllByText(/análisis/i).map((e) => e.textContent)).toEqual(['Ver análisis']);
    expect(await screen.findByRole('link', { name: 'Ver análisis' })).toHaveAttribute('href', '/analisis/2026-09');
    expect(sb.llamadas.some((l) => l.origen === 'analisis_mensuales')).toBe(false);
  });
});

/** Muestra la query string actual para comprobar que el mes se refleja en la URL. */
function Ubicacion() {
  const { search } = useLocation();
  return <output data-testid="ubicacion">{search}</output>;
}

const pintarEn = (ruta: string) =>
  renderConApp(
    <>
      <PaginaInicio />
      <Ubicacion />
    </>,
    { sesion: sesionFalsa('u1'), ruta },
  );

const argsRpc = () => sb.llamadas.filter((l) => l.origen.startsWith('rpc:')).map((l) => [l.origen, l.args]);

/*
 * Tarjeta de patrimonio (sección 7, «Tarjeta de patrimonio de Inicio»), con el patrimonio al
 * cierre de la cuenta demo «Alex Demo» (scripts/demo; cifras inventadas), hoy 30/11/2026 y datos
 * desde el 01/06/2026.
 */
const PATRIMONIO_DEMO: Record<string, string> = {
  '2026-06-30': '18290.60',
  '2026-07-31': '18391.39',
  '2026-08-30': '16111.87',
  '2026-08-31': '17581.42',
  '2026-09-30': '19510.96',
  '2026-10-30': '17897.40',
  '2026-10-31': '17924.84',
  '2026-11-30': '18527.18',
};

describe('PaginaInicio · tarjeta de patrimonio con la cuenta demo (sección 7)', () => {
  beforeEach(() => {
    vi.setSystemTime(new Date('2026-11-30T10:00:00Z'));
    escenario({ inicioDatos: '2026-06-01', patrimonio: PATRIMONIO_DEMO });
  });

  const tarjetaPatrimonio = async (titulo: string) => {
    const h = await screen.findByRole('heading', { name: titulo });
    const article = h.closest('section');
    if (!article) throw new Error('sin tarjeta');
    return article;
  };

  it.each([
    ['2026-09', 'Patrimonio a 30/09/2026', /^\+1\.929,54\s€ \(\+11,0\s%\) frente al 31 de agosto$/, '30/09/2026 frente a 31/08/2026'],
    ['2026-10', 'Patrimonio a 31/10/2026', /^-1\.586,12\s€ \(-8,1\s%\) frente al 30 de septiembre$/, '31/10/2026 frente a 30/09/2026'],
    ['2026-07', 'Patrimonio a 31/07/2026', /^\+100,79\s€ \(\+0,6\s%\) frente al 30 de junio$/, '31/07/2026 frente a 30/06/2026'],
  ])('mes cerrado %s: cierre del mes frente al cierre del mes anterior', async (mes, titulo, diferencia, fechas) => {
    pintarEn(`/?mes=${mes}`);
    const patrimonio = await tarjetaPatrimonio(titulo);
    expect(await within(patrimonio).findByText(diferencia)).toBeInTheDocument();
    const [fecha, base] = fechas.split(' frente a ');
    const ayuda = within(patrimonio).getByRole('tooltip');
    expect(ayuda).toHaveTextContent(`al cierre del ${fecha} con el del cierre del mes anterior, el ${base}`);
    expect(within(patrimonio).queryByText(fechas)).not.toBeInTheDocument();
  });

  it('noviembre en curso (hoy 30/11): 30/11 frente a 30/10, +629,78 €', async () => {
    pintarEn('/');
    const patrimonio = await tarjetaPatrimonio('Patrimonio a 30/11/2026');
    expect(await within(patrimonio).findByText(/^\+629,78\s€ \(\+3,5\s%\) frente al 30 de octubre$/)).toBeInTheDocument();
    expect(within(patrimonio).getByRole('tooltip')).toHaveTextContent('Compara tu patrimonio de hoy, 30/11/2026, con el del 30/10/2026');
    expect(within(patrimonio).queryByText('30/11/2026 frente a 30/10/2026')).not.toBeInTheDocument();
  });

  it('junio (primer mes, sin datos a 31/05): sin comparación y sin citar una fecha sin datos (B-04)', async () => {
    pintarEn('/?mes=2026-06');
    const patrimonio = await tarjetaPatrimonio('Patrimonio a 30/06/2026');
    expect(within(patrimonio).getByText(/18\.290,60/)).toBeInTheDocument();
    expect(within(patrimonio).getByText('Sin datos del mes anterior')).toBeInTheDocument();
    expect(patrimonio.textContent).not.toContain('frente a');
    expect(patrimonio.textContent).not.toContain('/05/2026');
  });
});

describe('PaginaInicio · selector de mes', () => {
  it('sin ?mes muestra el mes en curso; «siguiente» desactivado (no hay futuro)', async () => {
    pintar();
    await screen.findByText('Patrimonio a 19/10/2026');
    expect(screen.getByTestId('mes-seleccionado')).toHaveTextContent(/^Octubre de 2026$/);
    expect(screen.getByRole('button', { name: 'Mes siguiente' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mes anterior' })).toBeEnabled();
  });

  it('solo flechas: el mes es texto anunciado (aria-live), sin desplegable ni lista de meses', async () => {
    pintar();
    await screen.findByText('Patrimonio a 19/10/2026');
    const grupo = screen.getByRole('group', { name: 'Mes' });
    expect(within(grupo).queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    const mes = within(grupo).getByTestId('mes-seleccionado');
    expect(mes.parentElement).toHaveAttribute('aria-live', 'polite');
    expect(mes.tagName).toBe('SPAN');
    // Menos de 400 px, año en curso: solo «Octubre» a la vista; el mes entero queda para lectores.
    expect(mes).toHaveClass('max-[400px]:sr-only');
    const corto = within(grupo).getByText('Octubre');
    expect(corto).toHaveAttribute('aria-hidden', 'true');
    expect(corto).toHaveClass('hidden', 'max-[400px]:inline');
    // Dentro del grupo solo hay dos controles: las flechas.
    expect(within(grupo).getAllByRole('button')).toHaveLength(2);
  });

  it('las flechas recorren los meses hasta el de la primera cuenta, que desactiva «anterior»', async () => {
    escenario({ inicioDatos: '2026-08-10' });
    pintarEn('/');
    await screen.findByText('Patrimonio a 19/10/2026');
    const anterior = screen.getByRole('button', { name: 'Mes anterior' });
    await userEvent.click(anterior);
    expect(await screen.findByText('Patrimonio a 30/09/2026')).toBeInTheDocument();
    expect(screen.getByTestId('mes-seleccionado')).toHaveTextContent('Septiembre de 2026');
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('?mes=2026-09');
    await userEvent.click(anterior);
    expect(await screen.findByText('Patrimonio a 31/08/2026')).toBeInTheDocument();
    expect(screen.getByTestId('mes-seleccionado')).toHaveTextContent('Agosto de 2026');
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('?mes=2026-08');
    expect(screen.getByRole('button', { name: 'Mes anterior' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mes siguiente' })).toBeEnabled();
  });

  it('«Mes anterior» pone ?mes=2026-09 y pide mes completo vs mes anterior completo', async () => {
    pintarEn('/');
    await screen.findByText('Patrimonio a 19/10/2026');
    await userEvent.click(screen.getByRole('button', { name: 'Mes anterior' }));
    expect(await screen.findByText('Patrimonio a 30/09/2026')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('?mes=2026-09');
    const args = argsRpc();
    expect(args).toContainEqual(['rpc:resumen_periodo', { p_desde: '2026-09-01', p_hasta: '2026-09-30' }]);
    expect(args).toContainEqual([
      'rpc:serie_patrimonio',
      { p_desde: '2026-09-01', p_hasta: '2026-09-30', p_hoy: '2026-10-19' },
    ]);
    expect(args).toContainEqual([
      'rpc:serie_patrimonio',
      { p_desde: '2026-08-01', p_hasta: '2026-08-31', p_hoy: '2026-10-19' },
    ]);
    // Volver al mes en curso quita el parámetro.
    await userEvent.click(screen.getByRole('button', { name: 'Mes siguiente' }));
    expect(await screen.findByText('Patrimonio a 19/10/2026')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toBeEmptyDOMElement();
  });

  it('mes cerrado: etiquetas del mes completo, sin «provisional» ni «hoy»', async () => {
    pintarEn('/?mes=2026-09');
    const patrimonio = (await screen.findByRole('heading', { name: 'Patrimonio a 30/09/2026' })).closest('section');
    if (!patrimonio) throw new Error('sin tarjeta');
    // 30 sept = 2.029,00 €; d′ = 30 ago (sección 7) = 2.029,00 €.
    expect(within(patrimonio).getByText(/2\.029,00/)).toBeInTheDocument();
    expect(patrimonio.textContent).not.toMatch(/vs/);
    // El resumen es el mes completo (sección 3): 1.508,00 € y 1.168,28 €, sin variación.
    expect(await screen.findByTestId('kpi-ingresos-valor')).toHaveTextContent(/^1\.508,00\s€$/);
    expect(screen.getByTestId('kpi-gastos-valor')).toHaveTextContent(/^1\.168,28\s€$/);
    expect(screen.getByRole('region', { name: 'Resumen del mes' }).textContent).not.toMatch(/vs|1–31 ago|%/);
    // Con qué se compara lo explica el (i) del patrimonio (aquí la serie simulada de agosto no tiene 31/08: sin base).
    expect(within(patrimonio).getByRole('tooltip')).toHaveTextContent('Tu patrimonio al cierre del 30/09/2026.');
    expect(screen.queryByText(/Comparado con/)).not.toBeInTheDocument();

    expect(screen.getByTestId('mes-seleccionado')).toHaveTextContent(/^Septiembre de 2026$/);
    expect(screen.getByRole('button', { name: 'Mes siguiente' })).toBeEnabled();
    expect(await screen.findByTestId('punto-cierre')).toBeInTheDocument();
    expect(screen.queryByTestId('punto-hoy')).not.toBeInTheDocument();
    expect(screen.getByText('30 sept')).toBeInTheDocument();
    expect(screen.queryByText(/provisional/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\(hoy\)/)).not.toBeInTheDocument();
  });

  it.each([
    ['inválido', '/?mes=2026-13'],
    ['sin formato', '/?mes=septiembre'],
    ['futuro', '/?mes=2026-11'],
    ['antes de la primera cuenta', '/?mes=2025-12'],
  ])('un ?mes %s cae al mes en curso', async (_caso, ruta) => {
    pintarEn(ruta);
    expect(await screen.findByText('Patrimonio a 19/10/2026')).toBeInTheDocument();
    expect(screen.getByTestId('mes-seleccionado')).toHaveTextContent(/^Octubre de 2026$/);
    // Nunca se piden datos del mes pedido.
    expect(sb.llamadas.some((l) => String(l.args?.p_desde ?? '').startsWith(ruta.slice(-7)))).toBe(false);
  });

  it('en el mes de la primera cuenta «anterior» está desactivado', async () => {
    escenario({ inicioDatos: '2026-01-01' });
    pintarEn('/?mes=2026-01');
    await screen.findByTestId('kpi-ingresos-valor');
    expect(screen.getByRole('button', { name: 'Mes anterior' })).toBeDisabled();
    // Diciembre de 2025 es anterior a los datos: ni se pide su resumen.
    expect(argsRpc()).not.toContainEqual(['rpc:resumen_periodo', { p_desde: '2025-12-01', p_hasta: '2025-12-31' }]);
  });

  it('los objetivos siguen siendo del mes en curso aunque se mire un mes cerrado', async () => {
    escenario({ progreso: [PROGRESO_AHORRO] });
    pintarEn('/?mes=2026-09');
    expect(await screen.findByText('Tu plan de octubre')).toBeInTheDocument();
    await screen.findByRole('progressbar', { name: /^Ahorrar 500\s€ al mes$/ });
    // progreso_objetivos se pide con hoy (19/10), no con el mes que se mira.
    const llamadas = sb.llamadas.filter((l) => l.origen === 'rpc:progreso_objetivos');
    expect(llamadas.map((l) => l.args)).toEqual([{ p_hoy: '2026-10-19' }]);
  });
});

describe('PaginaInicio · patrimonio por cuenta', () => {
  const base = {
    entidad: null,
    color: '#3366aa',
    emoji: null,
    es_principal: false,
    fecha_cierre: null,
    saldo_inicial: '0.00',
  };
  const CUENTAS = [
    { ...base, id: 'c3', nombre: 'Efectivo', tipo: 'efectivo', emoji: '💵', orden: 2, fecha_inicial: '2026-01-01' },
    { ...base, id: 'c2', nombre: 'Bróker Prueba', tipo: 'inversion', orden: 1, fecha_inicial: '2026-02-01' },
    { ...base, id: 'c1', nombre: 'Banco Uno', tipo: 'banco', es_principal: true, orden: 3, fecha_inicial: '2026-01-01' },
    { ...base, id: 'c4', nombre: 'Tarjeta Prueba', tipo: 'pasivo', orden: 4, fecha_inicial: '2026-03-01' },
    { ...base, id: 'c5', nombre: 'Banco Futuro', tipo: 'banco', orden: 5, fecha_inicial: '2026-10-25' },
    {
      ...base,
      id: 'c6',
      nombre: 'Banco Cerrado',
      tipo: 'banco',
      orden: 6,
      fecha_inicial: '2026-01-01',
      fecha_cierre: '2026-06-30',
    },
  ];
  // v_saldos: solo cuentas abiertas; la que aún no existe hoy tiene valor NULL.
  const SALDOS = [
    { id: 'c1', valor: '1200.50' },
    { id: 'c2', valor: '3000.00' },
    { id: 'c3', valor: '45.00' },
    { id: 'c4', valor: '-250.40' },
    { id: 'c5', valor: null },
  ];

  it('mes en curso: cada cuenta con su valor de hoy, principal primero, luego por orden y el efectivo al final', async () => {
    escenario({ cuentas: CUENTAS, saldos: SALDOS });
    pintar();
    const lista = await screen.findByRole('list', { name: 'Patrimonio por cuenta' });
    expect(lista.closest('section')).toHaveTextContent('Cuentas y efectivo');
    const filas = within(lista).getAllByRole('listitem');
    const nombres = ['Banco Uno', 'Bróker Prueba', 'Tarjeta Prueba', 'Efectivo'];
    expect(filas).toHaveLength(nombres.length);
    nombres.forEach((nombre, i) => expect(within(filas[i] as HTMLElement).getByText(nombre)).toBeInTheDocument());
    expect(filas[0]).toHaveTextContent(/1\.200,50\s€/);
    // El pasivo se muestra con su signo.
    expect(within(filas[2] as HTMLElement).getByText(/^-250,40\s€$/)).toHaveClass('text-negativo');
    // Ni la que aún no existe ni la cerrada.
    expect(within(lista).queryByText('Banco Futuro')).not.toBeInTheDocument();
    expect(within(lista).queryByText('Banco Cerrado')).not.toBeInTheDocument();
    // El valor viene como texto de v_saldos: nada de valor_cuenta escalar (número JSON).
    expect(sb.llamadas.find((l) => l.origen === 'v_saldos')?.select).toBe('id, valor::text');
    expect(sb.llamadas.some((l) => l.origen === 'rpc:valor_cuenta')).toBe(false);
  });

  it('mes en curso: no pide valores_cuentas', async () => {
    escenario({ cuentas: CUENTAS, saldos: SALDOS });
    pintar();
    await screen.findByRole('list', { name: 'Patrimonio por cuenta' });
    expect(sb.llamadas.some((l) => l.origen === 'rpc:valores_cuentas')).toBe(false);
  });

  it('mes cerrado: valores al cierre del último día (valores_cuentas, como texto), no los de hoy', async () => {
    // valores_cuentas(30/09) ya deja fuera la cerrada en junio y la que se abre en octubre.
    const cierre = [
      { cuenta_id: 'c2', valor: '2900.00' },
      { cuenta_id: 'c1', valor: '980.25' },
      { cuenta_id: 'c3', valor: '30.00' },
      { cuenta_id: 'c4', valor: '-120.00' },
    ];
    escenario({ cuentas: CUENTAS, saldos: SALDOS, valoresCierre: { '2026-09-30': cierre } });
    pintarEn('/?mes=2026-09');
    await screen.findByRole('heading', { name: 'Patrimonio a 30/09/2026' });
    const tarjeta = screen.getByRole('heading', { name: 'Cuentas y efectivo' }).closest('section');
    if (!tarjeta) throw new Error('sin tarjeta');
    const lista = await within(tarjeta).findByRole('list', { name: 'Patrimonio por cuenta' });
    const filas = within(lista).getAllByRole('listitem');
    expect(filas).toHaveLength(4);
    expect(filas[0]).toHaveTextContent('Banco Uno');
    expect(filas[0]).toHaveTextContent(/980,25\s€/);
    expect(within(filas[2] as HTMLElement).getByText(/^-120,00\s€$/)).toHaveClass('text-negativo');
    expect(within(tarjeta).queryByText(/1\.200,50/)).not.toBeInTheDocument();
    expect(within(lista).queryByText('Banco Futuro')).not.toBeInTheDocument();
    expect(within(lista).queryByText('Banco Cerrado')).not.toBeInTheDocument();
    expect(screen.queryByText(/solo está disponible/)).not.toBeInTheDocument();

    const llamadas = sb.llamadas.filter((l) => l.origen === 'rpc:valores_cuentas');
    expect(llamadas.map((l) => l.args)).toEqual([{ p_fecha: '2026-09-30' }]);
    expect(llamadas[0]?.select).toBe('cuenta_id, valor::text');
  });
});

const PROGRESO_AHORRO = {
  objetivo_id: 'o1', tipo: 'ahorro_mensual', categoria_id: null, importe: '500.00', actual: '342.00', exceso: null,
  restante: '158.00', dias_restantes: 13, ahorro_diario_necesario: '12.1538461538461538',
};
const PROGRESO_LIMITE = {
  objetivo_id: 'o2', tipo: 'limite_categoria', categoria_id: 'ocio', importe: '200.00', actual: '215.00',
  exceso: '15.00', restante: null, dias_restantes: 13, ahorro_diario_necesario: null,
};

describe('PaginaInicio · orden de los bloques', () => {
  it('mes → patrimonio → resumen → evolución → cuentas y efectivo → movimientos → objetivos', async () => {
    escenario({ progreso: [PROGRESO_AHORRO] });
    pintar();
    const objetivos = await screen.findByRole('heading', { name: 'Tu plan de octubre' });
    const bloques = [
      screen.getByTestId('mes-seleccionado'),
      await screen.findByRole('heading', { name: 'Patrimonio a 19/10/2026' }),
      await screen.findByRole('heading', { name: 'Ingresos' }),
      screen.getByRole('heading', { name: 'Gasto neto' }),
      screen.getByRole('heading', { name: 'Balance' }),
      await screen.findByRole('heading', { name: 'Evolución de tu capital' }),
      screen.getByRole('heading', { name: 'Cuentas y efectivo' }),
      screen.getByRole('heading', { name: 'Últimos movimientos' }),
      objetivos,
    ];
    const antes = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    for (let i = 1; i < bloques.length; i++) {
      const [a, b] = [bloques[i - 1], bloques[i]];
      if (!a || !b) throw new Error('falta un bloque');
      expect(antes(a, b)).toBe(true);
    }
  });
});

describe('Objetivos · listado completo (Ver todos los objetivos)', () => {
  it('ahorro: lo que falta, días y ahorro diario (SQL); límite pasado: «Límite excedido», nunca «Superado»', async () => {
    escenario({ progreso: [PROGRESO_AHORRO, PROGRESO_LIMITE] });
    pintarObjetivos();
    expect(await screen.findByText('Objetivos de este mes')).toBeInTheDocument();
    const ahorro = await screen.findByRole('progressbar', { name: /^Ahorrar 500,00\s€ al mes$/ });
    expect(ahorro).toHaveAttribute('aria-valuenow', '68');
    const sinEspacios = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ');
    // 158 € en 13 días (19..31): 12,153846… → 12,15 €/día, redondeado solo al mostrar.
    expect(sinEspacios(ahorro.getAttribute('aria-valuetext'))).toBe(
      '342,00 € / 500,00 € · En camino · Te faltan 158,00 € · quedan 13 días · necesitas ahorrar 12,15 €/día',
    );

    const limite = screen.getByRole('progressbar', { name: /^Ocio por debajo de 200,00\s€$/ });
    expect(limite).toHaveAttribute('aria-valuenow', '100');
    expect(limite.firstElementChild).toHaveClass('bg-negativo');
    // Cada objetivo lleva su estado con icono y texto, no solo color.
    const estados = screen.getAllByTestId('estado-objetivo');
    expect(estados.map((e) => e.textContent)).toEqual(['En camino', 'Límite excedido']);
    for (const e of estados) expect(e.querySelector('svg')).not.toBeNull();
    expect(screen.queryByText(/[Ss]uperado/)).not.toBeInTheDocument();
    const detalles = screen.getAllByTestId('detalle-objetivo').map((d) => sinEspacios(d.textContent));
    expect(detalles).toEqual(['Te faltan 158,00 € · quedan 13 días · necesitas ahorrar 12,15 €/día', 'Te has pasado 15,00 €']);
  });

  it('límite: «Dentro del límite» y, desde el 80 %, «Cerca del límite»', async () => {
    escenario({
      progreso: [
        { ...PROGRESO_LIMITE, actual: '100.00', exceso: null },
        { ...PROGRESO_LIMITE, objetivo_id: 'o3', actual: '180.00', exceso: null },
      ],
    });
    pintarObjetivos();
    const estados = await screen.findAllByTestId('estado-objetivo');
    expect(estados.map((e) => e.getAttribute('data-estado'))).toEqual(['dentro', 'cerca']);
  });

  it('ahorro conseguido: «Conseguido» y sin proyección; último día: «hoy»', async () => {
    escenario({ progreso: [{ ...PROGRESO_AHORRO, actual: '600.00', restante: null, ahorro_diario_necesario: null }] });
    const { unmount } = pintarObjetivos();
    expect(await screen.findByText('Conseguido')).toBeInTheDocument();
    expect(screen.getByTestId('estado-objetivo')).toHaveClass('text-positivo');
    expect(screen.queryByTestId('detalle-objetivo')).not.toBeInTheDocument();
    unmount();
    escenario({
      progreso: [{ ...PROGRESO_AHORRO, dias_restantes: 1, ahorro_diario_necesario: '158.0000000000000000' }],
    });
    pintarObjetivos();
    expect((await screen.findByTestId('detalle-objetivo')).textContent?.replace(/\s+/g, ' ')).toBe(
      'Te faltan 158,00 € · queda 1 día · necesitas ahorrar 158,00 € hoy',
    );
  });

  it('ahorro con el balance en negativo: «Balance negativo» y la barra vacía', async () => {
    escenario({ progreso: [{ ...PROGRESO_AHORRO, importe: '200.00', actual: '-200.00', restante: '400.00' }] });
    pintarObjetivos();
    expect(await screen.findByTestId('estado-objetivo')).toHaveTextContent('Balance negativo');
    // Eje −200 … +200: el 0 en el centro, sin relleno.
    expect(screen.getByRole('progressbar').querySelector('[data-estado="negativo"]')).toBeNull();
    expect(screen.getByTestId('cero-ahorro')).toHaveStyle({ left: '50%' });
    expect(screen.getByTestId('marca-objetivo')).toHaveStyle({ left: '100%' });
  });

});

describe('PaginaInicio · objetivos en Inicio (hasta 3)', () => {
  const LIMITE = (id: string, categoria: string, actual: string, exceso: string | null = null) => ({
    ...PROGRESO_LIMITE,
    objetivo_id: id,
    categoria_id: categoria,
    actual,
    exceso,
  });
  const CATS = [
    { id: 'ocio', nombre: 'Ocio', clave: 'ocio', tipo: 'gasto', color: '#9b6bff', icono: null, orden: 1, archivada: false },
    { id: 'ropa', nombre: 'Ropa', clave: 'ropa', tipo: 'gasto', color: '#ff9b6b', icono: null, orden: 2, archivada: false },
    { id: 'mia', nombre: 'Varios míos', clave: null, tipo: 'gasto', color: '#6bffd3', icono: null, orden: 3, archivada: false },
    { id: 'salud', nombre: 'Salud y farmacia', clave: null, tipo: 'gasto', color: '#6bd3ff', icono: null, orden: 4, archivada: false },
  ];

  it('ahorro primero, luego el límite excedido y luego el más próximo, con el nombre largo y los textos de siempre', async () => {
    escenario({
      categorias: CATS,
      progreso: [
        LIMITE('lejos', 'mia', '20.00'),
        LIMITE('cerca', 'ropa', '190.00'),
        LIMITE('pasado', 'ocio', '215.00', '15.00'),
        PROGRESO_AHORRO,
      ],
    });
    pintar();
    await screen.findByText('Tu plan de octubre');
    const filas = await screen.findAllByTestId('objetivo');
    expect(filas).toHaveLength(3);
    const texto = (e: HTMLElement) => (e.textContent ?? '').replace(/\s+/g, ' ');
    // Compactas: importes redondos sin «,00», «actual / objetivo» con el estado y sin frase de detalle.
    expect(texto(filas[0] as HTMLElement)).toContain('Ahorrar 500 € al mes');
    expect(within(filas[0] as HTMLElement).getByTestId('cifras-objetivo').textContent?.replace(/\s+/g, ' ')).toBe('342 € / 500 €');
    expect(within(filas[0] as HTMLElement).getByTestId('estado-objetivo')).toHaveTextContent('En camino');
    expect(texto(filas[0] as HTMLElement)).not.toContain('Te faltan');
    expect(texto(filas[1] as HTMLElement)).toContain('Ocio por debajo de 200 €');
    expect(texto(filas[1] as HTMLElement)).not.toContain('Te has pasado');
    expect(texto(filas[2] as HTMLElement)).toContain('Ropa por debajo de 200 €');
    // Icono de línea por tipo/categoría: hucha, copa (ocio), camiseta (ropa).
    expect(screen.getAllByTestId('icono-objetivo').map((i) => i.getAttribute('data-icono'))).toEqual(['ahorro', 'wine', 'shirt']);
    // En el verde de acento de la app (el del + central y los enlaces de acento).
    for (const icono of screen.getAllByTestId('icono-objetivo')) expect(icono).toHaveClass('text-acento');
    expect(screen.getByRole('link', { name: 'Ver todos los objetivos' })).toHaveAttribute('href', '/objetivos');
  });

  it('una categoría sin clave: el icono sale de la propia categoría (su emoji antiguo) o, si no hay, la etiqueta', async () => {
    escenario({ categorias: CATS.map((c) => (c.id === 'salud' ? { ...c, icono: '🩺' } : c)), progreso: [LIMITE('s', 'salud', '10.00')] });
    const { unmount } = pintar();
    expect(await screen.findByTestId('icono-objetivo')).toHaveAttribute('data-icono', 'heart-pulse');
    unmount();
    escenario({ categorias: CATS, progreso: [LIMITE('m', 'mia', '10.00')] });
    pintar();
    expect(await screen.findByTestId('icono-objetivo')).toHaveAttribute('data-icono', 'tag');
  });

  it('sin lápiz ni papelera: pulsar el objetivo abre su edición y desde ahí se elimina', async () => {
    escenario({ progreso: [PROGRESO_AHORRO] });
    pintar();
    const fila = await screen.findByTestId('objetivo');
    // El icono, centrado en vertical respecto a todo el bloque (nombre, estado, barra y ayuda).
    expect(fila).toHaveClass('flex', 'items-center');
    // También el primero lleva la línea de arriba (la misma que entre objetivos).
    expect(fila).toHaveClass('border-t', 'border-borde');
    expect(fila.className).not.toMatch(/first:border-t-0/);
    expect(within(fila).queryByTestId('acciones-objetivo')).not.toBeInTheDocument();
    expect(within(fila).getAllByRole('button')).toHaveLength(1);
    await userEvent.click(within(fila).getByRole('button', { name: /^Editar el objetivo «Ahorrar 500\s€ al mes»$/ }));
    const edicion = screen.getByRole('dialog', { name: 'Editar objetivo' });
    await userEvent.click(within(edicion).getByRole('button', { name: 'Eliminar objetivo' }));
    expect(screen.getByRole('dialog', { name: 'Eliminar objetivo' })).toBeInTheDocument();
  });

  it('«+ Añadir objetivo» abre el alta en un diálogo propio (no dentro de la tarjeta), titulado «Nuevo objetivo»', async () => {
    escenario({ progreso: [PROGRESO_LIMITE] });
    pintar();
    await screen.findAllByTestId('objetivo');
    await userEvent.click(screen.getByRole('button', { name: 'Añadir objetivo' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Nuevo objetivo' });
    expect(dialogo).toHaveAttribute('aria-modal', 'true');
    expect(within(dialogo).getByLabelText('Ahorro al mes')).toBeInTheDocument();
    // Fuera de la tarjeta de Objetivos y con su icono de etiqueta en el título.
    expect(document.getElementById('objetivos') ?? screen.getByRole('heading', { name: 'Tu plan de octubre' }).closest('section')).not.toContainElement(dialogo);
    expect(within(dialogo).getByRole('heading', { name: 'Nuevo objetivo' }).querySelector('svg')).toHaveClass('text-acento');
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('«+ Añadir objetivo» comparte fila con el título y va a la derecha (sin partirse)', async () => {
    escenario({ progreso: [PROGRESO_LIMITE] });
    pintar();
    const titulo = await screen.findByRole('heading', { name: 'Tu plan de octubre' });
    const boton = screen.getByRole('button', { name: 'Añadir objetivo' });
    const cabecera = titulo.parentElement;
    expect(cabecera).toContainElement(boton);
    expect(cabecera).toHaveClass('flex', 'justify-between');
    expect(cabecera).not.toHaveClass('flex-wrap');
    expect(cabecera?.lastElementChild).toBe(boton);
    expect(boton).toHaveClass('shrink-0');
    // Botón «+» de icono: el texto solo va en el aria-label.
    expect(boton).toHaveTextContent(/^$/);
  });

  it('al abrir el alta, el foco va al primer control del formulario', async () => {
    escenario({ progreso: [PROGRESO_LIMITE] });
    pintar();
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir objetivo' }));
    const form = await screen.findByRole('form', { name: 'Nuevo objetivo' });
    const primero = form.querySelector('button, input:not([type=hidden]), select, textarea');
    expect(primero).not.toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(primero));
  });

  it('Escape cierra el diálogo de alta como Cancelar y el foco vuelve a «+ Añadir objetivo»', async () => {
    escenario({ progreso: [PROGRESO_LIMITE] });
    pintar();
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir objetivo' }));
    await screen.findByRole('form');
    await waitFor(() => expect(screen.getByRole('form')).toContainElement(document.activeElement as HTMLElement));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Añadir objetivo' })).toHaveFocus());
    // Cancelar hace lo mismo.
    await userEvent.click(screen.getByRole('button', { name: 'Añadir objetivo' }));
    await userEvent.click(within(await screen.findByRole('form')).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Añadir objetivo' })).toHaveFocus());
    expect(sb.llamadas.some((l) => l.insert)).toBe(false);
  });

  it('selector de categoría del alta: hoja en móvil, búsqueda sin acentos, ✓ en la elegida, y Escape que solo cierra el selector', async () => {
    escenario({ categorias: CATS, progreso: [PROGRESO_AHORRO] });
    pintar();
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir objetivo' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Nuevo objetivo' });
    await userEvent.click(within(dialogo).getByRole('radio', { name: 'Límite de categoría' }));
    const disparador = await within(dialogo).findByTestId('disparador-categoria');
    expect(disparador).toHaveTextContent('Elige una categoría');
    await userEvent.click(disparador);
    const hoja = await screen.findByRole('dialog', { name: 'Elegir categoría' });
    const buscar = within(hoja).getByRole('combobox');
    // Al abrir, el foco entra en la hoja y no en el buscador: en el móvil no se abre el teclado.
    await waitFor(() => expect(hoja).toHaveFocus());
    expect(buscar).not.toHaveFocus();
    await userEvent.type(buscar, 'FARMACIA');
    expect(within(hoja).getAllByRole('option').map((o) => o.textContent)).toEqual(['Salud y farmacia']);
    await userEvent.keyboard('{Enter}');
    expect(screen.queryByRole('dialog', { name: 'Elegir categoría' })).not.toBeInTheDocument();
    expect(disparador).toHaveTextContent('Salud y farmacia');
    expect(disparador).toHaveFocus();
    // Reabierto: la elegida, marcada.
    await userEvent.click(disparador);
    const otra = await screen.findByRole('dialog', { name: 'Elegir categoría' });
    expect(within(otra).getByRole('option', { name: 'Salud y farmacia' })).toHaveAttribute('aria-selected', 'true');
    // Escape: solo el selector; el diálogo del alta sigue. Un segundo Escape cierra el diálogo.
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Elegir categoría' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Nuevo objetivo' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Nuevo objetivo' })).not.toBeInTheDocument();
    expect(sb.llamadas.some((l) => l.insert)).toBe(false);
  });

  it('el alta con el selector nuevo guarda la categoría elegida (mock, sin base)', async () => {
    escenario({ categorias: CATS, progreso: [PROGRESO_AHORRO] });
    pintar();
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir objetivo' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Nuevo objetivo' });
    await userEvent.click(within(dialogo).getByRole('radio', { name: 'Límite de categoría' }));
    // Sin categoría no se puede guardar.
    await userEvent.type(within(dialogo).getByLabelText('Límite al mes'), '80');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialogo).findByText('Elige una categoría.')).toBeInTheDocument();
    expect(sb.llamadas.some((l) => l.insert)).toBe(false);
    await userEvent.click(within(dialogo).getByTestId('disparador-categoria'));
    const hoja = await screen.findByRole('dialog', { name: 'Elegir categoría' });
    await userEvent.click(within(hoja).getByRole('option', { name: 'Ropa' }));
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nuevo objetivo' })).not.toBeInTheDocument());
    expect(sb.llamadas.find((l) => l.origen === 'objetivos' && l.insert)?.insert).toEqual({
      tipo: 'limite_categoria',
      categoria_id: 'ropa',
      importe: '80.00',
    });
  });

  it('sin objetivos: el vacío de siempre y el botón de alta', async () => {
    escenario({ progreso: [] });
    pintar();
    expect(await screen.findByText('Aún no tienes objetivos. Añade uno para seguirlo aquí.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Añadir objetivo' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ver todos los objetivos' })).not.toBeInTheDocument();
  });

  it('el listado completo muestra todos con el mismo diseño de filas, añadir, editar y eliminar', async () => {
    escenario({ progreso: [LIMITE('a', 'trans', '20.00'), LIMITE('b', 'trans', '30.00'), LIMITE('c', 'ocio', '40.00'), PROGRESO_AHORRO] });
    pintarObjetivos();
    expect(await screen.findByRole('heading', { level: 1, name: 'Objetivos' })).toBeInTheDocument();
    expect(await screen.findAllByTestId('objetivo')).toHaveLength(4);
    expect(screen.getAllByTestId('icono-objetivo')).toHaveLength(4);
    expect(screen.getAllByRole('button', { name: /^Editar el objetivo/ })).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Añadir objetivo' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ver todos los objetivos' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver' })).toBeInTheDocument();
  });
});

describe('PaginaInicio · movimientos', () => {
  it('últimos movimientos: signo por tipo y traspaso neutro', async () => {
    escenario({
      movimientos: [
        {
          id: 'm1', fecha: '2026-10-14', concepto: 'Devolución entradas', tipo: 'devolucion', importe: '24.00', sentido: null,
          categoria: { nombre: 'Ocio', color: '#9b6bff' }, cuenta: { nombre: 'BBVA' }, destino: null,
        },
        {
          id: 'm2', fecha: '2026-10-13', concepto: 'Supermercado', tipo: 'gasto', importe: '56.30', sentido: null,
          categoria: { nombre: 'Otros gastos', color: '#8f9bbd' }, cuenta: { nombre: 'BBVA' }, destino: null,
        },
        {
          id: 'm3', fecha: '2026-10-10', concepto: 'Ahorro', tipo: 'traspaso', importe: '100.00', sentido: null,
          categoria: null, cuenta: { nombre: 'CaixaBank' }, destino: { nombre: 'ING' },
        },
      ],
    });
    pintar();
    const lista = await screen.findByText('Supermercado');
    const fila = (texto: string) => {
      const a = screen.getByText(texto).closest('a');
      if (!a) throw new Error('sin fila');
      return a;
    };
    expect(lista).toBeInTheDocument();
    expect(within(fila('Devolución entradas')).getByText(/24,00/)).toHaveClass('text-positivo');
    expect(within(fila('Devolución entradas')).getByText(/24,00/)).toHaveTextContent('+24,00 €');
    expect(within(fila('Supermercado')).getByText(/56,30/)).toHaveTextContent('-56,30 €');
    expect(within(fila('Supermercado')).getByText(/56,30/)).toHaveClass('text-texto');
    const traspaso = within(fila('Ahorro')).getByText(/100,00/);
    expect(traspaso).toHaveClass('text-apagado');
    expect(traspaso.textContent).not.toMatch(/[+-]/);
    // Traspaso: ⇄ Origen → Destino (cada cuenta se trunca aparte) y su lectura completa.
    expect(within(fila('Ahorro')).getByText('Traspaso de CaixaBank a ING')).toHaveClass('sr-only');
    expect(within(fila('Ahorro')).getByText('CaixaBank')).toHaveClass('truncate');
    expect(within(fila('Ahorro')).getByText('ING')).toHaveClass('truncate');
    expect(within(fila('Ahorro')).queryByText('Traspaso')).not.toBeInTheDocument();
    expect(fila('Supermercado')).toHaveAttribute('href', '/movimientos/m2');
    expect(screen.getByRole('link', { name: 'Ver todos →' })).toHaveAttribute('href', '/movimientos');
  });

  it('últimos movimientos: se piden 20 (limit en la consulta) y en móvil se ven 4', async () => {
    const mov = (n: number) => ({
      id: `m${n}`, fecha: `2026-10-0${n}`, concepto: `Movimiento ${n}`, tipo: 'gasto', importe: '1.00', sentido: null,
      categoria: { nombre: 'Ocio', color: '#9b6bff' }, cuenta: { nombre: 'BBVA' }, destino: null,
    });
    // El simulado devuelve lo que le den: aquí 6 (la base devolvería hasta 20).
    escenario({ movimientos: [1, 2, 3, 4, 5, 6].map(mov) });
    pintar();
    await screen.findByText('Movimiento 1');
    const tarjeta = screen.getByRole('heading', { name: 'Últimos movimientos' }).closest('section');
    if (!tarjeta) throw new Error('sin tarjeta');
    // jsdom no tiene anchura: es móvil (desde md, el número sale de medir alturas en el navegador).
    expect(within(tarjeta).getAllByRole('listitem')).toHaveLength(4);
    expect(within(tarjeta).getByRole('link', { name: 'Ver todos →' })).toHaveAttribute('href', '/movimientos');
    const consulta = sb.llamadas.find((l) => l.origen === 'movimientos');
    expect(consulta?.limite).toBe(20);
  });

  it('usuario nuevo: estados vacíos sin errores', async () => {
    pintar();
    expect(await screen.findByText('Aún no has registrado ningún movimiento.')).toBeInTheDocument();
    expect(screen.getByText('Aún no tienes objetivos. Añade uno para seguirlo aquí.')).toBeInTheDocument();
  });
});

describe('FormObjetivo', () => {
  const pintarForm = (onHecho = vi.fn(), onCancelar = vi.fn()) => {
    renderConApp(<FormObjetivo onHecho={onHecho} onCancelar={onCancelar} />, { sesion: sesionFalsa('u1') });
    return { onHecho, onCancelar };
  };

  it('sin la prop selectorCategoria (Configuración): sigue el <select> de siempre, sin el selector nuevo', async () => {
    pintarForm();
    await userEvent.click(await screen.findByRole('radio', { name: 'Límite de categoría' }));
    const select = await screen.findByLabelText('Categoría');
    expect(select.tagName).toBe('SELECT');
    expect(screen.queryByTestId('disparador-categoria')).not.toBeInTheDocument();
  });

  it('el ahorro lleva un ejemplo en el campo («200,00»)', async () => {
    pintarForm();
    expect(await screen.findByLabelText('Ahorro al mes')).toHaveAttribute('placeholder', '200,00');
  });

  it('plano (en un modal): sin tarjeta propia y con botones de tamaño normal', async () => {
    renderConApp(<FormObjetivo plano onHecho={vi.fn()} onCancelar={vi.fn()} />, { sesion: sesionFalsa('u1') });
    const form = await screen.findByRole('form');
    expect(form.className).not.toContain('rounded-xl');
    expect(screen.getByRole('button', { name: 'Guardar' }).className).toContain('h-11');
  });

  it('crea un ahorro mensual con el importe normalizado', async () => {
    const { onHecho } = pintarForm();
    await userEvent.type(await screen.findByLabelText('Ahorro al mes'), '150');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(onHecho).toHaveBeenCalled());
    const insert = sb.llamadas.find((l) => l.origen === 'objetivos' && l.insert)?.insert;
    expect(insert).toEqual({ tipo: 'ahorro_mensual', categoria_id: null, importe: '150.00' });
  });

  it('en inglés «1,000» + Enter (sin salir del campo) guarda mil euros, no uno', async () => {
    const onHecho = vi.fn();
    renderConApp(<FormObjetivo onHecho={onHecho} onCancelar={vi.fn()} />, { sesion: sesionFalsa('u1'), idioma: 'en' });
    await userEvent.type(await screen.findByLabelText('Savings per month'), '1,000{Enter}');
    await waitFor(() => expect(onHecho).toHaveBeenCalled());
    const insert = sb.llamadas.find((l) => l.origen === 'objetivos' && l.insert)?.insert;
    expect(insert).toEqual({ tipo: 'ahorro_mensual', categoria_id: null, importe: '1000.00' });
  });

  it('23505 → aviso amable de que ya existe', async () => {
    escenario({ insertError: { code: '23505', message: 'duplicate key value violates unique constraint' } });
    const { onHecho } = pintarForm();
    await userEvent.type(await screen.findByLabelText('Ahorro al mes'), '150');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya tienes un objetivo de ahorro activo.');
    expect(onHecho).not.toHaveBeenCalled();
  });

  it('límite de categoría: solo categorías de gasto sin límite activo, y la categoría es obligatoria', async () => {
    escenario({ objetivos: [{ id: 'o2', tipo: 'limite_categoria', categoria_id: 'ocio', importe: '200.00' }] });
    pintarForm();
    await userEvent.click(await screen.findByRole('radio', { name: 'Límite de categoría' }));
    const select = await screen.findByLabelText('Categoría');
    const opciones = within(select).getAllByRole('option').map((o) => o.textContent);
    expect(opciones).toEqual(['Elige una categoría', 'Transporte']);
    await userEvent.type(screen.getByLabelText('Límite al mes'), '80');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Elige una categoría.')).toBeInTheDocument();
    expect(sb.llamadas.some((l) => l.insert)).toBe(false);
  });
});

describe('TarjetaObjetivos · editar y eliminar', () => {
  const OBJETIVOS = [
    { id: 'o1', tipo: 'ahorro_mensual', categoria_id: null, importe: '500.00' },
    { id: 'o2', tipo: 'limite_categoria', categoria_id: 'ocio', importe: '200.00' },
  ];
  const conObjetivos = (o: Partial<Escenario> = {}) =>
    escenario({ progreso: [PROGRESO_AHORRO, PROGRESO_LIMITE], objetivos: OBJETIVOS, ...o });
  const escrituras = () => sb.llamadas.filter((l) => l.origen === 'objetivos' && (l.update || l.delete));
  const pedidasProgreso = () => sb.llamadas.filter((l) => l.origen === 'rpc:progreso_objetivos').length;

  /** Eliminar se pide desde la edición: pulsar el objetivo y luego «Eliminar objetivo». */
  const pedirEliminar = async (nombre: RegExp) => {
    await userEvent.click(await screen.findByRole('button', { name: nombre }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Editar objetivo' })).getByRole('button', { name: 'Eliminar objetivo' }),
    );
  };

  it('cada objetivo es un botón real que abre su edición, con su nombre', async () => {
    conObjetivos();
    pintarObjetivos();
    expect(await screen.findByRole('button', { name: /^Editar el objetivo «Ahorrar 500,00\s€ al mes»$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Editar el objetivo «Ocio por debajo de 200,00\s€»$/ })).toHaveAttribute('type', 'button');
    expect(screen.queryByRole('button', { name: /^Eliminar el objetivo/ })).not.toBeInTheDocument();
  });

  it('editar cambia todos los campos con el formulario del alta y refresca sin recargar', async () => {
    conObjetivos();
    pintarObjetivos();
    await userEvent.click(await screen.findByRole('button', { name: /^Editar el objetivo «Ocio por debajo/ }));
    const hoja = screen.getByRole('dialog', { name: 'Editar objetivo' });
    const form = within(hoja).getByRole('form', { name: 'Editar objetivo' });
    // Precargado con sus valores; su propia categoría sigue disponible.
    expect(within(form).getByRole('radio', { name: 'Límite de categoría' })).toBeChecked();
    // Selector de categoría nuevo (el mismo del alta): muestra la suya y ofrece las mismas que antes.
    const disparador = await within(form).findByTestId('disparador-categoria');
    expect(disparador).toHaveTextContent('Ocio');
    const importe = within(form).getByLabelText('Límite al mes');
    expect(importe).toHaveValue('200,00');

    const antes = pedidasProgreso();
    await userEvent.click(disparador);
    const lista = await screen.findByRole('dialog', { name: 'Elegir categoría' });
    expect(within(lista).getAllByRole('option').map((o) => o.textContent)).toEqual(['Ocio', 'Transporte']);
    expect(within(lista).getByRole('option', { name: 'Ocio' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(within(lista).getByRole('option', { name: 'Transporte' }));
    await userEvent.clear(importe);
    await userEvent.type(importe, '250,5');
    await userEvent.click(within(form).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(escrituras()).toHaveLength(1));
    expect(escrituras()[0]).toMatchObject({
      update: { tipo: 'limite_categoria', categoria_id: 'trans', importe: '250.50' },
      filtros: [['id', 'o2']],
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // La etiqueta 'Objetivos' vuelve a pedir el progreso: la tarjeta se actualiza sola.
    await waitFor(() => expect(pedidasProgreso()).toBeGreaterThan(antes));
  });

  it('editar valida igual que el alta: importe obligatorio y categoría obligatoria', async () => {
    conObjetivos();
    pintarObjetivos();
    await userEvent.click(await screen.findByRole('button', { name: /^Editar el objetivo «Ahorrar/ }));
    const hoja = screen.getByRole('dialog', { name: 'Editar objetivo' });
    expect(within(hoja).getByRole('radio', { name: 'Ahorro mensual' })).toBeChecked();
    // Pasar el ahorro a límite: Ocio ya tiene uno, así que solo queda Transporte, y hay que elegirla.
    await userEvent.click(within(hoja).getByRole('radio', { name: 'Límite de categoría' }));
    await userEvent.click(await within(hoja).findByTestId('disparador-categoria'));
    const lista = await screen.findByRole('dialog', { name: 'Elegir categoría' });
    expect(within(lista).getAllByRole('option').map((o) => o.textContent)).toEqual(['Transporte']);
    await userEvent.click(within(lista).getByRole('button', { name: 'Cerrar' }));
    await userEvent.clear(within(hoja).getByLabelText('Límite al mes'));
    await userEvent.click(within(hoja).getByRole('button', { name: 'Guardar' }));
    expect(await within(hoja).findByText('Elige una categoría.')).toBeInTheDocument();
    expect(escrituras()).toHaveLength(0);
  });

  it('si choca con otro objetivo activo (23505) lo explica y no cierra', async () => {
    conObjetivos({ updateError: { code: '23505', message: 'duplicate key value violates unique constraint' } });
    pintarObjetivos();
    await userEvent.click(await screen.findByRole('button', { name: /^Editar el objetivo «Ocio por debajo/ }));
    const hoja = screen.getByRole('dialog', { name: 'Editar objetivo' });
    await userEvent.click(within(hoja).getByRole('button', { name: 'Guardar' }));
    expect(await within(hoja).findByRole('alert')).toHaveTextContent('Esa categoría ya tiene un límite activo.');
    expect(screen.getByRole('dialog', { name: 'Editar objetivo' })).toBeInTheDocument();
  });

  it('eliminar pide confirmación nombrando el objetivo; cancelar no toca nada', async () => {
    conObjetivos();
    pintarObjetivos();
    await pedirEliminar(/^Editar el objetivo «Ahorrar/);
    const hoja = await screen.findByRole('dialog', { name: 'Eliminar objetivo' });
    expect(hoja).toHaveAttribute('aria-modal', 'true');
    expect(hoja.textContent?.replace(/\s+/g, ' ')).toContain('¿Eliminar el objetivo «Ahorrar 500,00 € al mes»?');
    await userEvent.click(within(hoja).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(escrituras()).toHaveLength(0);
  });

  it('confirmar borra ese objetivo y la tarjeta se refresca', async () => {
    conObjetivos();
    pintarObjetivos();
    await pedirEliminar(/^Editar el objetivo «Ahorrar/);
    const antes = pedidasProgreso();
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'Eliminar objetivo' })).getByRole('button', { name: 'Sí, eliminar' }));
    await waitFor(() => expect(escrituras()).toHaveLength(1));
    expect(escrituras()[0]).toMatchObject({ delete: true, filtros: [['id', 'o1']] });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(pedidasProgreso()).toBeGreaterThan(antes));
  });

  it('/objetivos también crea: «Añadir objetivo» → alta → insert', async () => {
    escenario({ progreso: [], objetivos: [] });
    pintarObjetivos();
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir objetivo' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Nuevo objetivo' });
    await userEvent.type(within(dialogo).getByLabelText('Ahorro al mes'), '150');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect(sb.llamadas.find((l) => l.origen === 'objetivos' && l.insert)?.insert).toEqual({
        tipo: 'ahorro_mensual',
        categoria_id: null,
        importe: '150.00',
      }),
    );
  });

  it('si falla al eliminar lo dice dentro del diálogo, que sigue abierto', async () => {
    conObjetivos({ updateError: { code: '42501', message: 'permission denied' } });
    pintarObjetivos();
    await pedirEliminar(/^Editar el objetivo «Ocio/);
    const hoja = await screen.findByRole('dialog', { name: 'Eliminar objetivo' });
    await userEvent.click(within(hoja).getByRole('button', { name: 'Sí, eliminar' }));
    expect(await within(hoja).findByRole('alert')).toHaveTextContent(
      'No se ha podido eliminar el objetivo. Inténtalo de nuevo.',
    );
    expect(screen.getByRole('dialog', { name: 'Eliminar objetivo' })).toBeInTheDocument();
  });
});

describe('PaginaInicio · balance del mes', () => {
  it('balance de 1..hoy (SQL), en verde y con signo', async () => {
    pintar();
    const balance = await screen.findByTestId('kpi-balance-valor');
    expect(balance).toHaveTextContent(/^\+342,00\s€$/);
    expect(balance).toHaveClass('text-positivo');
  });

  it('mes cerrado: balance del mes completo (sección 3)', async () => {
    pintarEn('/?mes=2026-09');
    expect(await screen.findByTestId('kpi-balance-valor')).toHaveTextContent(/^\+339,72\s€$/);
  });
});

describe('PaginaInicio · aviso de «Otros gastos»', () => {
  const OTROS = {
    id: 'otros', nombre: 'Otros gastos', tipo: 'gasto', color: '#8f9bbd', icono: null, orden: 9, archivada: false,
    clave: 'otros_gastos',
  };

  it('si pasa del 20 % avisa con su % y su importe, y «Recategorizar» abre Movimientos filtrado', async () => {
    escenario({
      pesoOtros: [{ categoria_id: 'otros', gasto: '250.00', porcentaje: '25.9961000000000000', supera_umbral: true }],
      categorias: [...CATEGORIAS, OTROS],
    });
    pintar();
    const aviso = await screen.findByTestId('aviso-otros-gastos');
    await waitFor(() =>
      expect(aviso.textContent?.replace(/\s+/g, ' ')).toContain('«Otros gastos» es el 26,0 % de tu gasto del mes (250,00 €)'),
    );
    expect(within(aviso).getByRole('link', { name: 'Recategorizar' })).toHaveAttribute(
      'href',
      '/movimientos?categoria=otros&desde=2026-10-01&hasta=2026-10-19',
    );
    expect(sb.llamadas.filter((l) => l.origen === 'rpc:peso_otros_gastos').map((l) => l.args)).toContainEqual({
      p_desde: '2026-10-01',
      p_hasta: '2026-10-19',
    });
  });

  it('en inglés usa el nombre traducido por su clave', async () => {
    escenario({
      pesoOtros: [{ categoria_id: 'otros', gasto: '250.00', porcentaje: '25.0', supera_umbral: true }],
      categorias: [...CATEGORIAS, OTROS],
    });
    renderConApp(<PaginaInicio />, { sesion: sesionFalsa('u1'), idioma: 'en' });
    const aviso = await screen.findByTestId('aviso-otros-gastos');
    await waitFor(() => expect(aviso.textContent).toMatch(/“Other expenses” is 25\.0\s?%/));
    expect(within(aviso).getByRole('link', { name: 'Recategorise' })).toBeInTheDocument();
  });

  it('20 % o menos: sin aviso', async () => {
    escenario({ pesoOtros: [{ categoria_id: 'otros', gasto: '20.00', porcentaje: '20.0', supera_umbral: false }] });
    pintar();
    await screen.findByText('Patrimonio a 19/10/2026');
    await waitFor(() => expect(sb.llamadas.some((l) => l.origen === 'rpc:peso_otros_gastos')).toBe(true));
    expect(screen.queryByTestId('aviso-otros-gastos')).not.toBeInTheDocument();
  });
});
