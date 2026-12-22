import { ChevronDown } from 'lucide-react';
import { AyudaGrafico, Card, EmptyState } from '@/shared/ui';
import { LOCALE_DE, useIdioma, useT } from '@/shared/i18n';
import { compararImportes, formatearEuros } from '@/shared/lib/dinero';
import { cx } from '@/shared/lib/cx';
import type { GastoMetodo } from '../api/estadisticasApi';
import { maximoAbsoluto, proporcion } from '../lib/agregaciones';

/**
 * Gasto por método de pago: suma de gastos por método (SQL). Las devoluciones no restan aquí
 * (sección 8: responde a «cómo pago», no a «cuánto gasto»); eso lo dice el (i). En móvil va
 * plegado; desde 640 px, abierto.
 */
export function MetodosPago({ metodos, className }: { metodos: readonly GastoMetodo[]; className?: string }) {
  const t = useT('estadisticas');
  const { idioma } = useIdioma();
  const locale = LOCALE_DE[idioma];
  const ordenados = [...metodos].sort((a, b) => compararImportes(b.gasto, a.gasto));
  const maximo = maximoAbsoluto(ordenados.map((m) => m.gasto));
  const ayuda = <AyudaGrafico definicion={t('metodos.nota')} />;

  const lista =
    ordenados.length === 0 ? (
      <EmptyState titulo={t('metodos.vacio')} className="py-6" />
    ) : (
      <ul aria-label={t('metodos.titulo')} className="grid grid-cols-1 gap-3 text-sm sm:text-base lg:grid-cols-2 lg:gap-x-12">
        {ordenados.map((m) => (
          <li key={m.metodo ?? 'sin'} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto] items-center gap-x-3">
            <span className="truncate text-texto">{t(m.metodo === null ? 'metodo.sin' : `metodo.${m.metodo}`)}</span>
            <span aria-hidden="true" className="block h-2 rounded-full bg-superficie-2">
              <span className="block h-2 rounded-full bg-gasto" style={{ width: `${proporcion(m.gasto, maximo)}%` }} />
            </span>
            <span className="cifras text-right text-texto">{formatearEuros(m.gasto, locale)}</span>
          </li>
        ))}
      </ul>
    );

  return (
    <>
      {/* Móvil: plegado. El (i) va fuera del <summary> para no plegar ni desplegar al tocarlo. */}
      <div className={cx('relative sm:hidden', className)}>
        <details data-testid="metodos-plegado" className="group rounded-2xl border border-borde bg-superficie shadow-tarjeta">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 p-4 text-base font-semibold text-texto">
            <span className="pr-8">{t('metodos.titulo')}</span>
            <ChevronDown aria-hidden="true" className="size-5 text-apagado transition-transform group-open:rotate-180" />
          </summary>
          <div className="flex flex-col gap-3 px-4 pb-4">{lista}</div>
        </details>
        <span className="absolute top-2.5 right-11">{ayuda}</span>
      </div>
      <Card titulo={t('metodos.titulo')} accion={ayuda} className={cx('hidden flex-col sm:flex', className)}>
        {lista}
      </Card>
    </>
  );
}
