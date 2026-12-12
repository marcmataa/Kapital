import { CalendarDays, ChevronDown } from 'lucide-react';
import { useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { PERIODOS, esPeriodo, type Periodo } from '../lib/periodo';

const PERSONALIZADO = 'personalizado';

interface Props {
  /** null = fechas elegidas a mano. */
  valor: Periodo | null;
  onCambiar: (periodo: Periodo) => void;
  /** «Personalizado…»: abre los filtros para elegir las fechas. */
  onPersonalizar: () => void;
  className?: string;
}

/**
 * Selector de periodo de la lista («Este mes ▾»). Es un `<select>` nativo con aspecto de botón:
 * en el iPhone abre el selector del sistema y con teclado y lector de pantalla funciona solo.
 */
export function SelectorPeriodo({ valor, onCambiar, onPersonalizar, className }: Props) {
  const t = useT('movimientos');
  return (
    <label
      className={cx(
        'relative inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-borde bg-superficie-2 pr-9 pl-3.5 text-[15px] font-medium text-texto',
        'focus-within:ring-2 focus-within:ring-acento hover:bg-superficie-3',
        className,
      )}
    >
      <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-apagado" />
      <select
        aria-label={t('periodo.etiqueta')}
        value={valor ?? PERSONALIZADO}
        onChange={(e) => {
          const v = e.target.value;
          if (esPeriodo(v)) onCambiar(v);
          else onPersonalizar();
        }}
        className="absolute inset-0 cursor-pointer appearance-none opacity-0"
      >
        {PERIODOS.map((p) => (
          <option key={p} value={p}>
            {t(`periodo.${p}`)}
          </option>
        ))}
        <option value={PERSONALIZADO}>{t('periodo.personalizado')}</option>
      </select>
      <span aria-hidden="true" className="whitespace-nowrap">
        {t(valor === null ? 'periodo.personalizado' : `periodo.${valor}`)}
      </span>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 size-4 text-apagado" />
    </label>
  );
}
