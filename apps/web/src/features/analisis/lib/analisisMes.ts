import { aCentimos, compararImportes, desdeCentimos } from '@/shared/lib/dinero';
import { inicioDeMes, sumarMeses } from '@/shared/lib/fechas';
import type { ComparativaCategoria, ObjetivoAnalisis, PropuestaPlan } from '../schemas/esquemas';

/*
 * Cálculos de la página Análisis (v3). Todo con importes en texto y céntimos en bigint: las cifras
 * salen del snapshot del análisis (gasto neto, sección 3 de las reglas) o de la base, nunca de la IA.
 */

/** Mes anterior y siguiente del selector: de la primera cuenta al último mes cerrado. */
export function vecinosMes(mes: string, hoy: string, inicioDatos: string | null): { anterior: string | null; siguiente: string | null } {
  const ultimoCerrado = sumarMeses(inicioDeMes(hoy), -1);
  const anterior = sumarMeses(mes, -1);
  const siguiente = sumarMeses(mes, 1);
  return {
    anterior: inicioDatos !== null && anterior >= inicioDeMes(inicioDatos) ? anterior : null,
    siguiente: siguiente <= ultimoCerrado ? siguiente : null,
  };
}

/** Último mes cerrado: su análisis es el que edita el plan del mes en curso. */
export function mesDelPlanActual(hoy: string): string {
  return sumarMeses(inicioDeMes(hoy), -1);
}

/**
 * Estado del plan que sale del análisis de `mes` (el plan es para el mes siguiente): editable si
 * ese mes siguiente es el mes en curso; terminado si ya pasó.
 */
export function estadoPlan(mes: string, hoy: string): 'editable' | 'terminado' {
  return mes === mesDelPlanActual(hoy) ? 'editable' : 'terminado';
}

/** ¿El gasto neto de hoy difiere del guardado en el análisis? (sin dato de hoy: no). */
export function gastoCambiado(guardado: string, actual: string | null | undefined): boolean {
  return actual !== null && actual !== undefined && compararImportes(guardado, actual) !== 0;
}

/** Porcentaje (1 decimal) de `parte` sobre `total`, entre 0 y 100. Solo para anchos y altos. */
function proporcion(parte: bigint, total: bigint): number {
  if (total <= 0n || parte <= 0n) return 0;
  if (parte >= total) return 100;
  return Number((parte * 1000n) / total) / 10;
}

/**
 * Barras «Ingresos» y «Gastos» del resultado, con la misma escala (el mayor de los dos). `comun`:
 * la parte que comparten (neutra); `sobrante`: lo que quedó, al final de la de ingresos;
 * `exceso`: lo gastado de más, al final de la de gastos. Uno de los dos es siempre 0. Un gasto neto
 * negativo (más devoluciones que gastos) cuenta como 0.
 */
export function barraResultado(ingresos: string, gastosNetos: string): { comun: number; sobrante: number; exceso: number } {
  const i = aCentimos(ingresos) > 0n ? aCentimos(ingresos) : 0n;
  const g = aCentimos(gastosNetos) > 0n ? aCentimos(gastosNetos) : 0n;
  const escala = i > g ? i : g;
  if (escala === 0n) return { comun: 0, sobrante: 0, exceso: 0 };
  const comun = proporcion(i < g ? i : g, escala);
  const resto = Math.round((100 - comun) * 10) / 10;
  return { comun, sobrante: i > g ? resto : 0, exceso: g > i ? resto : 0 };
}

/** Diferencia de balance con el mes anterior ('626.00', '-47.10'); null si no hay mes anterior. */
export function diferenciaBalance(actual: string, anterior: string | null): string | null {
  return anterior === null ? null : desdeCentimos(aCentimos(actual) - aCentimos(anterior));
}

export interface BarraMes {
  mes: string;
  balance: string;
  /** Alto (0–100) relativo al mayor balance en valor absoluto. */
  alto: number;
  negativo: boolean;
}

/** Barras del gráfico «Balance mes a mes», con la escala del mayor valor absoluto. */
export function barrasBalance(meses: readonly { mes: string; balance: string }[]): BarraMes[] {
  const abs = (v: string) => {
    const c = aCentimos(v);
    return c < 0n ? -c : c;
  };
  const max = meses.reduce((m, x) => (abs(x.balance) > m ? abs(x.balance) : m), 0n);
  return meses.map((x) => ({ ...x, alto: proporcion(abs(x.balance), max), negativo: aCentimos(x.balance) < 0n }));
}

export interface CambioCategoria extends ComparativaCategoria {
  /** Largo de la barra divergente (0–100 de media barra), relativo a la mayor variación. */
  largo: number;
  /** true si se gastó menos que el mes anterior. */
  menos: boolean;
}

/** Las `n` categorías con mayor variación absoluta (SQL ya las ordena así), sin las que no cambian. */
export function cambiosPrincipales(comparativa: readonly ComparativaCategoria[], n = 4): CambioCategoria[] {
  const conCambio = comparativa.filter((c) => aCentimos(c.diferencia) !== 0n).slice(0, n);
  const abs = (c: ComparativaCategoria) => {
    const d = aCentimos(c.diferencia);
    return d < 0n ? -d : d;
  };
  const max = conCambio.reduce((m, c) => (abs(c) > m ? abs(c) : m), 0n);
  return conCambio.map((c) => ({ ...c, largo: proporcion(abs(c), max), menos: aCentimos(c.diferencia) < 0n }));
}

export type EstadoObjetivoMes = 'cumplido' | 'superado' | 'no_alcanzado';

/** Límite: cumplido si no se pasó del importe. Ahorro: cumplido si el balance llegó al importe. */
export function estadoObjetivoMes(o: Pick<ObjetivoAnalisis, 'tipo' | 'importe' | 'actual'>): EstadoObjetivoMes | null {
  if (o.actual === null) return null;
  if (o.tipo === 'limite_categoria') return compararImportes(o.actual, o.importe) <= 0 ? 'cumplido' : 'superado';
  if (o.tipo === 'ahorro_mensual') return compararImportes(o.actual, o.importe) >= 0 ? 'cumplido' : 'no_alcanzado';
  return null;
}

/** Paso del − / + del plan: 5 € (a múltiplos de 5, como los límites de la IA), nunca por debajo de 5 €. */
export const PASO_PLAN = 500n;

export function ajustarImporte(importe: string, sentido: 1 | -1): string {
  const c = aCentimos(importe);
  const resto = c % PASO_PLAN;
  let nuevo: bigint;
  if (sentido === 1) nuevo = c - resto + PASO_PLAN;
  else nuevo = resto === 0n ? c - PASO_PLAN : c - resto;
  return desdeCentimos(nuevo < PASO_PLAN ? (c < PASO_PLAN ? c : PASO_PLAN) : nuevo);
}

export interface ObjetivoActivo {
  id: string;
  tipo: string;
  categoria_id: string | null;
  importe: string;
  mes_plan?: string | null;
}

export interface ItemPlan {
  tipo: PropuestaPlan['tipo'];
  /** Nombre de la categoría en la base (null en el ahorro). */
  categoria: string | null;
  /** Id de la categoría; null en el ahorro o si ya no existe. */
  categoriaId: string | null;
  /** Importe propuesto por la IA (o el aceptado, si no está en la propuesta). */
  propuesto: string;
  /** Objetivo activo del mismo tipo y categoría: se actualiza en lugar de duplicarlo. */
  existente: ObjetivoActivo | null;
  /** true si ese objetivo se aceptó para `mesPlan`. */
  aceptado: boolean;
  /**
   * 'ia': propuesta del análisis; 'propio': añadido por el usuario a este plan; 'existente': el
   * objetivo de ahorro activo, que entra en el plan del mes en curso aunque no se aceptara aquí.
   */
  origen: 'ia' | 'propio' | 'existente';
}

/**
 * Tarjetas del plan: las propuestas del análisis, cada una con su objetivo activo (si lo hay), y
 * después los objetivos ya aceptados para ese mes que la propuesta actual no incluye (regenerar
 * no cambia lo aceptado). Con `conAhorroActivo` (plan del mes en curso), el objetivo de ahorro
 * activo entra también si no está ya: nunca dos de ahorro.
 */
export function itemsPlan(
  propuestas: readonly PropuestaPlan[],
  objetivos: readonly ObjetivoActivo[],
  mesPlan: string,
  idCategoria: (nombre: string) => string | null,
  nombreDeId: (id: string) => string | null,
  { conAhorroActivo = false }: { conAhorroActivo?: boolean } = {},
): ItemPlan[] {
  const mismo = (o: ObjetivoActivo, tipo: string, categoriaId: string | null) =>
    o.tipo === tipo && (tipo === 'ahorro_mensual' || o.categoria_id === categoriaId);
  const usados = new Set<string>();
  const items: ItemPlan[] = propuestas.map((p) => {
    const categoriaId = p.categoria === null ? null : idCategoria(p.categoria);
    const existente =
      p.tipo === 'limite_categoria' && categoriaId === null ? null : (objetivos.find((o) => mismo(o, p.tipo, categoriaId)) ?? null);
    if (existente) usados.add(existente.id);
    return {
      tipo: p.tipo,
      categoria: p.categoria,
      categoriaId,
      propuesto: existente?.mes_plan === mesPlan ? existente.importe : p.importe,
      existente,
      aceptado: existente?.mes_plan === mesPlan,
      origen: 'ia' as const,
    };
  });
  for (const o of objetivos) {
    if (o.mes_plan !== mesPlan || usados.has(o.id)) continue;
    if (o.tipo !== 'limite_categoria' && o.tipo !== 'ahorro_mensual') continue;
    items.push({
      tipo: o.tipo,
      categoria: o.categoria_id === null ? null : nombreDeId(o.categoria_id),
      categoriaId: o.categoria_id,
      propuesto: o.importe,
      existente: o,
      aceptado: true,
      origen: 'propio',
    });
  }
  const ahorro = objetivos.find((o) => o.tipo === 'ahorro_mensual');
  if (conAhorroActivo && ahorro !== undefined && !items.some((i) => i.tipo === 'ahorro_mensual')) {
    items.push({
      tipo: 'ahorro_mensual',
      categoria: null,
      categoriaId: null,
      propuesto: ahorro.importe,
      existente: ahorro,
      aceptado: true,
      origen: 'existente',
    });
  }
  return items;
}

/** Objetivos aceptados desde el plan para el mes en curso (bloque de Inicio). */
export function aceptadosDelMes<T extends { objetivo_id: string }>(
  progreso: readonly T[],
  objetivos: readonly ObjetivoActivo[],
  mesActual: string,
): T[] {
  const ids = new Set(objetivos.filter((o) => o.mes_plan === mesActual).map((o) => o.id));
  return progreso.filter((p) => ids.has(p.objetivo_id));
}
