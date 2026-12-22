// Mayores gastos de las categorías de «Qué cambió» (mes analizado y anterior), para que la IA
// cite una causa concreta. Lógica pura: la consulta vive en analisis-mensual/index.ts.
import { MAX_DESCRIPCION_MOVIMIENTO, type MovimientoCambio } from './esquemas.ts';

/** Gastos por categoría y mes que se pasan a la IA. */
export const MOVIMIENTOS_POR_CATEGORIA = 2;

/** '2026-11-01' → inicio del mes anterior y del siguiente ('2026-10-01', '2026-12-01'). */
export function rangoMeses(mes: string): { desde: string; hasta: string } {
  const [a = 0, m = 1] = mes.split('-').map(Number);
  const fecha = (anio: number, mesBase1: number) => {
    const d = new Date(Date.UTC(anio, mesBase1 - 1, 1));
    return d.toISOString().slice(0, 10);
  };
  return { desde: fecha(a, m - 1), hasta: fecha(a, m + 1) };
}

export interface FilaGasto {
  categoria_id: string | null;
  concepto: string;
  comercio: string | null;
  importe: string;
  fecha: string;
}

/**
 * Filas ya ordenadas por importe descendente → los 2 mayores de cada categoría y mes. La
 * descripción es el comercio (o el concepto), recortada.
 */
export function agruparMovimientos(
  filas: readonly FilaGasto[],
  nombrePorId: ReadonlyMap<string, string>,
  mes: string,
): MovimientoCambio[] {
  const cuenta = new Map<string, number>();
  const salida: MovimientoCambio[] = [];
  for (const f of filas) {
    const categoria = f.categoria_id === null ? undefined : nombrePorId.get(f.categoria_id);
    if (categoria === undefined) continue;
    const cual = f.fecha >= mes ? 'actual' : 'anterior';
    const k = `${categoria}|${cual}`;
    const n = cuenta.get(k) ?? 0;
    if (n >= MOVIMIENTOS_POR_CATEGORIA) continue;
    const descripcion = (f.comercio?.trim() || f.concepto.trim()).slice(0, MAX_DESCRIPCION_MOVIMIENTO).trim();
    if (descripcion === '') continue;
    cuenta.set(k, n + 1);
    salida.push({ categoria, mes: cual, descripcion, importe: f.importe, fecha: f.fecha });
  }
  return salida;
}
