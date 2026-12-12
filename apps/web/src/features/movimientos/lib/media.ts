import { aCentimos, desdeCentimos } from '@/shared/lib/dinero';

/**
 * Media diaria de un importe en un tramo de `dias` días ('3900.00' en 30 días → '130.00'), en
 * céntimos enteros y redondeada al céntimo (mitades alejándose de cero, como `round` de
 * PostgreSQL): solo para mostrar. null si no hay días.
 */
export function mediaDiaria(importe: string, dias: number): string | null {
  if (!Number.isInteger(dias) || dias <= 0) return null;
  const c = aCentimos(importe);
  const d = BigInt(dias);
  const abs = c < 0n ? -c : c;
  let cociente = abs / d;
  if (2n * (abs % d) >= d) cociente += 1n;
  return desdeCentimos(c < 0n ? -cociente : cociente);
}
