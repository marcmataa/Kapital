import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useIdioma, useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { formatearMes, formatearMesCorto } from '@/shared/lib/fechas';
import { Button } from '@/shared/ui';
import { capitalizar } from '../lib/calculos';

interface Props {
  mes: string;
  /** Hoy del usuario ('YYYY-MM-DD'): en pantallas estrechas, el año solo se muestra si no es el suyo. */
  hoy: string;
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
export function SelectorMes({ mes, hoy, anterior, siguiente, onElegir, fino = false }: Props) {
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
      {/*
        Pantallas de menos de 400 px (iPhone 16e, SE, mini): del año en curso, solo el mes
        («Diciembre»); de otro año, «Dic. 2025». Así título y selector caben en una sola línea. Desde 400 px (iPhone 17 en adelante), el mes entero. El corte va
        por el ancho de la pantalla, no del contenedor: en un mismo teléfono, todas las páginas
        muestran el mismo formato. El mes entero sigue en el DOM (sr-only): es lo que anuncia aria-live.
      */}
      <span
        aria-live="polite"
        aria-atomic="true"
        className={cx(
          'text-center text-sm font-semibold text-texto',
          // Móvil (400–639 px): algo más ancho, para que las flechas no se muevan con «Septiembre de 2026».
          // Por debajo de 400 px, el nombre corto («Octubre», «Oct. 2025») cabe en menos.
          fino ? 'min-w-36 sm:min-w-32 max-[400px]:min-w-20' : 'min-w-38 sm:min-w-34 max-[400px]:min-w-20',
        )}
      >
        <span aria-hidden="true" className="hidden max-[400px]:inline">
          {capitalizar(formatearMesCorto(mes, hoy, locale), locale)}
        </span>
        <span data-testid="mes-seleccionado" className="max-[400px]:sr-only">
          {capitalizar(formatearMes(mes, locale), locale)}
        </span>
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
