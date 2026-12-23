import type { ReactNode } from 'react';
import { Route, Routes } from 'react-router';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Categoria } from '@/shared/api/catalogos';
import { hoy } from '@/shared/lib/fechas';
import { renderConApp, sesionFalsa } from '@/test/render';

/* ------------------------------------------------------------------ Supabase simulado */

interface Llamada {
  tabla: string;
  op: 'select' | 'update' | 'insert' | 'delete' | '';
  columnas?: string;
  valores?: unknown;
  filtros: [string, unknown][];
}

type Respuesta = { data: unknown; error: unknown };

const db = vi.hoisted(() => ({
  llamadas: [] as Llamada[],
  datos: {} as Record<string, unknown>,
  rpc: vi.fn(),
  invoke: vi.fn(),
  /** Respuesta para escrituras (update/insert); por defecto, éxito. */
  escribir: vi.fn(),
  /** Tablas cuyas lecturas fallan (p. ej. una columna que aún no existe en la base). */
  fallan: new Set<string>(),
}));

vi.mock('@/shared/lib/supabase', () => {
  const desde = (tabla: string) => {
    const reg: Llamada = { tabla, op: '', filtros: [] };
    const responder = (): Respuesta => {
      if (reg.op === 'select' && db.fallan.has(tabla)) return { data: null, error: { code: '42703', message: 'x' } };
      if (reg.op === 'select') return { data: db.datos[tabla] ?? [], error: null };
      return (db.escribir(reg) as Respuesta | undefined) ?? { data: null, error: null };
    };
    const b = {
      select(c: string) {
        if (reg.op === '') reg.op = 'select';
        reg.columnas = c;
        return b;
      },
      update(v: unknown) {
        reg.op = 'update';
        reg.valores = v;
        return b;
      },
      delete() {
        reg.op = 'delete';
        return b;
      },
      insert(v: unknown) {
        reg.op = 'insert';
        reg.valores = v;
        return b;
      },
      eq(k: string, v: unknown) {
        reg.filtros.push([k, v]);
        return b;
      },
      order: () => b,
      range(desde: number, hasta: number) {
        reg.filtros.push(['range', [desde, hasta]]);
        return b;
      },
      maybeSingle: () => b,
      then(ok: (r: Respuesta) => unknown, ko?: (e: unknown) => unknown) {
        db.llamadas.push(reg);
        return Promise.resolve(responder()).then(ok, ko);
      },
    };
    return b;
  };
  return { supabase: { from: desde, rpc: db.rpc, functions: { invoke: db.invoke } } };
});

// Componentes de otras features: se sustituyen por dobles mínimos con la misma interfaz.
vi.mock('@/features/inicio/components/FormObjetivo', () => ({
  // El formulario (alta y edición, con sus validaciones) tiene sus tests en Inicio.
  FormObjetivo: (p: {
    plano?: boolean;
    objetivo?: { id: string; importe: string };
    onHecho: () => void;
    onCancelar: () => void;
    ayudaCategoria?: (id: string) => ReactNode;
  }) => (
    <div>
      <p>
        Formulario de objetivo{p.plano ? ' (plano)' : ''}
        {p.objetivo ? ` editando ${p.objetivo.id} (${p.objetivo.importe})` : ''}
      </p>
      {p.ayudaCategoria?.('c1')}
      <button type="button" onClick={p.onCancelar}>
        Cancelar
      </button>
      <button type="button" onClick={p.onHecho}>
        Guardado
      </button>
    </div>
  ),
}));
// El ajuste por saldo real es el de movimientos (tiene sus propios tests): aquí, qué cuenta recibe.
vi.mock('@/features/movimientos/components/AjusteSaldoReal', () => ({
  AjusteSaldoReal: (p: {
    cuentaInicial: string;
    onGuardado: () => void;
    onCambioCuenta?: (id: string) => void;
    cuentaFija?: boolean;
    pregunta?: string;
    ayuda?: string;
  }) => (
    <div>
      <p>Ajuste por saldo real de {p.cuentaInicial}</p>
      {p.cuentaFija === true && <p>Cuenta fija</p>}
      {p.pregunta !== undefined && <p>{p.pregunta}</p>}
      {p.ayuda !== undefined && <p>{p.ayuda}</p>}
      <button type="button" onClick={() => p.onCambioCuenta?.('efectivo')}>
        Cambiar a efectivo
      </button>
      <button type="button" onClick={p.onGuardado}>
        Guardar ajuste
      </button>
    </div>
  ),
}));

const { default: PaginaConfiguracion } = await import('./pages/PaginaConfiguracion');
const { cambiarPrincipal, COLUMNAS_TOKENS } = await import('./api/configuracionApi');
const { reordenar } = await import('./components/categorias');
const { leerSaldo, leerFechaInicial } = await import('./components/SheetAnadirBanco');
const { totalBancos } = await import('./components/SeccionBancos');
const { celdaCsv, COLUMNAS_EXPORTAR, generarCsv } = await import('./api/exportar');
const { confirmacionValida } = await import('./api/eliminarCuenta');
const { default: PaginaObjetivosInicio } = await import('@/features/inicio/pages/PaginaObjetivos');

/* ------------------------------------------------------------------ Datos inventados */

const USER = '00000000-0000-0000-0000-000000000001';

function cuenta(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    nombre: id,
    tipo: 'banco',
    entidad: null,
    color: '#336699',
    emoji: null,
    es_principal: false,
    orden: 1,
    fecha_inicial: '2026-10-01',
    fecha_cierre: null,
    saldo_inicial: '0.00',
    ...extra,
  };
}

function categoria(id: string, nombre: string, tipo: 'gasto' | 'ingreso', orden: number, extra: Partial<Categoria> = {}): Categoria {
  return {
    id,
    nombre,
    tipo,
    orden,
    color: '#ff8a3d',
    icono: null,
    clave: null,
    archivada: false,
    created_at: '2026-10-01T00:00:00Z',
    user_id: USER,
    ...extra,
  };
}

function preparar({
  cuentas = [
    cuenta('caixa', { nombre: 'CaixaBank', entidad: 'caixabank', es_principal: true }),
    cuenta('otro', { nombre: 'Banco Prueba' }),
    cuenta('efectivo', { nombre: 'Efectivo', tipo: 'efectivo' }),
  ],
  saldos = [
    { id: 'caixa', valor: '1842.10' },
    { id: 'otro', valor: '0.00' },
    { id: 'efectivo', valor: '40.00' },
  ],
}: { cuentas?: unknown[]; saldos?: unknown[] } = {}) {
  db.datos = {
    perfiles: { user_id: USER, idioma: 'es', zona_horaria: 'Europe/Madrid', onboarding_completado: true },
    cuentas,
    v_saldos: saldos,
    categorias: [
      categoria('c1', 'Ocio', 'gasto', 1),
      categoria('c2', 'Transporte', 'gasto', 2),
      categoria('c3', 'Nómina', 'ingreso', 3),
      categoria('c4', 'Rendimientos', 'ingreso', 4),
      categoria('c5', 'Viejos', 'gasto', 5, { archivada: true }),
    ],
    objetivos: [{ id: 'o1', tipo: 'ahorro_mensual', categoria_id: null, importe: '500.00' }],
    tokens_api: [
      { id: 't1', nombre: 'iPhone', revocado: false, ultimo_uso: null, created_at: '2026-10-10T10:00:00Z' },
    ],
  };
}

function renderPagina() {
  return renderConApp(<PaginaConfiguracion />, { sesion: sesionFalsa(USER), ruta: '/configuracion' });
}

const escrituras = (tabla: string) => db.llamadas.filter((l) => l.tabla === tabla && l.op !== 'select');

beforeEach(() => {
  vi.clearAllMocks();
  db.escribir.mockReset();
  db.rpc.mockReset();
  db.invoke.mockReset();
  db.llamadas = [];
  db.fallan.clear();
  preparar();
});

/* ------------------------------------------------------------------ Carga */

describe('Carga', () => {
  it('si fallan los objetivos, solo falla su tarjeta: bancos, efectivo, categorías y cuenta cargan', async () => {
    db.fallan.add('objetivos');
    renderPagina();
    expect(await screen.findByRole('heading', { name: 'Mis bancos' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Efectivo' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Categorías' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Cuenta' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Objetivos' })).not.toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar tus datos.');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });
});

/* ------------------------------------------------------------------ Idioma */

describe('Idioma', () => {
  it('cambia la interfaz al momento y guarda perfiles.idioma', async () => {
    renderPagina();
    await userEvent.click(screen.getByRole('radio', { name: 'English' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    await waitFor(() => expect(escrituras('perfiles')).toHaveLength(1));
    expect(escrituras('perfiles')[0]).toMatchObject({ op: 'update', valores: { idioma: 'en' }, filtros: [['user_id', USER]] });
  });

  it('si no se guarda, vuelve al idioma anterior', async () => {
    db.escribir.mockReturnValue({ data: null, error: { code: '42501', message: 'x' } });
    renderPagina();
    await userEvent.click(screen.getByRole('radio', { name: 'Català' }));
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Español' })).toHaveAttribute('aria-checked', 'true'));
    expect(screen.getByRole('heading', { level: 1, name: 'Configuración' })).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ Bancos */

describe('Mis bancos', () => {
  const abrirAlta = async () => {
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir' }));
    return screen.getByRole('dialog', { name: /Añadir banco/ });
  };
  /** Paso 1: elige ING (primera coincidencia: «Populares»). */
  const elegirIng = async (hoja: HTMLElement) => {
    await userEvent.click(within(hoja).getAllByRole('button', { name: 'ING' })[0] as HTMLElement);
    return screen.getByRole('dialog', { name: /Paso 2 de 2/ });
  };
  const ingCerrado = (extra: Record<string, unknown> = {}) =>
    cuenta('ing-viejo', { nombre: 'ING', entidad: 'ing', fecha_cierre: '2026-10-28', ...extra });

  it('lista: total en bancos, contador de abiertos y filas sin estrella ni «¿No cuadra?»', async () => {
    renderPagina();
    const lista = await screen.findByRole('heading', { name: 'Mis bancos' });
    const t = within(lista.closest('section') as HTMLElement);
    expect(t.getByText('Total en bancos')).toBeInTheDocument();
    expect(t.getAllByText('1.842,10 €')).toHaveLength(2);
    expect(t.getByText('2 de 5 bancos abiertos')).toBeInTheDocument();
    expect(t.getByText('Principal')).toBeInTheDocument();
    expect(t.getAllByText('Desde 01/10/2026')).toHaveLength(2);
    expect(t.queryByRole('button', { name: /Hacer principal/ })).not.toBeInTheDocument();
    expect(t.queryByRole('button', { name: /No cuadra/ })).not.toBeInTheDocument();
  });

  it('totalBancos suma en céntimos, sin float', () => {
    expect(totalBancos([{ valor: '0.10' }, { valor: '0.20' }, { valor: null }])).toBe('0.30');
    expect(totalBancos([{ valor: null }])).toBeNull();
  });

  it('añadir banco: paso 1 elige ING, paso 2 llama a crear_banco con el saldo normalizado', async () => {
    db.rpc.mockResolvedValue({ data: 'nuevo-id', error: null });
    renderPagina();
    const paso2 = await elegirIng(await abrirAlta());
    await userEvent.type(within(paso2).getByLabelText('Saldo de hoy'), '1.258,5');
    await userEvent.click(within(paso2).getByRole('button', { name: 'Añadir banco' }));
    await waitFor(() =>
      expect(db.rpc).toHaveBeenCalledWith('crear_banco', { p_entidad: 'ing', p_nombre: 'ING', p_color: null, p_saldo: '1258.50' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('paso 1: los abiertos salen desactivados («Ya añadido») y el buscador ignora tildes y mayúsculas', async () => {
    renderPagina();
    const hoja = await abrirAlta();
    expect(within(hoja).getByRole('button', { name: /CaixaBank.*Ya añadido/ })).toBeDisabled();
    // Populares: la lista del SPEC (con N26 e imagin), sin los que ya tienes (CaixaBank).
    const populares = within(hoja).getByRole('region', { name: 'Populares' });
    for (const nombre of ['Santander', 'BBVA', 'Banco Sabadell', 'ING', 'Bankinter', 'Revolut', 'N26', 'imagin', 'Otro banco']) {
      expect(within(populares).getByRole('button', { name: nombre })).toBeInTheDocument();
    }
    expect(within(populares).queryByRole('button', { name: 'CaixaBank' })).not.toBeInTheDocument();
    await userEvent.type(within(hoja).getByRole('searchbox'), 'SABADÉLL');
    expect(within(hoja).getByRole('button', { name: 'Banco Sabadell' })).toBeEnabled();
    expect(within(hoja).getByRole('button', { name: 'Otro banco' })).toBeInTheDocument();
    await userEvent.clear(within(hoja).getByRole('searchbox'));
    await userEvent.type(within(hoja).getByRole('searchbox'), 'prueba');
    expect(within(hoja).getByRole('button', { name: /Banco Prueba.*Ya añadido/ })).toBeDisabled();
  });

  it('el límite de la base (23514) se explica sin mostrar el mensaje técnico', async () => {
    db.rpc.mockResolvedValue({ data: null, error: { code: '23514', message: 'Ya tienes 5 bancos abiertos…' } });
    renderPagina();
    const paso2 = await elegirIng(await abrirAlta());
    await userEvent.type(within(paso2).getByLabelText('Saldo de hoy'), '0');
    await userEvent.click(within(paso2).getByRole('button', { name: 'Añadir banco' }));
    expect(await within(paso2).findByRole('alert')).toHaveTextContent(
      'Ya tienes 5 bancos abiertos, que es el máximo. Cierra uno para añadir otro.',
    );
  });

  it('no envía con un saldo no válido', async () => {
    renderPagina();
    const paso2 = await elegirIng(await abrirAlta());
    await userEvent.type(within(paso2).getByLabelText('Saldo de hoy'), 'abc');
    await userEvent.click(within(paso2).getByRole('button', { name: 'Añadir banco' }));
    expect(within(paso2).getByText('Escribe un importe válido, por ejemplo 1.258,50 (puede ser 0).')).toBeInTheDocument();
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it('con 5 bancos abiertos no deja añadir ni reabrir, y explica por qué', async () => {
    preparar({
      cuentas: [...['a', 'b', 'c', 'd', 'e'].map((id) => cuenta(id)), ingCerrado()],
      saldos: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, valor: '10.00' })),
    });
    renderPagina();
    const limite = 'Ya tienes 5 bancos abiertos, que es el máximo. Cierra uno para añadir otro.';
    const boton = await screen.findByRole('button', { name: 'Añadir' });
    expect(boton).toBeDisabled();
    expect(boton).toHaveAccessibleDescription(limite);
    expect(screen.getByRole('button', { name: 'Reabrir ING' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reabrir ING' })).toHaveAccessibleDescription(limite);
  });

  it('«Reabrir» desde Cerrados pide confirmación y quita la fecha de cierre de la misma cuenta', async () => {
    preparar({ cuentas: [cuenta('caixa', { nombre: 'CaixaBank', es_principal: true }), ingCerrado()] });
    renderPagina();
    expect(await screen.findByText('Del 01/10/2026 al 28/10/2026')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reabrir ING' }));
    expect(escrituras('cuentas')).toHaveLength(0);
    const hoja = screen.getByRole('dialog', { name: '¿Reabrir ING?' });
    await userEvent.click(within(hoja).getByRole('button', { name: 'Sí, reabrir' }));
    await waitFor(() => expect(escrituras('cuentas')).toHaveLength(1));
    expect(escrituras('cuentas')[0]).toMatchObject({ op: 'update', valores: { fecha_cierre: null }, filtros: [['id', 'ing-viejo']] });
  });

  it('«Ya lo tuviste»: «Empezar de cero» (por defecto) crea un ING nuevo con crear_banco', async () => {
    preparar({ cuentas: [cuenta('caixa', { nombre: 'CaixaBank', es_principal: true }), ingCerrado()] });
    db.rpc.mockResolvedValue({ data: 'nuevo-id', error: null });
    renderPagina();
    const hoja = await abrirAlta();
    expect(within(hoja).getByRole('heading', { name: 'Ya lo tuviste' })).toBeInTheDocument();
    // Ni en «Populares» ni en «Todos (A-Z)»: ya sale en «Ya lo tuviste».
    expect(within(hoja).getAllByRole('button', { name: /^ING/ })).toHaveLength(1);
    await userEvent.click(within(hoja).getAllByRole('button', { name: /^ING/ })[0] as HTMLElement);
    const eleccion = screen.getByRole('dialog', { name: /Ya tuviste ING/ });
    expect(within(eleccion).getByRole('radio', { name: /Empezar de cero/ })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(within(eleccion).getByRole('button', { name: 'Continuar' }));
    const paso2 = screen.getByRole('dialog', { name: /Paso 2 de 2/ });
    await userEvent.type(within(paso2).getByLabelText('Saldo de hoy'), '20');
    await userEvent.click(within(paso2).getByRole('button', { name: 'Añadir banco' }));
    await waitFor(() =>
      expect(db.rpc).toHaveBeenCalledWith('crear_banco', { p_entidad: 'ing', p_nombre: 'ING', p_color: null, p_saldo: '20.00' }),
    );
    expect(escrituras('cuentas')).toHaveLength(0);
  });

  it('«Empezar de cero» > «Continuar» abre el paso 2 limpio: no lo envía ni muestra errores', async () => {
    preparar({ cuentas: [cuenta('caixa', { nombre: 'CaixaBank', es_principal: true }), ingCerrado()] });
    renderPagina();
    const hoja = await abrirAlta();
    await userEvent.click(within(hoja).getAllByRole('button', { name: /^ING/ })[0] as HTMLElement);
    const eleccion = screen.getByRole('dialog', { name: /Ya tuviste ING/ });
    const continuar = within(eleccion).getByRole('button', { name: 'Continuar' });
    await userEvent.click(continuar);
    const paso2 = screen.getByRole('dialog', { name: /Paso 2 de 2/ });
    // El botón de guardar es otro elemento (no el «Continuar» reutilizado con type=submit).
    expect(within(paso2).getByRole('button', { name: 'Añadir banco' })).not.toBe(continuar);
    expect(within(paso2).queryByText(/Escribe un importe válido/)).not.toBeInTheDocument();
    expect(within(paso2).getByLabelText('Saldo de hoy')).not.toHaveAttribute('aria-invalid', 'true');
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it('«Ya lo tuviste» con varios ING cerrados: deja elegir cuál reabrir', async () => {
    preparar({
      cuentas: [
        cuenta('caixa', { nombre: 'CaixaBank', es_principal: true }),
        ingCerrado(),
        cuenta('ing-antiguo', { nombre: 'ING', entidad: 'ing', fecha_inicial: '2025-01-10', fecha_cierre: '2025-06-30' }),
      ],
    });
    renderPagina();
    const hoja = await abrirAlta();
    await userEvent.click(within(hoja).getAllByRole('button', { name: /^ING/ })[0] as HTMLElement);
    const eleccion = screen.getByRole('dialog', { name: /Ya tuviste ING/ });
    expect(within(eleccion).queryByRole('group', { name: '¿Cuál quieres reabrir?' })).not.toBeInTheDocument();
    await userEvent.click(within(eleccion).getByRole('radio', { name: /Reabrir el anterior/ }));
    const cual = within(eleccion).getByRole('group', { name: '¿Cuál quieres reabrir?' });
    // Por defecto, el cerrado más reciente.
    expect(within(cual).getByRole('radio', { name: 'Del 01/10/2026 al 28/10/2026' })).toBeChecked();
    await userEvent.click(within(cual).getByRole('radio', { name: 'Del 10/01/2025 al 30/06/2025' }));
    await userEvent.click(within(eleccion).getByRole('button', { name: 'Continuar' }));
    await waitFor(() => expect(escrituras('cuentas')).toHaveLength(1));
    expect(escrituras('cuentas')[0]).toMatchObject({ op: 'update', valores: { fecha_cierre: null }, filtros: [['id', 'ing-antiguo']] });
  });

  it('Cerrados: una fila por banco; «Reabrir» deja elegir cuál de sus cuentas, sin fusionar nada', async () => {
    preparar({
      cuentas: [
        cuenta('caixa', { nombre: 'CaixaBank', es_principal: true }),
        ingCerrado(),
        cuenta('ing-antiguo', { nombre: 'ING', entidad: 'ing', fecha_inicial: '2025-01-10', fecha_cierre: '2025-06-30' }),
        // «Otro banco»: se agrupan solo si coincide el nombre.
        cuenta('local-1', { nombre: 'Caja Local', entidad: null, fecha_inicial: '2025-02-01', fecha_cierre: '2025-03-01' }),
        cuenta('local-2', { nombre: 'caja local', entidad: null, fecha_inicial: '2025-04-01', fecha_cierre: '2025-05-01' }),
        cuenta('vecina', { nombre: 'Caja Vecina', entidad: null, fecha_inicial: '2025-02-01', fecha_cierre: '2025-03-01' }),
      ],
    });
    renderPagina();
    const lista = (await screen.findByRole('heading', { name: 'Cerrados' })).nextElementSibling as HTMLElement;
    const filas = within(lista).getAllByRole('listitem');
    expect(filas).toHaveLength(3);
    expect(filas[0]).toHaveTextContent('ING');
    expect(filas[0]).toHaveTextContent('2 cuentas cerradas');
    expect(filas[1]).toHaveTextContent('2 cuentas cerradas');
    expect(filas[2]).toHaveTextContent('Caja Vecina');
    expect(filas[2]).toHaveTextContent('Del 01/02/2025 al 01/03/2025');

    await userEvent.click(within(filas[0] as HTMLElement).getByRole('button', { name: 'Reabrir ING' }));
    const hoja = screen.getByRole('dialog', { name: '¿Reabrir ING?' });
    const cual = within(hoja).getByRole('group', { name: '¿Cuál quieres reabrir?' });
    expect(within(cual).getByRole('radio', { name: 'Del 01/10/2026 al 28/10/2026' })).toBeChecked();
    await userEvent.click(within(cual).getByRole('radio', { name: 'Del 10/01/2025 al 30/06/2025' }));
    await userEvent.click(within(hoja).getByRole('button', { name: 'Sí, reabrir' }));
    await waitFor(() => expect(escrituras('cuentas')).toHaveLength(1));
    expect(escrituras('cuentas')[0]).toMatchObject({ op: 'update', valores: { fecha_cierre: null }, filtros: [['id', 'ing-antiguo']] });
  });

  it('Cerrados con una sola cuenta del banco: sin selector, como siempre', async () => {
    preparar({ cuentas: [cuenta('caixa', { nombre: 'CaixaBank', es_principal: true }), ingCerrado()] });
    renderPagina();
    await userEvent.click(await screen.findByRole('button', { name: 'Reabrir ING' }));
    const hoja = screen.getByRole('dialog', { name: '¿Reabrir ING?' });
    expect(within(hoja).queryByRole('group', { name: '¿Cuál quieres reabrir?' })).not.toBeInTheDocument();
  });

  it('Añadir banco: con varios ING cerrados, ING sale una sola vez en la lista y en el buscador', async () => {
    preparar({
      cuentas: [
        cuenta('caixa', { nombre: 'CaixaBank', es_principal: true }),
        ingCerrado(),
        cuenta('ing-antiguo', { nombre: 'ING', entidad: 'ing', fecha_inicial: '2025-01-10', fecha_cierre: '2025-06-30' }),
        cuenta('local-1', { nombre: 'Caja Local', entidad: null, fecha_inicial: '2025-02-01', fecha_cierre: '2025-03-01' }),
        cuenta('local-2', { nombre: 'Caja Local', entidad: null, fecha_inicial: '2025-04-01', fecha_cierre: '2025-05-01' }),
      ],
    });
    renderPagina();
    const hoja = await abrirAlta();
    expect(within(hoja).getAllByRole('button', { name: /^ING/ })).toHaveLength(1);
    expect(within(hoja).getAllByRole('button', { name: /^Caja Local/ })).toHaveLength(1);
    await userEvent.type(within(hoja).getByRole('searchbox'), 'ing');
    expect(within(hoja).getAllByRole('button', { name: /^ING/ })).toHaveLength(1);
    await userEvent.clear(within(hoja).getByRole('searchbox'));
    await userEvent.type(within(hoja).getByRole('searchbox'), 'caja local');
    expect(within(hoja).getAllByRole('button', { name: /^Caja Local/ })).toHaveLength(1);
  });

  it('«Ya lo tuviste»: «Reabrir el anterior» recupera la misma cuenta', async () => {
    preparar({ cuentas: [cuenta('caixa', { nombre: 'CaixaBank', es_principal: true }), ingCerrado()] });
    renderPagina();
    const hoja = await abrirAlta();
    await userEvent.click(within(hoja).getAllByRole('button', { name: /^ING/ })[0] as HTMLElement);
    const eleccion = screen.getByRole('dialog', { name: /Ya tuviste ING/ });
    await userEvent.click(within(eleccion).getByRole('radio', { name: /Reabrir el anterior/ }));
    await userEvent.click(within(eleccion).getByRole('button', { name: 'Continuar' }));
    await waitFor(() => expect(escrituras('cuentas')).toHaveLength(1));
    expect(escrituras('cuentas')[0]).toMatchObject({ op: 'update', valores: { fecha_cierre: null }, filtros: [['id', 'ing-viejo']] });
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it('cerrar con saldo: elige la cuenta destino y traspasa y cierra en una sola llamada', async () => {
    preparar({
      cuentas: [cuenta('caixa', { nombre: 'CaixaBank', es_principal: true }), cuenta('otro', { nombre: 'Banco Prueba' })],
      saldos: [
        { id: 'caixa', valor: '0.01' },
        { id: 'otro', valor: '12.00' },
      ],
    });
    db.rpc.mockResolvedValue({ data: 'mov-id', error: null });
    renderPagina();
    await userEvent.click(await screen.findByRole('button', { name: 'Gestionar Banco Prueba' }));
    const hoja = screen.getByRole('dialog', { name: 'Banco Prueba' });
    const cerrar = within(hoja).getByRole('button', { name: /Cerrar banco/ });
    expect(cerrar).toHaveAccessibleDescription(/^Quedan 12,00\s€\. Te ayudamos a traspasarlos antes de cerrar\.$/);
    await userEvent.click(cerrar);
    expect(within(hoja).getByLabelText('Traspasar el saldo a')).toHaveValue('caixa');
    expect(within(hoja).getByText(/Se traspasarán 12,00\s€ a CaixaBank y se cerrará Banco Prueba/)).toBeInTheDocument();
    await userEvent.click(within(hoja).getByRole('button', { name: 'Traspasar y cerrar' }));
    await waitFor(() =>
      expect(db.rpc).toHaveBeenCalledWith('cerrar_banco', { p_cuenta: 'otro', p_destino: 'caixa', p_concepto: 'Cierre de Banco Prueba' }),
    );
    expect(escrituras('cuentas')).toHaveLength(0);
  });

  it('con valor 0.00 se cierra con fecha de hoy y deja de ser principal', async () => {
    renderPagina();
    await userEvent.click(await screen.findByRole('button', { name: 'Gestionar Banco Prueba' }));
    const hoja = screen.getByRole('dialog', { name: 'Banco Prueba' });
    await userEvent.click(within(hoja).getByRole('button', { name: /Cerrar banco/ }));
    await userEvent.click(within(hoja).getByRole('button', { name: 'Sí, cerrar' }));
    await waitFor(() => expect(escrituras('cuentas')).toHaveLength(1));
    expect(escrituras('cuentas')[0]).toMatchObject({
      op: 'update',
      valores: { fecha_cierre: hoy('Europe/Madrid'), es_principal: false },
      filtros: [['id', 'otro']],
    });
  });

  it('el principal no se cierra si hay otros bancos abiertos', async () => {
    preparar({
      cuentas: [cuenta('caixa', { nombre: 'CaixaBank', es_principal: true }), cuenta('otro', { nombre: 'Banco Prueba' })],
      saldos: [
        { id: 'caixa', valor: '0.00' },
        { id: 'otro', valor: '5.00' },
      ],
    });
    renderPagina();
    await userEvent.click(await screen.findByRole('button', { name: 'Gestionar CaixaBank' }));
    const hoja = screen.getByRole('dialog', { name: 'CaixaBank' });
    expect(within(hoja).getByRole('button', { name: /Cerrar banco/ })).toBeDisabled();
    expect(within(hoja).getByText(/haz principal otro banco antes de cerrarlo/)).toBeInTheDocument();
  });

  it('hacer principal (desde el detalle): una sola llamada atómica a hacer_principal, sin updates sueltos', async () => {
    db.rpc.mockResolvedValue({ data: null, error: null });
    renderPagina();
    await userEvent.click(await screen.findByRole('button', { name: 'Gestionar Banco Prueba' }));
    await userEvent.click(screen.getByRole('button', { name: /Hacer principal/ }));
    await waitFor(() => expect(db.rpc).toHaveBeenCalledWith('hacer_principal', { p_cuenta: 'otro' }));
    expect(db.rpc).toHaveBeenCalledTimes(1);
    expect(escrituras('cuentas')).toHaveLength(0);
  });

  it('si la base rechaza el cambio (22023), muestra el error y no hace nada más', async () => {
    db.rpc.mockResolvedValue({ data: null, error: { code: '22023', message: 'x' } });
    const r = await cambiarPrincipal('nuevo');
    expect(r).toEqual({ error: { codigo: '22023' } });
    expect(db.rpc).toHaveBeenCalledWith('hacer_principal', { p_cuenta: 'nuevo' });
    expect(db.llamadas).toHaveLength(0);
  });

  it('efectivo: «¿No cuadra?» abre el ajuste por saldo real de su cuenta sin salir de Configuración', async () => {
    renderPagina();
    expect(await screen.findByText('40,00 €')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '¿No cuadra? Hacer un ajuste →' }));
    const hoja = screen.getByRole('dialog', { name: 'Ajustar Efectivo' });
    expect(within(hoja).getByText('Ajuste por saldo real de efectivo')).toBeInTheDocument();
    await userEvent.click(within(hoja).getByRole('button', { name: 'Guardar ajuste' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('«Ajustar saldo» del detalle abre el ajuste por saldo real de ese banco', async () => {
    renderPagina();
    await userEvent.click(await screen.findByRole('button', { name: 'Gestionar Banco Prueba' }));
    await userEvent.click(screen.getByRole('button', { name: /Ajustar saldo/ }));
    const hoja = screen.getByRole('dialog', { name: 'Ajustar Banco Prueba' });
    expect(within(hoja).getByText('Ajuste por saldo real de otro')).toBeInTheDocument();
  });

  it('B-01: el título de la hoja de ajuste sigue a la cuenta elegida en el formulario', async () => {
    renderPagina();
    await userEvent.click(await screen.findByRole('button', { name: 'Gestionar Banco Prueba' }));
    await userEvent.click(screen.getByRole('button', { name: /Ajustar saldo/ }));
    const hoja = screen.getByRole('dialog', { name: 'Ajustar Banco Prueba' });
    await userEvent.click(within(hoja).getByRole('button', { name: 'Cambiar a efectivo' }));
    expect(screen.getByRole('dialog', { name: 'Ajustar Efectivo' })).toBeInTheDocument();
  });

  it('añadir banco con fecha de inicio anterior a hoy la envía como p_fecha_inicial', async () => {
    db.rpc.mockResolvedValue({ data: 'nuevo-id', error: null });
    renderPagina();
    const paso2 = await elegirIng(await abrirAlta());
    await userEvent.type(within(paso2).getByLabelText(/Fecha de inicio/), '2026-09-01');
    await userEvent.type(within(paso2).getByLabelText('Saldo al empezar el 01/09/2026'), '300');
    await userEvent.click(within(paso2).getByRole('button', { name: 'Añadir banco' }));
    await waitFor(() =>
      expect(db.rpc).toHaveBeenCalledWith('crear_banco', {
        p_entidad: 'ing',
        p_nombre: 'ING',
        p_color: null,
        p_saldo: '300.00',
        p_fecha_inicial: '2026-09-01',
      }),
    );
  });

  it('una fecha de inicio futura no se envía', async () => {
    renderPagina();
    const paso2 = await elegirIng(await abrirAlta());
    await userEvent.type(within(paso2).getByLabelText(/Fecha de inicio/), '2999-01-01');
    await userEvent.type(within(paso2).getByLabelText(/Saldo/), '0');
    await userEvent.click(within(paso2).getByRole('button', { name: 'Añadir banco' }));
    expect(within(paso2).getByText('La fecha de inicio no puede ser posterior a hoy.')).toBeInTheDocument();
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it('leerFechaInicial: vacío = hoy (null); no futura ni mal formada', () => {
    expect(leerFechaInicial('', '2026-10-26')).toBeNull();
    expect(leerFechaInicial('2026-09-01', '2026-10-26')).toBe('2026-09-01');
    expect(leerFechaInicial('2026-10-26', '2026-10-26')).toBe('2026-10-26');
    expect(leerFechaInicial('2026-10-27', '2026-10-26')).toBe('invalida');
    expect(leerFechaInicial('01/09/2026', '2026-10-26')).toBe('invalida');
  });

  it('leerSaldo admite 0 pero no signos ni textos vacíos', () => {
    expect(leerSaldo('0', 'es-ES')).toBe('0.00');
    expect(leerSaldo('1.258,5', 'es-ES')).toBe('1258.50');
    expect(leerSaldo('-5', 'es-ES')).toBeNull();
    expect(leerSaldo('', 'es-ES')).toBeNull();
    expect(leerSaldo('99999999999', 'es-ES')).toBeNull();
  });
});

/* ------------------------------------------------------------------ Categorías */

describe('Categorías', () => {
  const abrir = async () => {
    renderPagina();
    await userEvent.click(await screen.findByRole('button', { name: 'Gestionar categorías →' }));
    return screen.getByRole('dialog', { name: 'Categorías' });
  };

  it('gasto e ingreso van en listas separadas', async () => {
    const hoja = await abrir();
    const gasto = within(hoja).getByRole('list', { name: 'Gasto' });
    expect(within(gasto).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Ocio', 'Transporte']);
    expect(within(hoja).queryByText('Nómina')).not.toBeInTheDocument();

    await userEvent.click(within(hoja).getByRole('radio', { name: 'Ingreso' }));
    const ingreso = within(hoja).getByRole('list', { name: 'Ingreso' });
    expect(within(ingreso).getByText('Nómina')).toBeInTheDocument();
    expect(within(hoja).queryByText('Ocio')).not.toBeInTheDocument();
  });

  it('Rendimientos no se puede archivar', async () => {
    const hoja = await abrir();
    await userEvent.click(within(hoja).getByRole('radio', { name: 'Ingreso' }));
    expect(within(hoja).getByRole('button', { name: 'Archivar Nómina' })).toBeInTheDocument();
    expect(within(hoja).queryByRole('button', { name: 'Archivar Rendimientos' })).not.toBeInTheDocument();
    expect(within(hoja).getByText(/no se puede renombrar ni archivar/)).toBeInTheDocument();
  });

  it('nombre repetido (23505) → mensaje amable', async () => {
    db.escribir.mockReturnValue({ data: null, error: { code: '23505', message: 'duplicate key value' } });
    const hoja = await abrir();
    await userEvent.click(within(hoja).getByRole('button', { name: '+ Nueva categoría' }));
    await userEvent.type(within(hoja).getByLabelText('Nombre'), '  Ocio ');
    await userEvent.click(within(hoja).getByRole('button', { name: 'Guardar' }));
    expect(await within(hoja).findByRole('alert')).toHaveTextContent('Ya tienes una categoría con ese nombre.');
    expect(escrituras('categorias')[0]).toMatchObject({
      op: 'insert',
      valores: { nombre: 'Ocio', tipo: 'gasto', color: '#ff8a3d', icono: 'tag', orden: 6 },
    });
    expect(screen.queryByText(/duplicate/)).not.toBeInTheDocument();
  });

  it('elegir un icono conserva el nombre y el color (y solo se guarda con «Guardar»)', async () => {
    const hoja = await abrir();
    await userEvent.click(within(hoja).getByRole('button', { name: '+ Nueva categoría' }));
    await userEvent.type(within(hoja).getByLabelText('Nombre'), 'Bar');
    await userEvent.click(within(hoja).getByRole('radio', { name: 'Color 2' }));
    await userEvent.click(within(hoja).getByRole('button', { name: 'Cambiar' }));
    // Misma hoja: la lista sustituye al formulario, con el elegido marcado y enfocado.
    expect(within(hoja).queryByLabelText('Nombre')).not.toBeInTheDocument();
    expect(within(hoja).getByRole('button', { name: 'Etiqueta' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(hoja).getByRole('button', { name: 'Etiqueta' })).toHaveFocus();
    await userEvent.click(within(hoja).getByRole('button', { name: 'Cerveza' }));
    expect(within(hoja).getByLabelText('Nombre')).toHaveValue('Bar');
    expect(within(hoja).getByRole('radio', { name: 'Color 2' })).toBeChecked();
    expect(within(hoja).getByTestId('icono-elegido')).toHaveTextContent('Cerveza');
    expect(within(hoja).getByRole('button', { name: 'Cambiar' })).toHaveFocus();
    expect(escrituras('categorias')).toHaveLength(0);
    await userEvent.click(within(hoja).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(escrituras('categorias')).toHaveLength(1));
    expect(escrituras('categorias')[0]).toMatchObject({
      op: 'insert',
      valores: { nombre: 'Bar', color: '#9b6bff', icono: 'beer' },
    });
  });

  it('subir una categoría actualiza su orden', async () => {
    const hoja = await abrir();
    await userEvent.click(within(hoja).getByRole('button', { name: 'Subir Transporte' }));
    await waitFor(() => expect(escrituras('categorias')).toHaveLength(2));
    expect(escrituras('categorias').map((l) => [l.filtros[0]?.[1], l.valores])).toEqual([
      ['c2', { orden: 1 }],
      ['c1', { orden: 2 }],
    ]);
  });

  it('reordenar reutiliza los huecos de orden de la lista', () => {
    const lista = [categoria('a', 'A', 'ingreso', 6), categoria('b', 'B', 'ingreso', 7), categoria('c', 'C', 'ingreso', 8)];
    expect(reordenar(lista, 2, -1)).toEqual([
      { id: 'c', orden: 7 },
      { id: 'b', orden: 8 },
    ]);
    expect(reordenar(lista, 0, -1)).toEqual([]);
  });
});

/* ------------------------------------------------------------------ Categorías traducidas */

describe('Categorías por defecto traducidas', () => {
  beforeEach(() => {
    db.datos.categorias = [
      categoria('c1', 'Ocio', 'gasto', 1, { clave: 'ocio' }),
      // Por defecto pero renombrada por el usuario: ya no tiene clave.
      categoria('c2', 'Fiesta', 'gasto', 2),
      categoria('c3', 'Nómina', 'ingreso', 3, { clave: 'nomina' }),
      categoria('c4', 'Rendimientos', 'ingreso', 4, { clave: 'rendimientos' }),
      categoria('c5', 'Mascotas', 'ingreso', 5),
    ];
    db.datos.objetivos = [{ id: 'o2', tipo: 'limite_categoria', categoria_id: 'c1', importe: '300.00' }];
  });

  const abrir = async (idioma: 'en' | 'ca', boton: string, titulo: string) => {
    db.datos.perfiles = { user_id: USER, idioma, zona_horaria: 'Europe/Madrid', onboarding_completado: true };
    renderConApp(<PaginaConfiguracion />, { sesion: sesionFalsa(USER), ruta: '/configuracion', idioma });
    await userEvent.click(await screen.findByRole('button', { name: boton }));
    return screen.getByRole('dialog', { name: titulo });
  };

  it('en inglés: las por defecto se ven traducidas y las propias o renombradas, tal cual', async () => {
    const hoja = await abrir('en', 'Manage categories →', 'Categories');
    const gasto = within(hoja).getByRole('list', { name: 'Expense' });
    expect(within(gasto).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Leisure', 'Fiesta']);
    expect(within(hoja).getByRole('button', { name: 'Edit Leisure' })).toBeInTheDocument();
    // El resumen de objetivos también usa el nombre traducido.
    expect(screen.getByText(/^Leisure < /)).toBeInTheDocument();
  });

  it('en catalán, también las de ingreso', async () => {
    const hoja = await abrir('ca', 'Gestionar categories →', 'Categories');
    await userEvent.click(within(hoja).getByRole('radio', { name: 'Ingrés' }));
    const ingreso = within(hoja).getByRole('list', { name: 'Ingrés' });
    expect(within(ingreso).getByText('Nòmina')).toBeInTheDocument();
    expect(within(ingreso).getByText('Rendiments')).toBeInTheDocument();
    expect(within(ingreso).getByText('Mascotas')).toBeInTheDocument();
  });

  it('editar sin tocar el nombre traducido no envía el nombre (conserva la traducción)', async () => {
    const hoja = await abrir('en', 'Manage categories →', 'Categories');
    await userEvent.click(within(hoja).getByRole('button', { name: 'Edit Leisure' }));
    expect(within(hoja).getByLabelText('Name')).toHaveValue('Leisure');
    await userEvent.click(within(hoja).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(escrituras('categorias')).toHaveLength(1));
    expect(escrituras('categorias')[0]?.valores).toEqual({ color: '#ff8a3d' });
  });

  it('cambiar el nombre lo guarda tal cual y la categoría pasa a ser propia (sin clave)', async () => {
    const hoja = await abrir('en', 'Manage categories →', 'Categories');
    await userEvent.click(within(hoja).getByRole('button', { name: 'Edit Leisure' }));
    const campo = within(hoja).getByLabelText('Name');
    await userEvent.clear(campo);
    await userEvent.type(campo, 'Going out');
    await userEvent.click(within(hoja).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(escrituras('categorias')).toHaveLength(1));
    expect(escrituras('categorias')[0]).toMatchObject({
      op: 'update',
      valores: { nombre: 'Going out', clave: null, color: '#ff8a3d' },
      filtros: [['id', 'c1']],
    });
  });
});

/* ------------------------------------------------------------------ Objetivos */

describe('Objetivos', () => {
  it('resume los objetivos y edita todos sus campos con el formulario compartido con Inicio', async () => {
    renderPagina();
    expect(await screen.findByText('Ahorro 500,00 €/mes')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Editar objetivos →' }));
    const hoja = screen.getByRole('dialog', { name: 'Objetivos' });
    await userEvent.click(within(hoja).getByRole('button', { name: 'Editar Ahorro mensual' }));
    // El mismo FormObjetivo del alta, con el objetivo (importe como texto, sin parseFloat).
    expect(within(hoja).getByText('Formulario de objetivo (plano) editando o1 (500.00)')).toBeInTheDocument();
    await userEvent.click(within(hoja).getByRole('button', { name: 'Guardado' }));
    expect(await screen.findByRole('dialog', { name: 'Objetivos' })).toBe(hoja);
    expect(within(hoja).getByRole('button', { name: 'Editar Ahorro mensual' })).toBeInTheDocument();
  });

  it('modal plano: sin «Volver a la lista» y con el título de cada vista', async () => {
    renderPagina();
    await userEvent.click(await screen.findByRole('button', { name: 'Editar objetivos →' }));
    const hoja = screen.getByRole('dialog', { name: 'Objetivos' });
    await userEvent.click(within(hoja).getByRole('button', { name: 'Editar Ahorro mensual' }));
    expect(screen.getByRole('dialog', { name: 'Ahorro mensual' })).toBe(hoja);
    expect(within(hoja).queryByText('Volver a la lista')).not.toBeInTheDocument();
    await userEvent.click(within(hoja).getByRole('button', { name: 'Cancelar' }));
    await userEvent.click(within(hoja).getByRole('button', { name: 'Eliminar Ahorro mensual' }));
    expect(screen.getByRole('dialog', { name: 'Eliminar objetivo' })).toBe(hoja);
    await userEvent.click(within(hoja).getByRole('button', { name: 'Cancelar' }));
    await userEvent.click(within(hoja).getByRole('button', { name: '+ Añadir objetivo' }));
    expect(screen.getByRole('dialog', { name: 'Nuevo objetivo' })).toBe(hoja);
    expect(within(hoja).getByText('Formulario de objetivo (plano)')).toBeInTheDocument();
    expect(within(hoja).queryByText('Volver a la lista')).not.toBeInTheDocument();
  });

  it('al crear un límite muestra la media mensual de la categoría, calculada en SQL', async () => {
    const select = vi.fn().mockResolvedValue({ data: [{ media: '280.3333333333', meses: 3 }], error: null });
    db.rpc.mockReturnValue({ select });
    renderPagina();
    await userEvent.click(await screen.findByRole('button', { name: 'Editar objetivos →' }));
    await userEvent.click(screen.getByRole('button', { name: '+ Añadir objetivo' }));
    expect(await screen.findByText('Media de Ocio: 280 €/mes (meses completos: 3)')).toBeInTheDocument();
    expect(db.rpc).toHaveBeenCalledWith('media_gasto_categoria', { p_categoria: 'c1', p_meses: 3 });
    expect(select).toHaveBeenCalledWith('media::text, meses');
  });

  it('sin meses completos lo dice en vez de inventar una media', async () => {
    db.rpc.mockReturnValue({ select: vi.fn().mockResolvedValue({ data: [{ media: null, meses: 0 }], error: null }) });
    renderPagina();
    await userEvent.click(await screen.findByRole('button', { name: 'Editar objetivos →' }));
    await userEvent.click(screen.getByRole('button', { name: '+ Añadir objetivo' }));
    expect(
      await screen.findByText('Todavía no hay meses completos para calcular la media de Ocio.'),
    ).toBeInTheDocument();
  });

  it('«Eliminar» borra el objetivo', async () => {
    renderPagina();
    await userEvent.click(await screen.findByRole('button', { name: 'Editar objetivos →' }));
    const hoja = screen.getByRole('dialog', { name: 'Objetivos' });
    await userEvent.click(within(hoja).getByRole('button', { name: 'Eliminar Ahorro mensual' }));
    await userEvent.click(within(hoja).getByRole('button', { name: 'Sí, eliminar' }));
    await waitFor(() => expect(escrituras('objetivos')).toHaveLength(1));
    expect(escrituras('objetivos')[0]).toMatchObject({ op: 'delete', filtros: [['id', 'o1']] });
  });
});

/* ------------------------------------------------------------------ Atajo */

describe('Atajo del iPhone', () => {
  it('explica primero qué hace el atajo y que acepta las categorías en cualquier idioma', async () => {
    renderPagina();
    const titulo = await screen.findByRole('heading', { name: 'Atajo del iPhone' });
    const tarjeta = within(titulo.closest('section') as HTMLElement);
    const textos = tarjeta.getAllByText(/./, { selector: 'p' }).map((p) => p.textContent ?? '');
    expect(textos[0]).toMatch(/^Apunta gastos desde el iPhone con Siri o un toque/);
    expect(textos[1]).toMatch(/«Ocio», «Leisure» u «Oci»/);
    expect(textos[2]).toMatch(/token/);
  });

  it('la lista de tokens nunca pide token_hash', async () => {
    renderPagina();
    expect(await screen.findByText('iPhone')).toBeInTheDocument();
    const select = db.llamadas.find((l) => l.tabla === 'tokens_api' && l.op === 'select');
    expect(select?.columnas).toBe('id, nombre, revocado, ultimo_uso, created_at');
    expect(COLUMNAS_TOKENS).not.toContain('token_hash');
  });

  it('el token creado se muestra una vez y se borra al cerrar', async () => {
    const TOKEN = 'mf_token_de_prueba_inventado';
    db.rpc.mockResolvedValue({ data: TOKEN, error: null });
    renderPagina();
    await userEvent.click(await screen.findByRole('button', { name: 'Crear token' }));
    const form = screen.getByRole('dialog', { name: 'Crear token' });
    await userEvent.clear(within(form).getByLabelText('Nombre del dispositivo'));
    await userEvent.type(within(form).getByLabelText('Nombre del dispositivo'), 'iPad');
    await userEvent.click(within(form).getByRole('button', { name: 'Crear token' }));

    const dialogo = await screen.findByRole('dialog', { name: 'Tu token' });
    expect(db.rpc).toHaveBeenCalledWith('crear_token', { p_nombre: 'iPad' });
    expect(within(dialogo).getByText(TOKEN)).toBeInTheDocument();
    // La interfaz no es seleccionable (index.css), pero el token sí: hay que poder copiarlo a mano.
    expect(within(dialogo).getByText(TOKEN)).toHaveClass('select-all');
    expect(within(dialogo).getByText(/no se puede volver a mostrar/)).toBeInTheDocument();

    await userEvent.click(within(dialogo).getByRole('button', { name: 'Ya lo he copiado' }));
    expect(screen.queryByText(TOKEN)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Crear token' }));
    expect(screen.getByRole('dialog', { name: 'Crear token' })).toBeInTheDocument();
    expect(screen.queryByText(TOKEN)).not.toBeInTheDocument();
  });

  it('copia el token al portapapeles', async () => {
    const usuario = userEvent.setup();
    const TOKEN = 'mf_otro_token_inventado';
    db.rpc.mockResolvedValue({ data: TOKEN, error: null });
    renderPagina();
    await usuario.click(await screen.findByRole('button', { name: 'Crear token' }));
    await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Crear token' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Tu token' });
    await usuario.click(within(dialogo).getByRole('button', { name: 'Copiar token' }));
    expect(await within(dialogo).findByText('Copiado')).toBeInTheDocument();
    await expect(navigator.clipboard.readText()).resolves.toBe(TOKEN);
  });

  it('revocar pide confirmación y solo cambia `revocado`', async () => {
    renderPagina();
    await userEvent.click(await screen.findByRole('button', { name: 'Revocar iPhone' }));
    const dialogo = screen.getByRole('dialog', { name: 'Revocar iPhone' });
    expect(escrituras('tokens_api')).toHaveLength(0);
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Sí, revocar' }));
    await waitFor(() => expect(escrituras('tokens_api')).toHaveLength(1));
    expect(escrituras('tokens_api')[0]).toMatchObject({ valores: { revocado: true }, filtros: [['id', 't1']] });
  });
});

/* ------------------------------------------------------------------ Apariencia y cuenta */

describe('Apariencia y cuenta', () => {
  it('cambia el tema de este dispositivo', async () => {
    renderPagina();
    await userEvent.click(screen.getByRole('radio', { name: 'Claro' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    await userEvent.click(screen.getByRole('radio', { name: 'Automático' }));
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('muestra el proveedor y cierra sesión', async () => {
    const cerrarSesion = vi.fn(() => Promise.resolve());
    const sesion = sesionFalsa(USER);
    sesion.user.email = 'ana@ejemplo.com';
    sesion.user.app_metadata = { provider: 'google' };
    sesion.user.user_metadata = { full_name: 'Ana Inventada' };
    renderConApp(<PaginaConfiguracion />, { sesion, auth: { cerrarSesion } });
    expect(await screen.findByText('Ana Inventada')).toBeInTheDocument();
    expect(screen.getByText('ana@ejemplo.com · Google')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(cerrarSesion).toHaveBeenCalledOnce();
  });

  it('cerrar sesión desde Configuración (móvil) deja la app en /login', async () => {
    const cerrarSesion = vi.fn(() => Promise.resolve());
    renderConApp(
      <Routes>
        <Route path="/login" element={<h1>Pantalla de login</h1>} />
        <Route path="*" element={<PaginaConfiguracion />} />
      </Routes>,
      { sesion: sesionFalsa(USER), auth: { cerrarSesion }, ruta: '/configuracion' },
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
    expect(await screen.findByRole('heading', { name: 'Pantalla de login' })).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ Exportar */

describe('Exportar movimientos a CSV', () => {
  const MOVS = [
    {
      id: 'm1',
      fecha: '2026-10-02',
      tipo: 'gasto',
      sentido: null,
      importe: '1258.00',
      concepto: 'Cena; "amigos"',
      comercio: null,
      categoria_id: 'c1',
      metodo: 'tarjeta',
      cuenta_id: 'caixa',
      cuenta_destino_id: null,
      notas: null,
    },
    {
      id: 'm2',
      fecha: '2026-10-03',
      tipo: 'traspaso',
      sentido: null,
      importe: '0.10',
      concepto: '=HYPERLINK("x")',
      comercio: null,
      categoria_id: null,
      metodo: null,
      cuenta_id: 'caixa',
      cuenta_destino_id: 'efectivo',
      notas: 'línea 1\nlínea 2',
    },
  ];

  it('celdaCsv entrecomilla lo necesario y neutraliza fórmulas', () => {
    expect(celdaCsv('38.50')).toBe('38.50');
    expect(celdaCsv(null)).toBe('');
    expect(celdaCsv('a;b')).toBe('"a;b"');
    expect(celdaCsv('di "hola"')).toBe('"di ""hola"""');
    expect(celdaCsv('=1+1')).toBe("'=1+1");
    expect(celdaCsv('-24')).toBe("'-24");
    expect(celdaCsv('@x')).toBe("'@x");
  });

  it('generarCsv: importes como texto exacto, nombres de cuenta y categoría traducida', () => {
    const csv = generarCsv(
      MOVS,
      {
        cuentas: [
          { id: 'caixa', nombre: 'CaixaBank' },
          { id: 'efectivo', nombre: 'Efectivo' },
        ],
        categorias: [categoria('c1', 'Ocio', 'gasto', 1, { clave: 'ocio' })],
      },
      {
        fecha: 'F',
        tipo: 'T',
        sentido: 'S',
        importe: 'I',
        concepto: 'C',
        comercio: 'Co',
        categoria: 'Ca',
        metodo: 'M',
        cuenta: 'Cu',
        cuentaDestino: 'CD',
        notas: 'N',
      },
      (c) => (c.clave === 'ocio' ? 'Leisure' : c.nombre),
    );
    expect(csv.split('\r\n')).toEqual([
      'F;T;S;I;C;Co;Ca;M;Cu;CD;N',
      '2026-10-02;gasto;;1258.00;"Cena; ""amigos""";;Leisure;tarjeta;CaixaBank;;',
      `2026-10-03;traspaso;;0.10;"'=HYPERLINK(""x"")";;;;CaixaBank;Efectivo;"línea 1\nlínea 2"`,
      '',
    ]);
  });

  it('el botón pide los movimientos con importe::text, por páginas, y descarga el CSV', async () => {
    db.datos.movimientos = MOVS;
    const blobs: Blob[] = [];
    const crear = vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
      blobs.push(b as Blob);
      return 'blob:falso';
    });
    const revocar = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      renderPagina();
      await userEvent.click(await screen.findByRole('button', { name: 'Exportar movimientos (CSV)' }));
      await waitFor(() => expect(clic).toHaveBeenCalledOnce());
      const select = db.llamadas.find((l) => l.tabla === 'movimientos');
      expect(select?.columnas).toBe(COLUMNAS_EXPORTAR);
      expect(COLUMNAS_EXPORTAR).toContain('importe::text');
      expect(select?.filtros).toContainEqual(['range', [0, 999]]);
      expect(clic).toHaveBeenCalledOnce();
      const texto = await (blobs[0] as Blob).text();
      expect(texto).toContain('Fecha;Tipo;Sentido del ajuste;Importe (EUR);');
      expect(texto).toContain(';1258.00;');
      expect(texto).toContain(';Ocio;');
    } finally {
      crear.mockRestore();
      revocar.mockRestore();
      clic.mockRestore();
    }
  });
});

/* ------------------------------------------------------------------ Eliminar cuenta */

describe('Eliminar cuenta', () => {
  const sesionAna = () => sesionFalsa(USER, { email: 'ana@ejemplo.com' });

  async function abrirPaso2() {
    const boton = await screen.findByRole('button', { name: 'Eliminar cuenta' });
    // De contorno: la acción rellena en rojo es la confirmación del diálogo, no la entrada (F19).
    expect(boton).toHaveClass('border-negativo', 'text-negativo');
    expect(boton).not.toHaveClass('bg-negativo');
    await userEvent.click(boton);
    const hoja = screen.getByRole('dialog', { name: 'Eliminar cuenta' });
    expect(within(hoja).getByText(/No se puede deshacer/)).toBeInTheDocument();
    await userEvent.click(within(hoja).getByRole('button', { name: 'Continuar' }));
    return hoja;
  }

  it('confirmacionValida compara el email sin espacios ni mayúsculas', () => {
    expect(confirmacionValida(' Ana@Ejemplo.com ', 'ana@ejemplo.com')).toBe(true);
    expect(confirmacionValida('ana@ejemplo.co', 'ana@ejemplo.com')).toBe(false);
    expect(confirmacionValida('', null)).toBe(false);
  });

  it('doble confirmación: aviso y email; llama a la Edge Function y cierra sesión', async () => {
    db.invoke.mockResolvedValue({ data: { ok: true }, error: null });
    const cerrarSesion = vi.fn(() => Promise.resolve());
    renderConApp(
      <Routes>
        <Route path="/login" element={<h1>Pantalla de login</h1>} />
        <Route path="*" element={<PaginaConfiguracion />} />
      </Routes>,
      { sesion: sesionAna(), auth: { cerrarSesion }, ruta: '/configuracion' },
    );
    const hoja = await abrirPaso2();
    const boton = within(hoja).getByRole('button', { name: 'Eliminar definitivamente' });
    expect(boton).toBeDisabled();
    await userEvent.type(within(hoja).getByLabelText('Email de tu cuenta'), 'otra@ejemplo.com');
    expect(boton).toBeDisabled();
    await userEvent.clear(within(hoja).getByLabelText('Email de tu cuenta'));
    await userEvent.type(within(hoja).getByLabelText('Email de tu cuenta'), 'Ana@Ejemplo.com');
    expect(boton).toBeEnabled();
    await userEvent.click(boton);
    await waitFor(() =>
      expect(db.invoke).toHaveBeenCalledWith('eliminar-cuenta', { body: { confirmacion: 'Ana@Ejemplo.com' } }),
    );
    expect(db.invoke).toHaveBeenCalledOnce();
    expect(await screen.findByRole('heading', { name: 'Pantalla de login' })).toBeInTheDocument();
    expect(cerrarSesion).toHaveBeenCalledOnce();
  });

  it('si el servidor pide reautenticación, lo explica y ofrece volver a entrar', async () => {
    db.invoke.mockResolvedValue({
      data: null,
      error: {
        name: 'FunctionsHttpError',
        message: 'Edge Function returned a non-2xx status code',
        context: new Response(JSON.stringify({ error: 'reautenticacion_requerida' }), { status: 403 }),
      },
    });
    const cerrarSesion = vi.fn(() => Promise.resolve());
    renderConApp(<PaginaConfiguracion />, { sesion: sesionAna(), auth: { cerrarSesion }, ruta: '/configuracion' });
    const hoja = await abrirPaso2();
    await userEvent.type(within(hoja).getByLabelText('Email de tu cuenta'), 'ana@ejemplo.com');
    await userEvent.click(within(hoja).getByRole('button', { name: 'Eliminar definitivamente' }));
    expect(await within(hoja).findByRole('alert')).toHaveTextContent(/vuelve a iniciar sesión/);
    expect(screen.queryByText(/non-2xx/)).not.toBeInTheDocument();
    expect(cerrarSesion).not.toHaveBeenCalled();
    await userEvent.click(within(hoja).getByRole('button', { name: 'Volver a iniciar sesión' }));
    expect(cerrarSesion).toHaveBeenCalledOnce();
  });

  it('error de red → mensaje amable, sin cerrar sesión', async () => {
    db.invoke.mockRejectedValue(new TypeError('Failed to fetch'));
    const cerrarSesion = vi.fn(() => Promise.resolve());
    renderConApp(<PaginaConfiguracion />, { sesion: sesionAna(), auth: { cerrarSesion }, ruta: '/configuracion' });
    const hoja = await abrirPaso2();
    await userEvent.type(within(hoja).getByLabelText('Email de tu cuenta'), 'ana@ejemplo.com');
    await userEvent.click(within(hoja).getByRole('button', { name: 'Eliminar definitivamente' }));
    expect(await within(hoja).findByRole('alert')).toHaveTextContent('No hay conexión.');
    expect(cerrarSesion).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ Móvil */

describe('Configuración en el móvil', () => {
  let original: typeof window.matchMedia | undefined;
  beforeEach(() => {
    original = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: false,
      media: q,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    return () => {
      if (original) window.matchMedia = original;
      else Reflect.deleteProperty(window, 'matchMedia');
    };
  });

  const montar = (ruta: string, cerrarSesion = vi.fn(() => Promise.resolve())) =>
    renderConApp(
      <Routes>
        <Route path="/login" element={<h1>Pantalla de login</h1>} />
        <Route path="/configuracion" element={<PaginaConfiguracion />} />
        <Route path="/configuracion/:seccion" element={<PaginaConfiguracion />} />
      </Routes>,
      { sesion: sesionFalsa(USER), auth: { cerrarSesion }, ruta },
    );

  it('lista tipo Ajustes de iOS en orden y «Cerrar sesión» al final', async () => {
    const cerrarSesion = vi.fn(() => Promise.resolve());
    montar('/configuracion', cerrarSesion);
    const nav = await screen.findByRole('navigation', { name: 'Configuración' });
    const enlaces = within(nav).getAllByRole('link');
    expect(enlaces[0]).toHaveAttribute('href', '/configuracion/cuenta');
    // Filas: enlaces a su pantalla o botones que abren un panel (Efectivo, Apariencia, Idioma).
    const filas = (grupo: string) =>
      within(within(nav).getByRole('region', { name: grupo }))
        .getAllByRole('listitem')
        .map((li) => li.querySelector('a, button')?.querySelector('span')?.textContent);
    expect(filas('Tu dinero')).toEqual(['Mis bancos', 'Efectivo', 'Categorías', 'Objetivos']);
    expect(filas('Aplicación')).toEqual(['Apariencia', 'Idioma', 'Atajo del iPhone']);
    expect(enlaces[1]).toHaveAttribute('href', '/configuracion/bancos');
    // Ninguna sección se pinta en la lista.
    expect(screen.queryByRole('heading', { name: 'Mis bancos' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(cerrarSesion).toHaveBeenCalledOnce();
    expect(await screen.findByRole('heading', { name: 'Pantalla de login' })).toBeInTheDocument();
  });

  it('cada sección en su propia pantalla, con vuelta a la lista', async () => {
    montar('/configuracion/bancos');
    expect(await screen.findByRole('heading', { level: 2, name: 'Mis bancos' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Atajo del iPhone' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Configuración' })).not.toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('link').find((a) => a.getAttribute('href') === '/configuracion') as HTMLElement);
    expect(await screen.findByRole('navigation', { name: 'Configuración' })).toBeInTheDocument();
  });

  it('la pantalla «Cuenta» trae exportar y eliminar cuenta, en sus bloques (2C)', async () => {
    montar('/configuracion/cuenta');
    const datos = await screen.findByRole('region', { name: 'Tus datos' });
    expect(within(datos).getByRole('button', { name: /^Exportar movimientos/ })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Sesión' })).getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
    const peligro = screen.getByRole('region', { name: 'Zona de peligro' });
    await userEvent.click(within(peligro).getByRole('button', { name: /^Eliminar cuenta/ }));
    // La misma doble confirmación de siempre.
    expect(screen.getByRole('dialog', { name: 'Eliminar cuenta' })).toBeInTheDocument();
  });

  it('Objetivos (3B): la fila abre /objetivos y «Volver» regresa a Configuración', async () => {
    renderConApp(
      <Routes>
        <Route path="/" element={<h1>Inicio</h1>} />
        <Route path="/configuracion" element={<PaginaConfiguracion />} />
        <Route path="/configuracion/:seccion" element={<PaginaConfiguracion />} />
        <Route path="/objetivos" element={<PaginaObjetivosInicio />} />
      </Routes>,
      { sesion: sesionFalsa(USER), ruta: '/configuracion' },
    );
    const nav = await screen.findByRole('navigation', { name: 'Configuración' });
    const fila = within(nav).getByRole('link', { name: /Objetivos/ });
    expect(fila).toHaveAttribute('href', '/objetivos');
    await userEvent.click(fila);
    expect(await screen.findByRole('heading', { level: 1, name: 'Objetivos' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(await screen.findByRole('navigation', { name: 'Configuración' })).toBeInTheDocument();
  });

  it('/configuracion/objetivos redirige a /objetivos; en acceso directo «Volver» lleva a Inicio', async () => {
    renderConApp(
      <Routes>
        <Route path="/" element={<h1>Inicio</h1>} />
        <Route path="/configuracion/:seccion" element={<PaginaConfiguracion />} />
        <Route path="/objetivos" element={<PaginaObjetivosInicio />} />
      </Routes>,
      { sesion: sesionFalsa(USER), ruta: '/configuracion/objetivos' },
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Objetivos' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(await screen.findByRole('heading', { name: 'Inicio' })).toBeInTheDocument();
  });

  it('Efectivo (2B): la fila abre el ajuste directamente, sin selector de cuenta ni mención al banco', async () => {
    montar('/configuracion');
    const nav = await screen.findByRole('navigation', { name: 'Configuración' });
    await userEvent.click(await within(nav).findByRole('button', { name: /Efectivo/ }));
    const hoja = screen.getByRole('dialog', { name: 'Ajustar efectivo' });
    expect(within(hoja).getByText('Ajuste por saldo real de efectivo')).toBeInTheDocument();
    expect(within(hoja).getByText('Cuenta fija')).toBeInTheDocument();
    expect(within(hoja).getByText('¿Cuánto efectivo tienes ahora?')).toBeInTheDocument();
    expect(within(hoja).getByText('No cuenta como ingreso ni como gasto.')).toBeInTheDocument();
    expect(hoja).not.toHaveTextContent(/banco/i);
  });

  it('Apariencia (3C): panel de selección sobre el menú, con su aviso', async () => {
    montar('/configuracion');
    const nav = await screen.findByRole('navigation', { name: 'Configuración' });
    await userEvent.click(within(nav).getByRole('button', { name: /Apariencia/ }));
    const hoja = screen.getByRole('dialog', { name: /Apariencia/ });
    expect(hoja).toHaveTextContent('Solo en este dispositivo.');
    await userEvent.click(within(hoja).getByRole('radio', { name: 'Claro' }));
    expect(within(hoja).getByRole('radio', { name: 'Claro' })).toHaveAttribute('aria-checked', 'true');
  });

  it('Categorías (3A): pestañas, tocar edita y el asa reordena con las flechas (y lo anuncia)', async () => {
    montar('/configuracion/categorias');
    expect(await screen.findByRole('radio', { name: /^Gasto · \d+$/ })).toBeInTheDocument();
    const lista = screen.getByRole('list', { name: 'Gasto' });
    const asas = within(lista).getAllByRole('button', { name: /^Mover / });
    const segunda = asas[1] as HTMLElement;
    segunda.focus();
    await userEvent.keyboard('{ArrowUp}');
    await waitFor(() => expect(escrituras('categorias').length).toBeGreaterThan(0));
    expect(screen.getByRole('status')).toHaveTextContent(/posición 1 de/);
    await userEvent.click(within(lista).getAllByRole('button', { name: /^Editar / })[0] as HTMLElement);
    expect(screen.getByRole('dialog', { name: 'Editar categoría' })).toBeInTheDocument();
  });

  describe('Categorías (3A): arrastre con límites y desplazamiento automático', () => {
    // jsdom no maqueta: cada fila mide ALTO y la lista empieza en `top` (coordenadas de la página).
    const ALTO = 50;
    let sy = 0;
    let cola: FrameRequestCallback[] = [];
    beforeEach(() => {
      sy = 0;
      cola = [];
      const scrollY = Object.getOwnPropertyDescriptor(window, 'scrollY');
      Object.defineProperty(window, 'scrollY', { configurable: true, get: () => sy });
      const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(((_x: number, y: number) => {
        sy += y;
      }) as typeof window.scrollBy);
      const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => cola.push(cb));
      const caf = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
      return () => {
        scrollBy.mockRestore();
        raf.mockRestore();
        caf.mockRestore();
        if (scrollY) Object.defineProperty(window, 'scrollY', scrollY);
        else Reflect.deleteProperty(window, 'scrollY');
      };
    });

    const preparar = async (top: number) => {
      montar('/configuracion/categorias');
      const lista = await screen.findByRole('list', { name: 'Gasto' });
      const filas = within(lista).getAllByRole('listitem');
      const rect = (y: number, alto: number) =>
        ({ top: y - sy, bottom: y + alto - sy, height: alto, left: 0, right: 300, width: 300, x: 0, y: y - sy }) as DOMRect;
      filas.forEach((li, i) => {
        li.getBoundingClientRect = () => rect(top + i * ALTO, ALTO);
      });
      lista.getBoundingClientRect = () => rect(top, filas.length * ALTO);
      const asas = within(lista).getAllByRole('button', { name: /^Mover / });
      return { filas, asas, n: filas.length };
    };
    const vaciarFotogramas = () => {
      for (let i = 0; i < 500 && cola.length > 0; i++) {
        const cb = cola.shift() as FrameRequestCallback;
        act(() => cb(0));
      }
    };

    it('tope superior: arrastrada muy arriba, no pasa de la primera fila y cae en la posición 1', async () => {
      const { filas, asas, n } = await preparar(300);
      const asa = asas[1] as HTMLElement;
      fireEvent.pointerDown(asa, { button: 0, clientY: 375, pointerId: 1 });
      fireEvent.pointerMove(asa, { clientY: -900, pointerId: 1 });
      expect(filas[1]).toHaveStyle({ transform: `translateY(-${ALTO}px)` });
      expect(window.scrollBy).not.toHaveBeenCalled(); // La lista ya empieza a la vista.
      fireEvent.pointerUp(asa, { clientY: -900, pointerId: 1 });
      await waitFor(() => expect(escrituras('categorias').length).toBeGreaterThan(0));
      expect(screen.getByRole('status')).toHaveTextContent(`posición 1 de ${n}`);
    });

    it('tope inferior: arrastrada muy abajo, no pasa de la última fila y cae al final', async () => {
      const { filas, asas, n } = await preparar(100);
      const asa = asas[0] as HTMLElement;
      fireEvent.pointerDown(asa, { button: 0, clientY: 125, pointerId: 1 });
      fireEvent.pointerMove(asa, { clientY: 5000, pointerId: 1 });
      expect(filas[0]).toHaveStyle({ transform: `translateY(${(n - 1) * ALTO}px)` });
      fireEvent.pointerUp(asa, { clientY: 5000, pointerId: 1 });
      await waitFor(() => expect(escrituras('categorias').length).toBeGreaterThan(0));
      expect(screen.getByRole('status')).toHaveTextContent(`posición ${n} de ${n}`);
    });

    it('cerca de la barra inferior la página baja sola y se detiene al final de la lista', async () => {
      const top = window.innerHeight - 60;
      const { filas, asas, n } = await preparar(top);
      const asa = asas[0] as HTMLElement;
      fireEvent.pointerDown(asa, { button: 0, clientY: top + 25, pointerId: 1 });
      fireEvent.pointerMove(asa, { clientY: window.innerHeight - 5, pointerId: 1 });
      vaciarFotogramas();
      expect(window.scrollBy).toHaveBeenCalled();
      // Se para justo cuando el final de la lista llega al borde visible: ni un píxel más.
      expect(sy).toBe(top + n * ALTO - window.innerHeight);
      expect(cola).toHaveLength(0);
      // El desplazamiento cuenta para la posición, siempre dentro de la lista.
      expect(filas[0]).toHaveStyle({ transform: `translateY(${(n - 1) * ALTO}px)` });
      fireEvent.pointerUp(asa, { pointerId: 1 });
      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(`posición ${n} de ${n}`));
    });

    it('si se cancela el gesto, la fila vuelve a su sitio y no se guarda nada', async () => {
      const { filas, asas } = await preparar(100);
      const asa = asas[0] as HTMLElement;
      fireEvent.pointerDown(asa, { button: 0, clientY: 125, pointerId: 1 });
      fireEvent.pointerMove(asa, { clientY: 400, pointerId: 1 });
      expect(filas[0]?.style.transform).not.toBe('');
      fireEvent.pointerCancel(asa, { pointerId: 1 });
      expect(filas[0]?.style.transform).toBe('');
      await new Promise((r) => setTimeout(r, 20));
      expect(escrituras('categorias')).toHaveLength(0);
      expect(screen.getByRole('status')).not.toHaveTextContent(/posición/);
    });
  });

  it('una sección desconocida vuelve a la lista', async () => {
    montar('/configuracion/nada');
    expect(await screen.findByRole('navigation', { name: 'Configuración' })).toBeInTheDocument();
  });
});
