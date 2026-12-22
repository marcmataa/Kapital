import { Card, EmptyState } from '@/shared/ui';
import { LOCALE_DE, useIdioma, useT } from '@/shared/i18n';
import { formatearEuros } from '@/shared/lib/dinero';
import { formatearDiaMes } from '@/shared/lib/fechas';
import { cx } from '@/shared/lib/cx';
import type { FilaDia } from '../lib/agregaciones';

interface Props {
  /** Filas de movimientos_por_dia del tramo (SQL). */
  dias: readonly FilaDia[];
  /** «septiembre» (es) / «de setembre» (ca), para el título. */
  mes: string;
  className?: string;
}

/**
 * Ingresos del mes, uno por fila (fecha, concepto, importe). Los ingresos de un particular llegan
 * en pocos movimientos: una lista responde «¿cuándo y cuánto cobré?» mejor que una serie diaria
 * casi siempre a cero (auditoría F13). El total del mes está en la comparativa (SQL).
 */
export function ListaIngresos({ dias, mes, className }: Props) {
  const t = useT('estadisticas');
  const { idioma } = useIdioma();
  const locale = LOCALE_DE[idioma];
  // Del más reciente al más antiguo.
  const ingresos = [...dias]
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .flatMap((d) => d.movimientos.filter((m) => m.tipo === 'ingreso').map((m) => ({ ...m, fecha: d.fecha })));
  const titulo = t('listaIngresos.titulo', { mes });

  return (
    <Card titulo={titulo} className={cx('flex flex-col', className)}>
      {ingresos.length === 0 ? (
        <EmptyState titulo={t('ingresos.vacio')} className="py-6" />
      ) : (
        <ul aria-label={titulo} className="flex flex-1 flex-col divide-y divide-borde border-t border-borde text-sm sm:text-base">
          {ingresos.map((m) => (
            <li key={m.id} className="flex flex-1 items-center justify-between gap-3 py-3">
              <span className="flex min-w-0 flex-col">
                <span className="break-words text-texto">{m.concepto}</span>
                <span className="text-xs text-apagado sm:text-sm">{formatearDiaMes(m.fecha, locale)}</span>
              </span>
              <span className="cifras shrink-0 font-semibold text-positivo">{formatearEuros(m.importe, locale, { signo: 'siempre' })}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
