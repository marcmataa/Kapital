import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import { cx } from '@/shared/lib/cx';
import type { Tendencia, VariacionStat } from '@/shared/ui';

export const TENDENCIA: Record<-1 | 0 | 1, Tendencia> = { [-1]: 'baja', 0: 'igual', 1: 'sube' };

const FLECHA = { sube: ArrowUp, baja: ArrowDown, igual: Minus } as const;

/** Color por significado (sección 8): verde si va a mejor, rojo si va a peor, apagado si igual. */
function colorVariacion({ tendencia, subirEsBueno = true }: VariacionStat): string {
  if (tendencia === 'igual') return 'text-apagado';
  return (tendencia === 'sube') === subirEsBueno ? 'text-positivo' : 'text-negativo';
}

interface Props {
  variacion: VariacionStat;
  className?: string;
}

/** Flecha + variación ya formateada, con su color (nunca solo el color: la flecha y el signo también lo dicen). */
export function Variacion({ variacion, className }: Props) {
  const Flecha = FLECHA[variacion.tendencia];
  return (
    <span className={cx('inline-flex items-center gap-0.5 font-medium', colorVariacion(variacion), className)}>
      <Flecha aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="cifras">{variacion.texto}</span>
    </span>
  );
}
