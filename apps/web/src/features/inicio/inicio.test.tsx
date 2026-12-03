import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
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
      limit: () => q,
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
    for (const l of de('rpc:gasto_por_categoria')) expect(l.select).toBe('categoria_id, nombre, color, gasto::text');
    expect(de('movimientos')[0]?.select).toContain('importe::text');
    expect(de('analisis_mensuales')[0]?.select).toBe('mes, contenido');
    // Nunca la función escalar patrimonio() (devolvería un número JSON).
    expect(sb.llamadas.some((l) => l.origen === 'rpc:patrimonio')).toBe(false);
  });

  it('usa los periodos de la sección 7: 1..hoy vs 1..d′ y series con p_hoy', async () => {
    pintar();
    await screen.findByText('Patrimonio a 19/10/2026');
    const args = sb.llamadas.filter((l) => l.origen.startsWith('rpc:')).map((l) => [l.origen, l.args]);
    expect(args).toContainEqual(['rpc:resumen_periodo', { p_desde: '2026-10-01', p_hasta: '2026-10-19' }]);
    expect(args).toContainEqual(['rpc:resumen_periodo', { p_desde: '2026-09-01', p_hasta: '2026-09-19' }]);
    expect(args).toContainEqual([
      'rpc:serie_patrimonio',
      { p_desde: '2026-10-01', p_hasta: '2026-10-31', p_hoy: '2026-10-19' },
    ]);
    expect(args).toContainEqual([
      'rpc:serie_patrimonio',
      { p_desde: '2026-09-01', p_hasta: '2026-09-30', p_hoy: '2026-10-19' },
    ]);
    expect(args).toContainEqual(['rpc:gasto_por_categoria', { p_desde: '2026-10-01', p_hasta: '2026-10-19' }]);
  });

  it('las tarjetas muestran patrimonio a hoy y «Sin datos del mes anterior» si los ingresos previos son 0', async () => {
    pintar();
    const titulo = await screen.findByRole('heading', { name: 'Patrimonio a 19/10/2026' });
    const tarjeta = titulo.closest('section');
    if (!tarjeta) throw new Error('sin tarjeta');
    // Hoy = 2.018,00 €; 19 sept = 2.018,00 € → +0,0 %.
    expect(within(tarjeta).getByText(/2\.018,00/)).toBeInTheDocument();
    const ingresos = (await screen.findByRole('heading', { name: 'Ingresos' })).closest('article');
    if (!ingresos) throw new Error('sin tarjeta');
    expect(within(ingresos).getByText('Sin datos del mes anterior')).toBeInTheDocument();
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
    await within(resumen).findByText('+6,9 %');
    expect(resumen.textContent).not.toMatch(/\bvs\b|1–19|al día/);
  });
});

describe('PaginaInicio · periodo anterior parcial (sección 8)', () => {
  it('datos desde el 25/09: el 27/10 no hay % de ingresos ni de gastos (1–27 sept está incompleto)', async () => {
    vi.setSystemTime(new Date('2026-10-27T10:00:00Z'));
    escenario({ inicioDatos: '2026-09-25' });
    pintar();
    const gastos = (await screen.findByRole('heading', { name: 'Gastos netos' })).closest('article');
    const ingresos = (await screen.findByRole('heading', { name: 'Ingresos' })).closest('article');
    if (!gastos || !ingresos) throw new Error('sin tarjeta');
    expect(within(gastos).getByText('Sin datos del mes anterior')).toBeInTheDocument();
    expect(within(ingresos).getByText('Sin datos del mes anterior')).toBeInTheDocument();
    expect(within(gastos).queryByText(/%/)).not.toBeInTheDocument();
    // Ni siquiera se pide el resumen de 1–27 sept.
    expect(sb.llamadas).not.toContainEqual(
      expect.objectContaining({ origen: 'rpc:resumen_periodo', args: { p_desde: '2026-09-01', p_hasta: '2026-09-27' } }),
    );
  });

  it('datos desde el día 1 del mes anterior: sí hay % de gastos', async () => {
    escenario({ inicioDatos: '2026-09-01' });
    pintar();
    const gastos = (await screen.findByRole('heading', { name: 'Gastos netos' })).closest('article');
    if (!gastos) throw new Error('sin tarjeta');
    // 900,00 → 961,68: +6,9 %.
    expect(await within(gastos).findByText('+6,9 %')).toBeInTheDocument();
  });
});

describe('PaginaInicio · cabecera', () => {
  it('sin saludo ni nombre: el h1 (solo para lectores de pantalla) es «Inicio» y la pestaña sigue en «Hola · Kapital»', async () => {
    renderConApp(<PaginaInicio />, {
      sesion: sesionFalsa('u1', { user_metadata: { given_name: 'Lucía', full_name: 'Lucía Prueba Gómez' } }),
    });
    await screen.findByText('Patrimonio a 19/10/2026');
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveTextContent(/^Inicio$/);
    expect(h1).toHaveClass('sr-only');
    expect(screen.queryByText(/Hola|Lucía/)).not.toBeInTheDocument();
    expect(document.title).toBe('Hola · Kapital');
  });

  it('«Recargar» sigue ahí, con su nombre, fuera del grupo del mes (no lo descentra)', async () => {
    pintar();
    await screen.findByText('Patrimonio a 19/10/2026');
    const recargar = screen.getByRole('button', { name: 'Recargar' });
    const grupo = screen.getByRole('group', { name: 'Mes' });
    expect(grupo).not.toContainElement(recargar);
    expect(recargar.parentElement).toHaveClass('absolute');
    expect(grupo.parentElement).toHaveClass('justify-center');
  });
});

describe('PaginaInicio · análisis bajo el reparto por categoría', () => {
  it('sin análisis listo muestra el aviso del primer análisis', async () => {
    pintar();
    expect(await screen.findByText('Tu primer análisis con IA llegará el día 1 del mes que viene.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ver el análisis completo →' })).not.toBeInTheDocument();
  });

  it('con análisis listo muestra UN consejo (su primera recomendación) como texto y enlaza a /analisis/YYYY-MM', async () => {
    escenario({
      analisis: {
        mes: '2026-09-01',
        contenido: {
          resumen: 'Buen mes.',
          destacados: ['Restaurantes fue tu primera categoría.', 'Ahorraste un 22,5 %.'],
          recomendaciones: ['<b>Pon</b> un límite de 250 € a Restaurantes.', 'Dos.'],
        },
      },
    });
    pintar();
    expect(await screen.findByText('De tu análisis de septiembre')).toBeInTheDocument();
    // Texto plano: el HTML no se interpreta. Las cifras repetidas (destacados) ya no salen.
    expect(screen.getByTestId('consejo-analisis')).toHaveTextContent('<b>Pon</b> un límite de 250 € a Restaurantes.');
    expect(screen.queryByText('Restaurantes fue tu primera categoría.')).not.toBeInTheDocument();
    expect(screen.queryByText('Dos.')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver el análisis completo →' })).toHaveAttribute('href', '/analisis/2026-09');
  });

  it('sin recomendaciones muestra su primer destacado; con insights, el primer insight', async () => {
    escenario({
      analisis: { mes: '2026-09-01', contenido: { resumen: 'Bien.', destacados: ['Destacado.'], recomendaciones: [] } },
    });
    const { unmount } = pintar();
    expect(await screen.findByTestId('consejo-analisis')).toHaveTextContent('Destacado.');
    unmount();
    escenario({
      analisis: {
        mes: '2026-09-01',
        contenido: {
          resumen: 'Bien.',
          destacados: ['Destacado.'],
          recomendaciones: ['Recomendación.'],
          insights: ['El 40 % del ocio fue en fin de semana.'],
        },
      },
    });
    pintar();
    expect(await screen.findByTestId('consejo-analisis')).toHaveTextContent('El 40 % del ocio fue en fin de semana.');
  });

  it('una recomendación estructurada ({ texto, accion }) se muestra por su texto', async () => {
    escenario({
      analisis: {
        mes: '2026-09-01',
        contenido: {
          resumen: 'Bien.',
          destacados: ['Destacado.'],
          recomendaciones: [{ texto: 'Pon un límite a Ocio.', accion: { tipo: 'crear_limite' } }],
        },
      },
    });
    pintar();
    expect(await screen.findByTestId('consejo-analisis')).toHaveTextContent('Pon un límite a Ocio.');
  });

  it('si el contenido no tiene la forma esperada (zod), se trata como sin análisis', async () => {
    escenario({ analisis: { mes: '2026-09-01', contenido: { resumen: 1 } } });
    pintar();
    expect(await screen.findByText('Tu primer análisis con IA llegará el día 1 del mes que viene.')).toBeInTheDocument();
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
    ['2026-09', 'Patrimonio a 30/09/2026', /^\+1\.929,54\s€ \(\+11,0\s%\)$/, '30/09/2026 frente a 31/08/2026'],
    ['2026-10', 'Patrimonio a 31/10/2026', /^-1\.586,12\s€ \(-8,1\s%\)$/, '31/10/2026 frente a 30/09/2026'],
    ['2026-07', 'Patrimonio a 31/07/2026', /^\+100,79\s€ \(\+0,6\s%\)$/, '31/07/2026 frente a 30/06/2026'],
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
    expect(await within(patrimonio).findByText(/^\+629,78\s€ \(\+3,5\s%\)$/)).toBeInTheDocument();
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
    expect(mes).toHaveAttribute('aria-live', 'polite');
    expect(mes.tagName).toBe('SPAN');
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
    expect(args).toContainEqual(['rpc:resumen_periodo', { p_desde: '2026-08-01', p_hasta: '2026-08-31' }]);
    expect(args).toContainEqual([
      'rpc:serie_patrimonio',
      { p_desde: '2026-09-01', p_hasta: '2026-09-30', p_hoy: '2026-10-19' },
    ]);
    expect(args).toContainEqual([
      'rpc:serie_patrimonio',
      { p_desde: '2026-08-01', p_hasta: '2026-08-31', p_hoy: '2026-10-19' },
    ]);
    expect(args).toContainEqual(['rpc:gasto_por_categoria', { p_desde: '2026-09-01', p_hasta: '2026-09-30' }]);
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
    const ingresos = (await screen.findByRole('heading', { name: 'Ingresos' })).closest('article');
    const gastos = screen.getByRole('heading', { name: 'Gastos netos' }).closest('article');
    if (!ingresos || !gastos) throw new Error('sin tarjeta');
    // 1.400,00 → 1.508,00: +7,7 %; 1.000,00 → 1.168,28: +16,8 %, contra agosto completo.
    expect(within(ingresos).getByText('+7,7 %')).toBeInTheDocument();
    expect(within(gastos).getByText('+16,8 %')).toBeInTheDocument();
    expect(ingresos.textContent).not.toMatch(/vs|1–31 ago/);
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

  it('en el mes de la primera cuenta «anterior» está desactivado y no hay comparación', async () => {
    escenario({ inicioDatos: '2026-01-01' });
    pintarEn('/?mes=2026-01');
    const ingresos = (await screen.findByRole('heading', { name: 'Ingresos' })).closest('article');
    if (!ingresos) throw new Error('sin tarjeta');
    expect(within(ingresos).getByText('Sin datos del mes anterior')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mes anterior' })).toBeDisabled();
    // Diciembre de 2025 es anterior a los datos: ni se pide su resumen.
    expect(argsRpc()).not.toContainEqual(['rpc:resumen_periodo', { p_desde: '2025-12-01', p_hasta: '2025-12-31' }]);
  });

  it('mes cerrado con análisis listo: destacados de ESE mes', async () => {
    escenario({
      analisis: {
        mes: '2026-09-01',
        contenido: { resumen: 'Bien.', destacados: ['Uno.', 'Dos.'], recomendaciones: ['A.', 'B.'] },
      },
    });
    pintarEn('/?mes=2026-09');
    expect(await screen.findByText('De tu análisis de septiembre')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver el análisis completo →' })).toHaveAttribute('href', '/analisis/2026-09');
  });

  it('mes cerrado sin análisis: lo dice y enlaza a su página de Análisis', async () => {
    pintarEn('/?mes=2026-08');
    expect(await screen.findByText('Todavía no hay análisis de agosto.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir al análisis →' })).toHaveAttribute('href', '/analisis/2026-08');
    expect(screen.queryByText('Tu primer análisis con IA llegará el día 1 del mes que viene.')).not.toBeInTheDocument();
  });

  it('los objetivos siguen siendo del mes en curso aunque se mire un mes cerrado', async () => {
    escenario({ progreso: [PROGRESO_AHORRO] });
    pintarEn('/?mes=2026-09');
    expect(await screen.findByText('Objetivos · octubre')).toBeInTheDocument();
    await screen.findByRole('progressbar', { name: /^Ahorrar 500,00\s€ al mes$/ });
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
  it('mes → patrimonio → evolución → cuentas y efectivo → resumen → objetivos → categorías → movimientos → análisis', async () => {
    escenario({ progreso: [PROGRESO_AHORRO] });
    pintar();
    const objetivos = await screen.findByRole('heading', { name: 'Objetivos · octubre' });
    const bloques = [
      screen.getByTestId('mes-seleccionado'),
      await screen.findByRole('heading', { name: 'Patrimonio a 19/10/2026' }),
      await screen.findByRole('heading', { name: 'Evolución de tu capital' }),
      screen.getByRole('heading', { name: 'Cuentas y efectivo' }),
      await screen.findByRole('heading', { name: 'Ingresos' }),
      screen.getByRole('heading', { name: 'Gastos netos' }),
      screen.getByRole('heading', { name: 'Balance' }),
      objetivos,
      screen.getByRole('heading', { name: 'Gastos por categoría' }),
      screen.getByRole('heading', { name: 'Últimos movimientos' }),
      await screen.findByText('Tu primer análisis con IA llegará el día 1 del mes que viene.'),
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
    expect(await screen.findByText('Objetivos · octubre')).toBeInTheDocument();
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

  it('ahorro con el balance en negativo: «Balance negativo» y la barra hacia la izquierda del 0', async () => {
    escenario({ progreso: [{ ...PROGRESO_AHORRO, importe: '200.00', actual: '-200.00', restante: '400.00' }] });
    pintarObjetivos();
    expect(await screen.findByTestId('estado-objetivo')).toHaveTextContent('Balance negativo');
    const barra = screen.getByRole('progressbar').querySelector('[data-estado="negativo"]');
    // Eje −200 … +200: el 0 en el centro y la barra de −200 a 0.
    expect(barra).toHaveStyle({ left: '0%', width: '50%' });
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

  it('ahorro primero, luego el límite excedido y luego el más próximo; «Ahorro · actual / meta» y «Te faltan …»', async () => {
    escenario({
      progreso: [
        LIMITE('lejos', 'trans', '20.00'),
        LIMITE('cerca', 'trans', '190.00'),
        LIMITE('pasado', 'ocio', '215.00', '15.00'),
        PROGRESO_AHORRO,
      ],
    });
    pintar();
    const lista = await screen.findByRole('list', { name: 'Objetivos destacados' });
    const filas = within(lista).getAllByTestId('objetivo-inicio');
    expect(filas).toHaveLength(3);
    const texto = (e: HTMLElement) => (e.textContent ?? '').replace(/\s+/g, ' ');
    expect(texto(filas[0] as HTMLElement)).toContain('Ahorro · 342,00 € / 500,00 €');
    expect(texto(filas[0] as HTMLElement)).toContain('Te faltan 158,00 €');
    expect(texto(filas[1] as HTMLElement)).toContain('Ocio · 215,00 € / 200,00 €');
    expect(texto(filas[1] as HTMLElement)).toContain('Te has pasado 15,00 €');
    expect(texto(filas[2] as HTMLElement)).toContain('Transporte · 190,00 € / 200,00 €');
    // Cada uno con su barra (las mismas reglas de progreso) y su estado con icono.
    expect(within(lista).getAllByRole('progressbar')).toHaveLength(3);
    expect(within(lista).getAllByTestId('estado-objetivo').map((e) => e.getAttribute('data-estado'))).toEqual([
      'enCamino',
      'excedido',
      'cerca',
    ]);
    // En Inicio no se edita: eso está en el listado completo.
    expect(screen.queryByRole('button', { name: /^Editar el objetivo/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver todos los objetivos' })).toHaveAttribute('href', '/objetivos');
  });

  it('con 1 objetivo muestra ese y el acceso al listado; sin objetivos, el vacío con «Añadir objetivo»', async () => {
    escenario({ progreso: [PROGRESO_LIMITE] });
    const { unmount } = pintar();
    expect(await screen.findAllByTestId('objetivo-inicio')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Ver todos los objetivos' })).toBeInTheDocument();
    unmount();
    escenario({ progreso: [] });
    pintar();
    expect(await screen.findByText('Aún no tienes objetivos. Añade uno para seguirlo aquí.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+ Añadir objetivo' })).toHaveAttribute('href', '/objetivos');
  });

  it('el listado completo muestra todos con añadir, editar y eliminar', async () => {
    escenario({ progreso: [LIMITE('a', 'trans', '20.00'), LIMITE('b', 'trans', '30.00'), LIMITE('c', 'ocio', '40.00'), PROGRESO_AHORRO] });
    pintarObjetivos();
    expect(await screen.findByRole('heading', { level: 1, name: 'Objetivos' })).toBeInTheDocument();
    expect(await screen.findAllByRole('progressbar')).toHaveLength(4);
    expect(screen.getByRole('button', { name: '+ Añadir objetivo' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Editar el objetivo/ })).toHaveLength(4);
    expect(screen.getAllByRole('button', { name: /^Eliminar el objetivo/ })).toHaveLength(4);
    expect(screen.getByRole('link', { name: 'Volver' })).toHaveAttribute('href', '/');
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
    expect(within(fila('Supermercado')).getByText(/56,30/)).toHaveClass('text-negativo');
    const traspaso = within(fila('Ahorro')).getByText(/100,00/);
    expect(traspaso).toHaveClass('text-apagado');
    expect(traspaso.textContent).not.toMatch(/[+-]/);
    expect(within(fila('Ahorro')).getByText('CaixaBank → ING')).toBeInTheDocument();
    expect(fila('Supermercado')).toHaveAttribute('href', '/movimientos/m2');
    expect(screen.getByRole('link', { name: 'Ver todos →' })).toHaveAttribute('href', '/movimientos');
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

  it('cada objetivo tiene botones reales de editar y eliminar con su nombre', async () => {
    conObjetivos();
    pintarObjetivos();
    expect(await screen.findByRole('button', { name: /^Editar el objetivo «Ahorrar 500,00\s€ al mes»$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Eliminar el objetivo «Ahorrar 500,00\s€ al mes»$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Editar el objetivo «Ocio por debajo de 200,00\s€»$/ })).toHaveClass('area-tactil');
    expect(screen.getByRole('button', { name: /^Eliminar el objetivo «Ocio por debajo de 200,00\s€»$/ })).toHaveAttribute(
      'type',
      'button',
    );
  });

  it('editar cambia todos los campos con el formulario del alta y refresca sin recargar', async () => {
    conObjetivos();
    pintarObjetivos();
    await userEvent.click(await screen.findByRole('button', { name: /^Editar el objetivo «Ocio por debajo/ }));
    const hoja = screen.getByRole('dialog', { name: 'Editar objetivo' });
    const form = within(hoja).getByRole('form', { name: 'Editar objetivo' });
    // Precargado con sus valores; su propia categoría sigue disponible.
    expect(within(form).getByRole('radio', { name: 'Límite de categoría' })).toBeChecked();
    const select = await within(form).findByLabelText('Categoría');
    expect(select).toHaveValue('ocio');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Elige una categoría',
      'Ocio',
      'Transporte',
    ]);
    const importe = within(form).getByLabelText('Límite al mes');
    expect(importe).toHaveValue('200,00');

    const antes = pedidasProgreso();
    await userEvent.selectOptions(select, 'trans');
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
    const select = await within(hoja).findByLabelText('Categoría');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Elige una categoría', 'Transporte']);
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
    await userEvent.click(await screen.findByRole('button', { name: /^Eliminar el objetivo «Ahorrar/ }));
    const hoja = screen.getByRole('dialog', { name: 'Eliminar objetivo' });
    expect(hoja).toHaveAttribute('aria-modal', 'true');
    expect(hoja.textContent?.replace(/\s+/g, ' ')).toContain('¿Eliminar el objetivo «Ahorrar 500,00 € al mes»?');
    await userEvent.click(within(hoja).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(escrituras()).toHaveLength(0);
  });

  it('confirmar borra ese objetivo y la tarjeta se refresca', async () => {
    conObjetivos();
    pintarObjetivos();
    await userEvent.click(await screen.findByRole('button', { name: /^Eliminar el objetivo «Ahorrar/ }));
    const antes = pedidasProgreso();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sí, eliminar' }));
    await waitFor(() => expect(escrituras()).toHaveLength(1));
    expect(escrituras()[0]).toMatchObject({ delete: true, filtros: [['id', 'o1']] });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(pedidasProgreso()).toBeGreaterThan(antes));
  });

  it('si falla al eliminar lo dice dentro del diálogo, que sigue abierto', async () => {
    conObjetivos({ updateError: { code: '42501', message: 'permission denied' } });
    pintarObjetivos();
    await userEvent.click(await screen.findByRole('button', { name: /^Eliminar el objetivo «Ocio/ }));
    const hoja = screen.getByRole('dialog', { name: 'Eliminar objetivo' });
    await userEvent.click(within(hoja).getByRole('button', { name: 'Sí, eliminar' }));
    expect(await within(hoja).findByRole('alert')).toHaveTextContent(
      'No se ha podido eliminar el objetivo. Inténtalo de nuevo.',
    );
    expect(screen.getByRole('dialog', { name: 'Eliminar objetivo' })).toBeInTheDocument();
  });
});

describe('PaginaInicio · balance del mes, top 3 y enlaces', () => {
  it('cuarta cifra: balance de 1..hoy con su ahorro (SQL)', async () => {
    pintar();
    const balance = (await screen.findByRole('heading', { name: 'Balance' })).closest('article');
    if (!balance) throw new Error('sin tarjeta');
    expect(within(balance).getByText(/^\+342,00\s€$/)).toBeInTheDocument();
    expect(within(balance).getByTestId('kpi-ahorro')).toHaveTextContent('Tasa de ahorro 10,0 %');
  });

  it('mes cerrado: balance del mes completo con el ahorro de la sección 3 (22,5 %)', async () => {
    pintarEn('/?mes=2026-09');
    const balance = (await screen.findByRole('heading', { name: 'Balance' })).closest('article');
    if (!balance) throw new Error('sin tarjeta');
    expect(within(balance).getByText(/^\+339,72\s€$/)).toBeInTheDocument();
    expect(within(balance).getByTestId('kpi-ahorro')).toHaveTextContent('Tasa de ahorro 22,5 %');
    // 400,00 → 339,72: las dos bases > 0, diferencia y % (−15,1 %); que baje el balance es rojo.
    expect(within(balance).getByText(/^-60,28\s€ \(-15,1\s%\)$/).parentElement).toHaveClass('text-negativo');
  });


  it('cada categoría del reparto abre Movimientos filtrado por esa categoría y el tramo del mes', async () => {
    pintar();
    const lista = await screen.findByRole('list', { name: 'Gasto neto por categoría' });
    expect(within(lista).getByRole('link', { name: /Ocio/ })).toHaveAttribute(
      'href',
      '/movimientos?categoria=ocio&desde=2026-10-01&hasta=2026-10-19',
    );
  });

  it('mes cerrado: el enlace del reparto lleva el mes completo', async () => {
    pintarEn('/?mes=2026-09');
    const lista = await screen.findByRole('list', { name: 'Gasto neto por categoría' });
    expect(within(lista).getByRole('link', { name: /Transporte/ })).toHaveAttribute(
      'href',
      '/movimientos?categoria=trans&desde=2026-09-01&hasta=2026-09-30',
    );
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
