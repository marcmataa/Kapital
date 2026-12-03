import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useIdioma, useT } from '@/shared/i18n';
import { formatearMes } from '@/shared/lib/fechas';
import { Button } from '@/shared/ui';
import { capitalizar } from '../lib/calculos';

interface Props {
  mes: string;
  anterior: string | null;
  siguiente: string | null;
  onElegir: (mes: string) => void;
}

/**
 * ‹ Octubre de 2026 › de Inicio: solo flechas; el mes es texto (sin desplegable) y se anuncia al
 * cambiar (aria-live). Las flechas se desactivan en los límites (primera cuenta y mes en curso:
 * no hay futuro), pero siguen ocupando su sitio: el mes queda siempre en el centro.
 * Pastilla fina (flechas de 32 px a la vista, 44 px pulsables con area-tactil). El mes reserva
 * 128 px (min-w-32): cabe el más largo («Septiembre de 2026», ~128 px) y deja hueco a «Recargar» a 340 px.
 */
export function SelectorMes({ mes, anterior, siguiente, onElegir }: Props) {
  const t = useT('inicio');
  const { locale } = useIdioma();

  return (
    <div
      role="group"
      aria-label={t('selector.etiqueta')}
      className="inline-flex items-center rounded-full border border-borde bg-superficie"
    >
      <Button
        variante="fantasma"
        aria-label={t('selector.anterior')}
        icono={<ChevronLeft aria-hidden="true" className="size-4" />}
        disabled={anterior === null}
        onClick={() => anterior !== null && onElegir(anterior)}
        tamano="sm"
        className="w-8 rounded-full! px-0!"
      />
      <span
        aria-live="polite"
        aria-atomic="true"
        data-testid="mes-seleccionado"
        className="min-w-32 text-center text-sm font-semibold text-texto"
      >
        {capitalizar(formatearMes(mes, locale), locale)}
      </span>
      <Button
        variante="fantasma"
        aria-label={t('selector.siguiente')}
        icono={<ChevronRight aria-hidden="true" className="size-4" />}
        disabled={siguiente === null}
        onClick={() => siguiente !== null && onElegir(siguiente)}
        tamano="sm"
        className="w-8 rounded-full! px-0!"
      />
    </div>
  );
}
