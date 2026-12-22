// Causa concreta de cada cambio de «Qué cambió», decidida en código (la IA solo la redacta).
// Misma regla que la web (apps/web/src/features/analisis/lib/causas.ts):
//   · sube: el mayor gasto del mes analizado, si explica al menos el 50 % de la subida;
//   · baja: el mayor gasto del mes anterior, si explica al menos el 50 % de la bajada y no se
//     repite en el mes analizado;
//   · si no, no hay causa (la app muestra «De X € a Y €, con N compras frente a M»).
// Lógica pura: la consulta vive en analisis-mensual/index.ts.
import { MAX_DESCRIPCION_MOVIMIENTO, type CausaCambio } from './esquemas.ts';

/** '2026-11-01' → inicio del mes anterior y del siguiente ('2026-10-01', '2026-12-01'). */
export function rangoMeses(mes: string): { desde: string; hasta: string } {
  const [a = 0, m = 1] = mes.split('-').map(Number);
  const fecha = (anio: number, mesBase1: number) => new Date(Date.UTC(anio, mesBase1 - 1, 1)).toISOString().slice(0, 10);
  return { desde: fecha(a, m - 1), hasta: fecha(a, m + 1) };
}

export interface FilaGasto {
  categoria_id: string | null;
  concepto: string;
  comercio: string | null;
  importe: string;
  fecha: string;
}

/** Comercio o, si no hay, concepto; recortado. */
export const descripcionDe = (f: { concepto: string; comercio: string | null }) =>
  (f.comercio?.trim() || f.concepto.trim()).slice(0, MAX_DESCRIPCION_MOVIMIENTO).trim();

function centimos(valor: string): bigint {
  const negativo = valor.startsWith('-');
  const [entera = '0', fraccion = ''] = valor.replace('-', '').split('.');
  const c = BigInt(entera) * 100n + BigInt(fraccion.slice(0, 2).padEnd(2, '0'));
  return negativo ? -c : c;
}

const normal = (s: string) => s.trim().toLocaleLowerCase('es');

/**
 * Causa de un cambio de categoría. `diferencia` = gasto neto del mes − el del anterior;
 * `actual` y `anterior`: gastos (brutos) de la categoría en cada mes.
 */
export function causaCambio(
  diferencia: string,
  actual: readonly { descripcion: string; importe: string }[],
  anterior: readonly { descripcion: string; importe: string }[],
): Omit<CausaCambio, 'categoria'> | null {
  const d = centimos(diferencia);
  const mayor = (lista: readonly { descripcion: string; importe: string }[]) =>
    lista.reduce<{ descripcion: string; importe: string } | null>(
      (m, x) => (m === null || centimos(x.importe) > centimos(m.importe) ? x : m),
      null,
    );
  if (d > 0n) {
    const m = mayor(actual);
    if (m !== null && m.descripcion !== '' && centimos(m.importe) * 2n >= d) {
      return { sentido: 'sube', descripcion: m.descripcion, importe: m.importe };
    }
  } else if (d < 0n) {
    const m = mayor(anterior);
    const repetido = m !== null && actual.some((a) => normal(a.descripcion) === normal(m.descripcion));
    if (m !== null && m.descripcion !== '' && !repetido && centimos(m.importe) * 2n >= -d) {
      return { sentido: 'baja', descripcion: m.descripcion, importe: m.importe };
    }
  }
  return null;
}

/** Causas de las categorías comentadas, a partir de todos sus gastos de los dos meses. */
export function causasCambios(
  filas: readonly FilaGasto[],
  categorias: readonly { id: string; nombre: string; diferencia: string }[],
  mes: string,
): CausaCambio[] {
  const salida: CausaCambio[] = [];
  for (const c of categorias) {
    const propias = filas.filter((f) => f.categoria_id === c.id);
    const aLista = (fs: FilaGasto[]) => fs.map((f) => ({ descripcion: descripcionDe(f), importe: f.importe }));
    const causa = causaCambio(
      c.diferencia,
      aLista(propias.filter((f) => f.fecha >= mes)),
      aLista(propias.filter((f) => f.fecha < mes)),
    );
    if (causa !== null) salida.push({ categoria: c.nombre, ...causa });
  }
  return salida;
}
