import { componerFecha, diasDelMes, finDeMes, partesDe, sumarMeses } from '@/shared/lib/fechas';
import { tramoConDatos, type Rango } from '@/shared/lib/periodos';

/**
 * Periodos rápidos de la lista de movimientos (selector «Este mes ▾»). Son meses naturales, como
 * el resto de la app (Inicio, Estadísticas, objetivos), y se resuelven contra hoy al leer la URL:
 * un enlace guardado con «Este mes» sigue siendo el mes en curso al abrirlo otro día.
 */
export const PERIODOS = ['mes', 'mes_pasado', '3m', '6m', 'anio', 'todo'] as const;
export type Periodo = (typeof PERIODOS)[number];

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
 * Tramo del periodo y el mismo tramo del periodo anterior (reglas, secciones 7 y 8: misma
 * longitud y mismo tipo; en un tramo en curso, del día 1 al día d' = min(d, último día del mes)).
 *
 * - Este mes: del 1 a hoy, contra el mes anterior del 1 a d'.
 * - Mes pasado: mes completo contra mes completo.
 * - Últimos 3 / 6 meses: los n meses naturales hasta hoy, contra los n anteriores hasta d'.
 * - Este año: del 1 de enero a hoy, contra el año anterior hasta el mismo día (interanual).
 * - Todo: no tiene tramo ni anterior.
 */
function tramos(periodo: Periodo, hoy: string): { actual: Rango; anterior: Rango } | null {
  const meses = (n: number) => ({
    actual: { desde: sumarMeses(hoy, -(n - 1)), hasta: hoy },
    anterior: { desde: sumarMeses(hoy, -(2 * n - 1)), hasta: mismoDiaDesplazado(hoy, -n) },
  });
  switch (periodo) {
    case 'mes':
      return meses(1);
    case '3m':
      return meses(3);
    case '6m':
      return meses(6);
    case 'mes_pasado': {
      const pasado = sumarMeses(hoy, -1);
      const antes = sumarMeses(hoy, -2);
      return { actual: { desde: pasado, hasta: finDeMes(pasado) }, anterior: { desde: antes, hasta: finDeMes(antes) } };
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
 * Mismo tramo del periodo anterior; null si no hay comparación: «Todo», o el tramo anterior
 * empieza antes del primer día con datos (sería parcial y el porcentaje, engañoso; sección 8).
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
