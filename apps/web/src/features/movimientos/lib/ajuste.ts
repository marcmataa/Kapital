import type { ErrorApi } from '@/app/api';
import type { ClaveDe } from '@/shared/i18n';
import { IMPORTE_MAXIMO, aCentimos, compararImportes, parsearImporteLocal } from '@/shared/lib/dinero';

/**
 * Saldo real escrito por el usuario («¿Cuánto tienes ahora en BBVA?») → 'dddd.dd' con signo
 * ('-20.00' en un descubierto), leído con el idioma activo. Al contrario que un importe, aquí el
 * signo importa: se lee aparte y el resto con `parsearImporteLocal`. null si no se puede leer o
 * no cabe en numeric(12,2). La diferencia con la app NO se calcula aquí: la calcula la base.
 */
export function leerSaldoReal(texto: string, locale: string): string | null {
  const limpio = texto.trim();
  const negativo = limpio.startsWith('-') || limpio.startsWith('−');
  const resto = negativo ? limpio.slice(1) : limpio;
  if (/[-−]/.test(resto)) return null;
  const valor = parsearImporteLocal(resto, locale);
  if (valor === null || compararImportes(valor, IMPORTE_MAXIMO) > 0) return null;
  return negativo && aCentimos(valor) !== 0n ? `-${valor}` : valor;
}

type ClaveAjuste = Extract<ClaveDe<'movimientos'>, `ajuste.error.${string}` | 'error.red' | 'error.generico'>;

const CLAVES: Record<string, ClaveAjuste> = {
  cuenta_no_valida: 'ajuste.error.cuenta',
  cuenta_cerrada: 'ajuste.error.cuentaCerrada',
  cuenta_inversion: 'ajuste.error.inversion',
  fecha_no_valida: 'ajuste.error.fecha',
  saldo_no_valido: 'ajuste.error.saldo',
  nota_obligatoria: 'ajuste.error.nota',
  tipo_saldo_no_valido: 'ajuste.error.tipoSaldo',
};

/** Errores de calcular_ajuste / crear_ajuste (22023 + código en el mensaje) → clave de texto. */
export function claveErrorAjuste(error: unknown): ClaveAjuste {
  if (typeof error === 'object' && error !== null && 'codigo' in error) {
    const e = error as ErrorApi;
    if (e.codigo === 'red') return 'error.red';
    if (e.mensaje !== undefined && e.mensaje in CLAVES) return CLAVES[e.mensaje] ?? 'error.generico';
  }
  return 'error.generico';
}

/** Naturaleza de lo que se declara en un pasivo (p_tipo_saldo de calcular_ajuste / crear_ajuste). */
export type TipoSaldoPasivo = 'deuda' | 'a_favor';

/**
 * Importe declarado en un pasivo («¿Cuánto debes ahora en la tarjeta?»): sin signo, porque si
 * debes o tienes saldo a favor lo dice la opción elegida y no el «-» (S3-01). Un «-52,51»
 * copiado del banco se lee como 52,51. 'dddd.dd' o null, como `leerSaldoReal`.
 */
export function leerImportePasivo(texto: string, locale: string): string | null {
  const valor = leerSaldoReal(texto, locale);
  return valor === null ? null : valor.replace(/^-/, '');
}

/**
 * Valor de un pasivo ('-52.51' = debes 52,51; '52.51' = 52,51 a favor) → cómo se dice y el
 * importe sin signo. Solo mira el signo (en céntimos enteros); no opera con el importe.
 */
export function estadoPasivo(valor: string): { estado: 'debes' | 'aFavor' | 'cero'; importe: string } {
  const c = aCentimos(valor);
  const importe = valor.trim().replace(/^-/, '');
  if (c < 0n) return { estado: 'debes', importe };
  if (c > 0n) return { estado: 'aFavor', importe };
  return { estado: 'cero', importe };
}
