import type { ReactNode } from 'react';

/**
 * Franja FIJA bajo un gráfico por días (nunca flota): fecha · valor · comparación. Alto constante
 * (también en días futuros o sin comparación): nada salta al cambiar de día. Se adapta al ancho de
 * SU contenedor (container query), no al de la pantalla: con sitio (≥ 28rem), una línea con el
 * valor en el centro; si no, dos líneas fijas (fecha y valor; debajo, la comparación). Ningún
 * texto parte línea, así que el alto no cambia. Decorativa (`aria-hidden`): el control deslizante
 * del gráfico ya lo lee con su `aria-valuetext`. La usan «Evolución de tu capital» (Inicio) y
 * «Gasto por día» (Estadísticas).
 */
export function FranjaDia({ titulo, valor, detalle, testId }: { titulo: string; valor: string; detalle: ReactNode; testId?: string }) {
  return (
    <div className="@container">
      <div
        data-testid={testId}
        aria-hidden="true"
        className="grid h-[4.75rem] grid-cols-[minmax(0,1fr)_auto] content-center gap-x-3 gap-y-1 rounded-xl bg-superficie-2 px-4 text-sm whitespace-nowrap sm:text-base @md:flex @md:h-14 @md:items-center @md:gap-x-6 @md:px-5"
      >
        <span className="truncate font-semibold text-texto @md:shrink-0">{titulo}</span>{' '}
        <span className="cifras text-right font-semibold text-texto @md:min-w-0 @md:flex-1 @md:text-center">{valor}</span>{' '}
        <span className="col-span-2 min-w-0 truncate text-apagado @md:shrink-0 @md:text-right">{detalle}</span>
      </div>
    </div>
  );
}
