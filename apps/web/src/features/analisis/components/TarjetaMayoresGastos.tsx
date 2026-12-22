import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { useNombreCategoriaCatalogo } from '@/shared/hooks/useNombreCategoria';
import { useT } from '@/shared/i18n';
import { formatearEuros } from '@/shared/lib/dinero';
import { cx } from '@/shared/lib/cx';
import { formatearDiaMes } from '@/shared/lib/fechas';
import { Button, Card, Esqueleto, IconoCategoria } from '@/shared/ui';
import { useAnalisisMayoresGastosQuery } from '../api/analisisApi';
import { useLocale } from '../hooks/useLocale';

/**
 * Los 3 mayores gastos del mes (solo gastos: ni traspasos ni devoluciones), con el importe antes de
 * devoluciones y enlace a cada movimiento.
 */
export function TarjetaMayoresGastos({ mes, className }: { mes: string; className?: string }) {
  const t = useT('analisis');
  const tc = useT('common');
  const locale = useLocale();
  const nombreCategoria = useNombreCategoriaCatalogo();
  const { data, isLoading, isError, refetch } = useAnalisisMayoresGastosQuery(mes);

  return (
    <Card data-testid="mayores-gastos" className={cx('flex flex-col', className)} titulo={t('gastos.titulo')}>
      {isLoading ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <Esqueleto key={i} className="h-14" />
          ))}
        </div>
      ) : isError || data === undefined ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span>{tc('error.generico')}</span>
          <Button variante="secundario" tamano="sm" onClick={() => void refetch()}>
            {tc('accion.reintentar')}
          </Button>
        </div>
      ) : data.length === 0 ? (
        <p className="text-sm text-apagado">{t('gastos.vacio')}</p>
      ) : (
        <>
          <ul className="flex flex-col">
            {data.map((g) => (
              <li key={g.id} className="border-t border-borde first:border-t-0">
                <Link
                  to={`/movimientos/${g.id}`}
                  className="-mx-2 flex min-h-14 items-center gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-superficie-2"
                >
                  <IconoCategoria categoria={g.categoria ?? undefined} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="line-clamp-2 font-semibold break-words text-texto sm:line-clamp-1">{g.concepto}</span>
                    <span className="truncate text-sm text-apagado">
                      <span className="cifras">{formatearDiaMes(g.fecha, locale)}</span>
                      {' · '}
                      {g.categoria ? nombreCategoria(g.categoria) : t('gastos.sinCategoria')}
                    </span>
                  </span>
                  <span className="cifras shrink-0 font-semibold text-texto">{formatearEuros(g.importe, locale)}</span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-apagado" />
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-auto border-t border-borde pt-3 text-sm text-apagado">{t('gastos.nota')}</p>
        </>
      )}
    </Card>
  );
}
