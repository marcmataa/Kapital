import { useRef } from 'react';
import { Link } from 'react-router';
import { useFilasQueCaben } from '@/shared/hooks/useFilasQueCaben';
import { useNombreCategoriaCatalogo } from '@/shared/hooks/useNombreCategoria';
import { useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { formatearDiaMes } from '@/shared/lib/fechas';
import { importeMovimiento } from '@/shared/lib/importeMovimiento';
import { Button, Card, Esqueleto } from '@/shared/ui';
import { MAX_MAYORES_MOVIMIENTOS, useAnalisisMayoresMovimientosQuery, type MovimientoDestacado } from '../api/analisisApi';
import { useLocale } from '../hooks/useLocale';

/** En una columna (menos de 1024 px), 5 fijos. */
const EN_MOVIL = 5;
/** En columnas, como mínimo 3 aunque no quepan. */
const MINIMO = 3;

interface Props {
  mes: string;
  /**
   * En columnas (desde 1024 px): la tarjeta es la única que absorbe el espacio sobrante. Su celda
   * crece hasta el final de la columna y aquí caben tantas filas completas como quepan (entre 3 y
   * 12, con la medición de Últimos movimientos de Inicio). Con menos movimientos, acaba en el último.
   */
  ajustar: boolean;
}

/**
 * Mayores movimientos del mes: gastos e ingresos por importe, sin traspasos ni ajustes, con el
 * signo y el color de Movimientos, enlace a cada uno y «Ver todos» a Movimientos.
 */
export function TarjetaMayoresMovimientos({ mes, ajustar }: Props) {
  const t = useT('analisis');
  const tc = useT('common');
  const locale = useLocale();
  const nombreCategoria = useNombreCategoriaCatalogo();
  const { data, isLoading, isError, refetch } = useAnalisisMayoresMovimientosQuery(mes);
  const raiz = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const muestra = useRef<HTMLLIElement>(null);
  const total = data?.length ?? 0;
  const ajuste = useFilasQueCaben({ activo: ajustar, total, minimo: MINIMO, maximo: MAX_MAYORES_MOVIMIENTOS, raiz, lista, muestra });
  // Hasta medir (antes de pintar, en un layout effect), solo la primera: nunca se ve el salto.
  const visibles = data === undefined ? [] : ajustar ? data.slice(0, ajuste?.n ?? 1) : data.slice(0, EN_MOVIL);
  const llena = ajustar && ajuste !== null && ajuste.alto !== null;

  const fila = (m: MovimientoDestacado) => {
    const importe = importeMovimiento(m, locale);
    return (
      <Link
        to={`/movimientos/${m.id}`}
        className="-mx-2 flex h-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-superficie-2"
      >
        <span className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-sm font-medium text-texto">{m.concepto}</span>
          {/* En una línea: todas las filas tienen el mismo alto natural. */}
          <span className="flex min-w-0 items-center gap-x-2 overflow-hidden text-xs whitespace-nowrap text-apagado">
            <span className="cifras shrink-0">{formatearDiaMes(m.fecha, locale)}</span>
            <span className="flex min-w-0 items-center gap-1.5">
              {m.categoria && <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: m.categoria.color }} />}
              <span className="truncate">{m.categoria ? nombreCategoria(m.categoria) : t('movimientos.sinCategoria')}</span>
            </span>
          </span>
        </span>
        <span className={cx('cifras shrink-0 text-sm font-semibold', importe.clase)}>{importe.texto}</span>
      </Link>
    );
  };

  const tarjeta = (
    <Card
      data-testid="mayores-movimientos"
      titulo={t('movimientos.titulo')}
      // En columnas, 4 px de margen inferior (no 20): el espacio ganado se reparte entre las filas.
      className={cx(ajustar && 'pb-1!', llena && 'h-full')}
      accion={
        <Link to="/movimientos" className="-my-3 inline-flex min-h-11 items-center text-sm font-medium text-enlace hover:underline">
          {t('movimientos.verTodos')}
        </Link>
      }
    >
      {isLoading ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <Esqueleto key={i} className="h-12" />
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
        <p className="pb-4 text-sm text-apagado">{t('movimientos.vacio')}</p>
      ) : (
        <div className="relative">
          <ul ref={lista} className="flex flex-col">
            {visibles.map((m) => (
              <li key={m.id} data-testid="movimiento-destacado" className="border-t border-borde" style={llena && ajuste?.alto != null ? { height: ajuste.alto } : undefined}>
                {fila(m)}
              </li>
            ))}
          </ul>
          {/* Fila de muestra, invisible y fuera del flujo: da el alto natural de una fila (con su línea). */}
          {ajustar && data[0] !== undefined && (
            <ul aria-hidden="true" inert className="invisible absolute inset-x-0 top-0">
              <li ref={muestra} className="border-t border-borde">
                {fila(data[0])}
              </li>
            </ul>
          )}
        </div>
      )}
    </Card>
  );

  if (!ajustar) return <div ref={raiz}>{tarjeta}</div>;
  // Celda: crece hasta el final de la columna (sin dar alto a la columna) y garantiza las 3 filas.
  return (
    <div className="relative min-h-0 flex-1" style={ajuste ? { minHeight: ajuste.altoMinimo } : undefined}>
      <div ref={raiz} className={cx('absolute inset-x-0 top-0', llena && 'bottom-0')}>
        {tarjeta}
      </div>
    </div>
  );
}
