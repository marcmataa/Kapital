import { limpiarBusqueda } from './busqueda';
import { PERIODO_POR_DEFECTO, esPeriodo, rangoDePeriodo, type Periodo } from './periodo';
import { TIPOS, esFechaValida, esMetodo, esTipo, esUuid, type MetodoPago, type TipoMovimiento } from './tipos';

/**
 * Filtros de la lista. Viven en la URL (?periodo=&q=&tipo=&desde=&hasta=&categoria=&metodo=&cuenta=)
 * para que se puedan compartir y el botón «atrás» funcione. Todo lo que llega de la URL se valida:
 * un valor que no encaja se ignora (nunca llega a la consulta).
 *
 * Tipo: `tipo=gasto` o varios separados por comas (`tipo=gasto,devolucion`). Vacío = todos.
 *
 * Periodo:
 * - `periodo` = uno de los periodos rápidos («Últimos 30 días»…). Se resuelve contra hoy al
 *   consultar (`normalizarFiltros`); `desde`/`hasta` quedan a null.
 * - `periodo` = null: fechas elegidas a mano (`desde`/`hasta`), p. ej. desde el KPI de Inicio.
 * - Sin `periodo` ni fechas en la URL: «Últimos 30 días» si no hay ningún otro filtro (entrar en
 *   la lista) y «Todo» si lo hay (los enlaces de otras pantallas, como `?cuenta=…`, muestran todo
 *   el historial).
 */
export interface Filtros {
  periodo: Periodo | null;
  q: string;
  /** Tipos marcados, en el orden de TIPOS; vacío = todos. */
  tipos: TipoMovimiento[];
  desde: string | null;
  hasta: string | null;
  categoria: string | null;
  metodo: MetodoPago | null;
  /** Cuenta de origen O de destino. */
  cuenta: string | null;
}

export const FILTROS_VACIOS: Filtros = {
  periodo: PERIODO_POR_DEFECTO,
  q: '',
  tipos: [],
  desde: null,
  hasta: null,
  categoria: null,
  metodo: null,
  cuenta: null,
};

const CLAVES = ['q', 'desde', 'hasta', 'categoria', 'metodo', 'cuenta'] as const;

/** Tipos válidos, sin repetir y en el orden de TIPOS (la URL y la caché no dependen del orden). */
export function normalizarTipos(tipos: readonly unknown[]): TipoMovimiento[] {
  return TIPOS.filter((t) => tipos.some((x) => x === t && esTipo(x)));
}

/** Hay algún filtro además del periodo (búsqueda, tipo, categoría, método o cuenta). */
export function hayOtrosFiltros(f: Pick<Filtros, 'q' | 'tipos' | 'categoria' | 'metodo' | 'cuenta'>): boolean {
  return f.q !== '' || f.tipos.length > 0 || f.categoria !== null || f.metodo !== null || f.cuenta !== null;
}

/** Periodo que se entiende cuando la URL no lo dice. */
function periodoImplicito(f: Pick<Filtros, 'q' | 'tipos' | 'categoria' | 'metodo' | 'cuenta'>): Periodo {
  return hayOtrosFiltros(f) ? 'todo' : PERIODO_POR_DEFECTO;
}

export function filtrosDesdeParams(params: URLSearchParams): Filtros {
  const metodo = params.get('metodo');
  const desde = params.get('desde');
  const hasta = params.get('hasta');
  const categoria = params.get('categoria');
  const cuenta = params.get('cuenta');
  const periodo = params.get('periodo');
  const resto = {
    q: (params.get('q') ?? '').slice(0, 200),
    tipos: normalizarTipos((params.get('tipo') ?? '').split(',').slice(0, TIPOS.length)),
    categoria: esUuid(categoria) ? categoria : null,
    metodo: esMetodo(metodo) ? metodo : null,
    cuenta: esUuid(cuenta) ? cuenta : null,
  };
  const fechas = {
    desde: esFechaValida(desde) ? desde : null,
    hasta: esFechaValida(hasta) ? hasta : null,
  };
  if (esPeriodo(periodo)) return { periodo, ...resto, desde: null, hasta: null };
  if (fechas.desde !== null || fechas.hasta !== null) return { periodo: null, ...resto, ...fechas };
  return { periodo: periodoImplicito(resto), ...resto, desde: null, hasta: null };
}

/**
 * Escribe los filtros en `base` (conserva otros parámetros, p. ej. `sel`) y quita los vacíos.
 * El periodo solo se escribe si no es el que se entendería sin él (la URL de entrada queda limpia).
 */
export function filtrosAParams(filtros: Filtros, base: URLSearchParams = new URLSearchParams()): URLSearchParams {
  const params = new URLSearchParams(base);
  // Fechas a mano vacías = todo el historial.
  const sinFechas = filtros.periodo === null && filtros.desde === null && filtros.hasta === null;
  const f: Filtros =
    filtros.periodo !== null
      ? { ...filtros, desde: null, hasta: null }
      : sinFechas
        ? { ...filtros, periodo: 'todo' }
        : filtros;
  const tipos = normalizarTipos(f.tipos);
  if (tipos.length === 0) params.delete('tipo');
  else params.set('tipo', tipos.join(','));
  for (const clave of CLAVES) {
    const valor = f[clave];
    if (valor === null || valor === '') params.delete(clave);
    else params.set(clave, valor);
  }
  if (f.periodo === null || f.periodo === periodoImplicito(f)) params.delete('periodo');
  else params.set('periodo', f.periodo);
  return params;
}

/** Filtros del panel activos: tipos, categoría, método, cuenta y las fechas solo si son a mano. */
export function contarFiltrosPanel(f: Filtros): number {
  const fechas = f.periodo === null ? [f.desde, f.hasta] : [];
  return [...fechas, f.categoria, f.metodo, f.cuenta].filter((v) => v !== null).length + (f.tipos.length > 0 ? 1 : 0);
}

/**
 * Filtros listos para consultar: búsqueda limpia, tipos ordenados y el periodo resuelto en fechas
 * contra `hoy`. También es la clave estable de la caché de las consultas.
 */
export function normalizarFiltros(f: Filtros, hoy: string): Filtros {
  const rango =
    f.periodo === null ? { desde: f.desde, hasta: f.hasta } : (rangoDePeriodo(f.periodo, hoy) ?? { desde: null, hasta: null });
  return { ...f, q: limpiarBusqueda(f.q), tipos: normalizarTipos(f.tipos), ...rango };
}

/** El único tipo marcado, o null si hay cero o varios. */
export function tipoUnico(f: Pick<Filtros, 'tipos'>): TipoMovimiento | null {
  return f.tipos.length === 1 ? (f.tipos[0] ?? null) : null;
}
