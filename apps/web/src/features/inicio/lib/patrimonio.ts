import { finDeMes, inicioDeMes, mismoDiaMesAnterior, sumarMeses } from '@/shared/lib/fechas';
import { restarImportes } from './calculos';

/*
 * Tarjeta de patrimonio de Inicio (reglas, sección 7, «Tarjeta de patrimonio de Inicio»):
 * - Mes en curso: patrimonio(hoy) frente a patrimonio(d'), d' = min(día de hoy, último día del
 *   mes anterior).
 * - Mes cerrado: el cierre del mes frente al cierre del mes anterior: septiembre 2026 =
 *   Patrimonio(30/09) − Patrimonio(31/08). Coincide con la variación patrimonial de la sección 5
 *   salvo que se abran cuentas en el mes: la variación suma su saldo inicial a la base y esta
 *   tarjeta (cierre frente a cierre) lo cuenta como subida.
 * - Si falta el valor de la fecha o el de la base: sin comparación, y la fecha base no se cita.
 * La regla d' sigue rigiendo los puntos diarios del gráfico (GraficoCapital), no esta tarjeta.
 */

export interface FechasPatrimonio {
  /** Fecha de la cifra: hoy (mes en curso) o el último día del mes cerrado. */
  fecha: string;
  /** Fecha con la que se compara. */
  base: string;
  enCurso: boolean;
}

/** Qué dos fechas compara la tarjeta de patrimonio para el mes `mes` (cualquier día) visto el día `hoy`. */
export function fechasPatrimonio(mes: string, hoy: string): FechasPatrimonio {
  const enCurso = inicioDeMes(mes) === inicioDeMes(hoy);
  if (enCurso) return { fecha: hoy, base: mismoDiaMesAnterior(hoy), enCurso };
  return { fecha: finDeMes(mes), base: finDeMes(sumarMeses(mes, -1)), enCurso };
}

export interface ComparacionPatrimonio extends FechasPatrimonio {
  /** Patrimonio a `fecha` (null si la serie no tiene ese día). */
  actual: string | null;
  /** Patrimonio a `base` (null si no hay dato: p. ej. antes del primer día con datos). */
  anterior: string | null;
  /** actual − anterior, exacta; null si falta cualquiera de los dos (sin comparación). */
  diferencia: string | null;
}

interface Punto {
  fecha: string;
  patrimonio: string;
}

/**
 * Lee de las series (SQL) el patrimonio de las dos fechas y su diferencia exacta en céntimos.
 * `serieAnterior` es la serie del mes anterior completo, que contiene la base en los dos casos.
 */
export function compararPatrimonio(
  mes: string,
  hoy: string,
  serie: readonly Punto[] | undefined,
  serieAnterior: readonly Punto[] | undefined,
): ComparacionPatrimonio {
  const fechas = fechasPatrimonio(mes, hoy);
  const actual = serie?.find((p) => p.fecha === fechas.fecha)?.patrimonio ?? null;
  const anterior = serieAnterior?.find((p) => p.fecha === fechas.base)?.patrimonio ?? null;
  const diferencia = actual !== null && anterior !== null ? restarImportes(actual, anterior) : null;
  return { ...fechas, actual, anterior, diferencia };
}
