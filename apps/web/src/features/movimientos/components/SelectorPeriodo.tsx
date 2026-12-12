import { CalendarDays } from 'lucide-react';
import { useT } from '@/shared/i18n';
import { Desplegable } from '@/shared/ui';
import { PERIODOS, esPeriodo, type Periodo } from '../lib/periodo';

export const PERSONALIZADO = 'personalizado';
type ValorPeriodo = Periodo | typeof PERSONALIZADO;

interface Props {
  /** null = fechas elegidas a mano («Personalizado»). */
  valor: Periodo | null;
  onCambiar: (periodo: Periodo) => void;
  /** «Personalizado (desde / hasta)». */
  onPersonalizar: () => void;
  variante?: 'boton' | 'campo';
  className?: string;
}

/** Selector de periodo («Últimos 30 días ▾»), con el desplegable de la app. */
export function SelectorPeriodo({ valor, onCambiar, onPersonalizar, variante = 'boton', className }: Props) {
  const t = useT('movimientos');
  const opciones = [
    ...PERIODOS.map((p) => ({ valor: p as ValorPeriodo, texto: t(`periodo.${p}`) })),
    { valor: PERSONALIZADO as ValorPeriodo, texto: t('periodo.personalizado') },
  ];
  return (
    <Desplegable<ValorPeriodo>
      etiqueta={t('periodo.etiqueta')}
      valor={valor ?? PERSONALIZADO}
      opciones={opciones}
      onCambiar={(v) => (esPeriodo(v) ? onCambiar(v) : onPersonalizar())}
      icono={<CalendarDays className="size-4.5" />}
      texto={valor === null ? t('periodo.personalizadoCorto') : undefined}
      variante={variante}
      alinear="derecha"
      data-testid="selector-periodo"
      className={className}
    />
  );
}
