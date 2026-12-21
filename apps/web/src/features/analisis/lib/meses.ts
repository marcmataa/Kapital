import { inicioDeMes, sumarMeses } from '@/shared/lib/fechas';

/** Cuántos meses cerrados hacia atrás se pueden generar (igual que la Edge Function). */
export const MESES_ATRAS_PERMITIDOS = 12;

/** ¿Se puede pedir la primera generación de `mes`? (cerrado, ≤ 12 meses atrás, con datos). */
export function esGenerable(mes: string, hoy: string, inicioDatos: string | null): boolean {
  const mesActual = inicioDeMes(hoy);
  return (
    inicioDatos !== null &&
    mes < mesActual &&
    mes >= sumarMeses(mesActual, -MESES_ATRAS_PERMITIDOS) &&
    mes >= inicioDeMes(inicioDatos)
  );
}

/** Parámetro de ruta 'YYYY-MM' → 'YYYY-MM-01'; null si no es válido. */
export function mesDeRuta(parametro: string | undefined): string | null {
  if (parametro === undefined || !/^\d{4}-(0[1-9]|1[0-2])$/.test(parametro)) return null;
  return `${parametro}-01`;
}

/** 'YYYY-MM-01' → 'YYYY-MM' para la ruta /analisis/:mes. */
export function rutaDeMes(mes: string): string {
  return `/analisis/${mes.slice(0, 7)}`;
}

/** Mínima fecha de inicio de las cuentas, o null si no hay. */
export function inicioDeDatos(cuentas: readonly { fecha_inicial: string }[]): string | null {
  let min: string | null = null;
  for (const c of cuentas) if (min === null || c.fecha_inicial < min) min = c.fecha_inicial;
  return min;
}

/** Día 1 del último mes cerrado ('YYYY-MM-01'): el anterior al mes de `hoy`. */
export function ultimoMesCerrado(hoy: string): string {
  return sumarMeses(inicioDeMes(hoy), -1);
}
