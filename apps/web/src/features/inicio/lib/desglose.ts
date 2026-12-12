import type { Cuenta } from '@/shared/api/catalogos';
import { ordenarCuentas } from '@/shared/lib/cuentas';

/** Lo que el desglose necesita de una cuenta. `valor`: valor al cierre de la fecha (SQL), como texto. */
export type CuentaDesglose = Pick<
  Cuenta,
  | 'id'
  | 'nombre'
  | 'clave'
  | 'tipo'
  | 'entidad'
  | 'color'
  | 'emoji'
  | 'es_principal'
  | 'orden'
  | 'fecha_inicial'
  | 'fecha_cierre'
  | 'valor'
>;

/**
 * Cuentas que se ven en el desglose del patrimonio a `fecha` ('YYYY-MM-DD'), en su orden:
 * principal primero, luego por creación y el efectivo al final (`ordenarCuentas`). El valor viene de la base; aquí solo se filtra y ordena.
 * Fuera: las que aún no existían en `fecha` (`valor_cuenta` → NULL) y las cerradas en o antes de `fecha`.
 */
export function cuentasDelDesglose<T extends CuentaDesglose>(
  cuentas: readonly T[],
  fecha: string,
): (T & { valor: string })[] {
  return ordenarCuentas(
    cuentas.filter(
      (c): c is T & { valor: string } =>
        c.valor !== null && c.fecha_inicial <= fecha && (c.fecha_cierre === null || c.fecha_cierre > fecha),
    ),
  );
}

export interface SeleccionCuentas<T> {
  /** Las que se ven en la tarjeta «Cuentas y efectivo» de Inicio, en el orden de la entrada. */
  visibles: T[];
  /** Cuántas quedan fuera (se ven con «Ver todas las cuentas»). */
  ocultas: number;
}

/** El efectivo de la app: la cuenta con clave 'efectivo' o, si se renombró, la primera de tipo efectivo. */
function efectivoDe<T extends Pick<CuentaDesglose, 'clave' | 'tipo'>>(cuentas: readonly T[]): T | undefined {
  return cuentas.find((c) => c.clave === 'efectivo') ?? cuentas.find((c) => c.tipo === 'efectivo');
}

/**
 * Hasta `max` posiciones (6 por defecto) de la tarjeta «Cuentas y efectivo». Si hay Efectivo,
 * una de ellas es suya aunque por orden quedara fuera; el resto son las primeras en el orden de
 * entrada (ya ordenadas por `cuentasDelDesglose`), que se conserva. No muta la entrada.
 */
export function cuentasDeInicio<T extends Pick<CuentaDesglose, 'clave' | 'tipo'>>(
  cuentas: readonly T[],
  max = 6,
): SeleccionCuentas<T> {
  const limite = Math.max(0, max);
  if (cuentas.length <= limite) return { visibles: [...cuentas], ocultas: 0 };
  const efectivo = limite > 0 ? efectivoDe(cuentas) : undefined;
  const otras = cuentas.filter((c) => c !== efectivo).slice(0, efectivo === undefined ? limite : limite - 1);
  const elegidas = new Set<T>(efectivo === undefined ? otras : [...otras, efectivo]);
  const visibles = cuentas.filter((c) => elegidas.has(c));
  return { visibles, ocultas: cuentas.length - visibles.length };
}
