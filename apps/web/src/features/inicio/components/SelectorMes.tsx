import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useIdioma, useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { formatearMes } from '@/shared/lib/fechas';
import { Button } from '@/shared/ui';
import { capitalizar } from '../lib/calculos';

interface Props {
  mes: string;
  anterior: string | null;
  siguiente: string | null;
  onElegir: (mes: string) => void;
  /**
   * Variante fina de Inicio: flechas de 32 px a la vista (44 px pulsables con area-tactil) y el
   * mes reservando 128 px (cabe «Septiembre de 2026»). Sin ella, el aspecto de siempre, el que
   * usa Estadísticas.
   */
  fino?: boolean;
}

/**
 * ‹ Octubre de 2026 ›: solo flechas; el mes es texto (sin desplegable) y se anuncia al cambiar
 * (aria-live). Las flechas se desactivan en los límites (primera cuenta y mes en curso: no hay
 * futuro), pero siguen ocupando su sitio: el mes queda siempre en el centro.
 */
export function SelectorMes({ mes, anterior, siguiente, onElegir, fino = false }: Props) {
  const t = useT('inicio');
  const { locale } = useIdioma();
  const flecha = fino
    ? { tamano: 'sm' as const, className: 'w-8 rounded-full! px-0!' }
    : { tamano: 'md' as const, className: 'w-11 px-0' };

  return (
    // Una sola pastilla compacta (‹ mes ›): cabe en la cabecera sin ocupar una fila de tarjeta.
    <div
      role="group"
      aria-label={t('selector.etiqueta')}
      className={cx(
        'inline-flex items-center border border-borde bg-superficie',
        fino ? 'rounded-full' : 'gap-0.5 rounded-2xl p-0.5',
      )}
    >
      <Button
        variante="fantasma"
        tamano={flecha.tamano}
        aria-label={t('selector.anterior')}
        icono={<ChevronLeft aria-hidden="true" className="size-4" />}
        disabled={anterior === null}
        onClick={() => anterior !== null && onElegir(anterior)}
        className={flecha.className}
      />
      <span
        aria-live="polite"
        aria-atomic="true"
        data-testid="mes-seleccionado"
        className={cx('text-center text-sm font-semibold text-texto', // Móvil: algo más ancho, para que las flechas no se muevan con «Septiembre de 2026».
          fino ? 'min-w-36 sm:min-w-32' : 'min-w-38 sm:min-w-34',
        )}
      >
        {capitalizar(formatearMes(mes, locale), locale)}
      </span>
      <Button
        variante="fantasma"
        tamano={flecha.tamano}
        aria-label={t('selector.siguiente')}
        icono={<ChevronRight aria-hidden="true" className="size-4" />}
        disabled={siguiente === null}
        onClick={() => siguiente !== null && onElegir(siguiente)}
        className={flecha.className}
      />
    </div>
  );
}
