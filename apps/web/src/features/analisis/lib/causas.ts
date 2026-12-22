/**
 * Causa de cada cambio de «Qué cambió», decidida en código (misma regla que la Edge Function,
 * supabase/functions/_shared/analisis/movimientos.ts). La IA solo puede redactarla:
 *   · sube: el mayor gasto del mes analizado, si explica al menos el 50 % de la subida;
 *   · baja: el mayor gasto del mes anterior, si no se repite este mes y explica al menos el 50 %
 *     de la bajada;
 *   · si no, no hay causa: «De X € a Y €, con N compras frente a M».
 * Se aplica también a los análisis ya guardados: su frase solo se muestra si nombra esa causa.
 */
import { aCentimos } from '@/shared/lib/dinero';

export const MAX_DESCRIPCION = 40;

/** Palabras vacías que ninguna frase de «Qué cambió» puede usar. */
const PALABRAS_VACIAS = /notabl|considerabl|significativ|significant/iu;

export interface GastoMes {
  categoria_id: string | null;
  concepto: string;
  comercio: string | null;
  importe: string;
  fecha: string;
}

export interface Causa {
  sentido: 'sube' | 'baja';
  descripcion: string;
  importe: string;
}

export interface CausaCategoria {
  causa: Causa | null;
  /** Compras (gastos) del mes analizado y del anterior. */
  compras: number;
  comprasAnterior: number;
}

export const descripcionDe = (g: Pick<GastoMes, 'concepto' | 'comercio'>) =>
  (g.comercio?.trim() || g.concepto.trim()).slice(0, MAX_DESCRIPCION).trim();

const normal = (s: string) => s.trim().toLocaleLowerCase('es');

function mayor(lista: readonly GastoMes[]): GastoMes | null {
  return lista.reduce<GastoMes | null>((m, g) => (m === null || aCentimos(g.importe) > aCentimos(m.importe) ? g : m), null);
}

/** Causa de una categoría; `diferencia` = gasto neto del mes − el del anterior. */
export function causaCategoria(diferencia: string, mes: string, gastos: readonly GastoMes[]): CausaCategoria {
  const actual = gastos.filter((g) => g.fecha >= mes);
  const anterior = gastos.filter((g) => g.fecha < mes);
  const d = aCentimos(diferencia);
  let causa: Causa | null = null;
  if (d > 0n) {
    const m = mayor(actual);
    if (m !== null && descripcionDe(m) !== '' && aCentimos(m.importe) * 2n >= d) {
      causa = { sentido: 'sube', descripcion: descripcionDe(m), importe: m.importe };
    }
  } else if (d < 0n) {
    const m = mayor(anterior);
    const repetido = m !== null && actual.some((a) => normal(descripcionDe(a)) === normal(descripcionDe(m)));
    if (m !== null && descripcionDe(m) !== '' && !repetido && aCentimos(m.importe) * 2n >= -d) {
      causa = { sentido: 'baja', descripcion: descripcionDe(m), importe: m.importe };
    }
  }
  return { causa, compras: actual.length, comprasAnterior: anterior.length };
}

function escapar(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * La frase de la IA vale solo para una subida, si nombra la causa (palabra entera) y no usa
 * palabras vacías. Las bajadas las redacta siempre la app: las frases guardadas las atribuían a
 * un gasto («Ha bajado por un gasto en…») como si fuera del mes analizado.
 */
export function fraseValida(frase: string, causa: Causa | null): boolean {
  if (causa?.sentido !== 'sube' || PALABRAS_VACIAS.test(frase)) return false;
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escapar(normal(causa.descripcion))}($|[^\\p{L}\\p{N}])`, 'u').test(normal(frase));
}
