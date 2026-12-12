import { aCentimos, desdeCentimos, porcentajeDe } from '@/shared/lib/dinero';

export interface FilaGastoCategoria {
  categoria_id: string;
  nombre: string;
  color: string;
  /** Gasto neto de la categoría (gasto_por_categoria), 'd.dd'; puede ser negativo. */
  gasto: string;
}

export interface PorcionCategoria {
  /** id de la categoría, u 'otros' para el resto agrupado. */
  id: string;
  /** null en «Otros»: la UI pone el texto traducido. */
  nombre: string | null;
  color: string | null;
  importe: string;
  /** Céntimos: solo para dibujar el anillo (fracción del total), nunca para mostrar dinero. */
  centimos: bigint;
  /** % sobre la suma de las categorías con gasto positivo, 4 decimales; null si no hay base. */
  porcentaje: string | null;
}

/**
 * Porciones del gráfico circular de gasto por categoría (reglas, sección 8):
 * - Solo entran las categorías con gasto positivo; el % es sobre su suma, así que suman 100 %.
 * - De mayor a menor; a partir de `maximo` porciones, las más pequeñas se agrupan en «Otros».
 * Las cifras de cada categoría vienen de SQL; aquí solo se agrupan en céntimos enteros.
 */
export function repartirGastoCategorias(filas: readonly FilaGastoCategoria[], maximo = 4): PorcionCategoria[] {
  const positivas = filas
    .map((f) => ({ ...f, c: aCentimos(f.gasto) }))
    .filter((f) => f.c > 0n)
    .sort((a, b) => (a.c === b.c ? a.nombre.localeCompare(b.nombre) : a.c > b.c ? -1 : 1));
  const total = positivas.reduce((s, f) => s + f.c, 0n);
  const porcion = (id: string, nombre: string | null, color: string | null, c: bigint): PorcionCategoria => ({
    id,
    nombre,
    color,
    importe: desdeCentimos(c),
    centimos: c,
    porcentaje: porcentajeDe(c, total),
  });
  if (positivas.length <= maximo) return positivas.map((f) => porcion(f.categoria_id, f.nombre, f.color, f.c));
  const principales = positivas.slice(0, maximo - 1);
  const resto = positivas.slice(maximo - 1).reduce((s, f) => s + f.c, 0n);
  return [...principales.map((f) => porcion(f.categoria_id, f.nombre, f.color, f.c)), porcion('otros', null, null, resto)];
}
