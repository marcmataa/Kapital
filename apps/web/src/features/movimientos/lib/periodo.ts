import { componerFecha, diasDelMes, partesDe, sumarDias, sumarMeses } from '@/shared/lib/fechas';
import { tramoConDatos, type Rango } from '@/shared/lib/periodos';

/**
 * Periodos rápidos de la lista de movimientos (selector «Últimos 30 días ▾»). Se resuelven contra
 * hoy al leer la URL: un enlace guardado con «Últimos 30 días» sigue siendo los 30 días hasta el
 * día en que se abre. «Todo» es el historial entero (lo usan los enlaces de otras pantallas).
 */
export const PERIODOS = ['7d', '30d', '3m', 'anio', 'todo'] as const;
export type Periodo = (typeof PERIODOS)[number];

/** Periodo por defecto al entrar en la lista. */
export const PERIODO_POR_DEFECTO: Periodo = '30d';

export function esPeriodo(v: unknown): v is Periodo {
  return typeof v === 'string' && (PERIODOS as readonly string[]).includes(v);
}

/** Día de `fecha` llevado al mes `n` meses antes/después, ajustado al último día si no existe. */
function mismoDiaDesplazado(fecha: string, n: number): string {
  const { dia } = partesDe(fecha);
  const destino = partesDe(sumarMeses(fecha, n));
  return componerFecha({ ...destino, dia: Math.min(dia, diasDelMes(destino.anio, destino.mes)) });
}

/**
 * Tramo del periodo y el tramo anterior con el que se compara (reglas, sección 8: periodos de la
 * misma longitud y del mismo tipo).
 *
 * - Últimos 7 / 30 días: hoy y los 6 / 29 días anteriores, contra los 7 / 30 días de justo antes.
 * - Últimos 3 meses: desde el día siguiente al mismo día de hace 3 meses hasta hoy (12/09 → 12/12
 *   es del 13/09 al 12/12), contra los 3 meses anteriores, con el día ajustado al último del mes
 *   si no existe (como la regla d' de la sección 7).
 * - Este año: del 1 de enero a hoy, contra el año anterior hasta el mismo día (interanual).
 * - Todo: no tiene tramo ni anterior.
 */
function tramos(periodo: Periodo, hoy: string): { actual: Rango; anterior: Rango } | null {
  const dias = (n: number) => ({
    actual: { desde: sumarDias(hoy, -(n - 1)), hasta: hoy },
    anterior: { desde: sumarDias(hoy, -(2 * n - 1)), hasta: sumarDias(hoy, -n) },
  });
  switch (periodo) {
    case '7d':
      return dias(7);
    case '30d':
      return dias(30);
    case '3m': {
      const corte = mismoDiaDesplazado(hoy, -3);
      return {
        actual: { desde: sumarDias(corte, 1), hasta: hoy },
        anterior: { desde: sumarDias(mismoDiaDesplazado(hoy, -6), 1), hasta: corte },
      };
    }
    case 'anio': {
      const enero = componerFecha({ anio: partesDe(hoy).anio, mes: 1, dia: 1 });
      return {
        actual: { desde: enero, hasta: hoy },
        anterior: { desde: sumarMeses(enero, -12), hasta: mismoDiaDesplazado(hoy, -12) },
      };
    }
    case 'todo':
      return null;
  }
}

/** Fechas del periodo; null en «Todo» (sin límite). */
export function rangoDePeriodo(periodo: Periodo, hoy: string): Rango | null {
  return tramos(periodo, hoy)?.actual ?? null;
}

/**
 * Tramo del periodo anterior; null si no hay comparación: «Todo», o el tramo anterior empieza
 * antes del primer día con datos (sería parcial y el porcentaje, engañoso; sección 8).
 */
export function rangoAnterior(periodo: Periodo, hoy: string, inicioDatos: string | null): Rango | null {
  const anterior = tramos(periodo, hoy)?.anterior ?? null;
  return anterior !== null && tramoConDatos(anterior.desde, inicioDatos) ? anterior : null;
}

/**
 * Tramo con el que se calcula el resumen del panel: el del periodo, o las fechas elegidas a mano.
 * Sin fecha de inicio se toma el primer día con datos, y sin fecha final, hoy. null si no hay
 * datos (ninguna cuenta) o el tramo queda vacío.
 */
export function tramoResumen(
  f: { desde: string | null; hasta: string | null },
  hoy: string,
  inicioDatos: string | null,
): Rango | null {
  const desde = f.desde ?? inicioDatos;
  const hasta = f.hasta ?? hoy;
  if (desde === null || desde > hasta) return null;
  return { desde, hasta };
}
