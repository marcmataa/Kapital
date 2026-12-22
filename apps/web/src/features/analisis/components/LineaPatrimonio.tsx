import { ChevronRight } from 'lucide-react';
import { useT } from '@/shared/i18n';
import { aCentimos, formatearEuros } from '@/shared/lib/dinero';
import { cx } from '@/shared/lib/cx';
import { AyudaPatrimonio } from '@/features/inicio/components/AyudaPatrimonio';
import { useLocale } from '../hooks/useLocale';
import type { DatosAnalisis } from '../schemas/esquemas';

/**
 * «Tu patrimonio cambió»: una línea desplegable con la variación patrimonial (sección 5) y su
 * desglose. Es otra medida: no se mezcla con el balance del mes.
 */
export function LineaPatrimonio({
  variacion,
  abierta = false,
  className,
}: {
  variacion: DatosAnalisis['variacion'];
  /** Desplegada al montarse (en las columnas de escritorio). */
  abierta?: boolean;
  className?: string;
}) {
  const t = useT('analisis');
  const locale = useLocale();
  const conSigno = (v: string) => formatearEuros(v, locale, { signo: 'siempre' });
  const total = aCentimos(variacion.variacion);
  const desplazadas = aCentimos(variacion.devoluciones_desplazadas) !== 0n;
  const saldos = aCentimos(variacion.saldos_iniciales) !== 0n;
  const filas: [string, string][] = [
    [t('patrimonio.balance'), variacion.balance],
    ...(desplazadas ? [[t('patrimonio.desplazadas'), variacion.devoluciones_desplazadas] as [string, string]] : []),
    [t('patrimonio.revalorizacion'), variacion.revalorizacion],
    [t('patrimonio.ajustes'), variacion.ajustes],
  ];

  return (
    <details
      open={abierta}
      data-testid="linea-patrimonio"
      className={cx('group rounded-2xl border border-borde bg-superficie shadow-tarjeta', className)}
    >
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 sm:px-6">
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-apagado transition-transform group-open:rotate-90" />
        <span className="flex-1 font-semibold text-texto">{t('patrimonio.titulo')}</span>
        <span className={cx('cifras font-semibold', total > 0n ? 'text-positivo' : total < 0n ? 'text-negativo' : 'text-texto')}>
          {conSigno(variacion.variacion)}
        </span>
      </summary>
      {/* relative: el panel del (i) se abre a todo el ancho del desplegable. */}
      <div className="relative flex flex-col gap-3 border-t border-borde px-4 py-4 text-sm sm:px-6">
        <dl className="flex flex-col gap-1.5">
          {filas.map(([etiqueta, valor]) => (
            <div key={etiqueta} className="flex justify-between gap-4">
              <dt className="text-apagado">{etiqueta}</dt>
              <dd className="cifras text-texto">{conSigno(valor)}</dd>
            </div>
          ))}
          <div className="flex justify-between gap-4 border-t border-borde pt-1.5 font-semibold">
            <dt className="flex items-center gap-1 text-texto">
              {t('patrimonio.total')}
              <AyudaPatrimonio definicion={t('variacion.explicacion')} />
            </dt>
            <dd className="cifras text-texto">{conSigno(variacion.variacion)}</dd>
          </div>
        </dl>
        {saldos && <p className="text-apagado">{t('variacion.saldosDelMes', { saldos: formatearEuros(variacion.saldos_iniciales, locale) })}</p>}
        {desplazadas && <p className="text-apagado">{t('variacion.desplazadasDelMes')}</p>}
      </div>
    </details>
  );
}
