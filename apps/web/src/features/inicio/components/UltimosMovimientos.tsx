import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useNombreCategoria } from '@/shared/hooks/useNombreCategoria';
import { useNombreCuenta } from '@/shared/hooks/useNombreCuenta';
import { useIdioma, useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { useFilasQueCaben } from '@/shared/hooks/useFilasQueCaben';
import { importeMovimiento } from '@/shared/lib/importeMovimiento';
import { Badge, Card, EmptyState, clasesBoton } from '@/shared/ui';
import { CuentasTraspaso } from '@/shared/ui/CuentasTraspaso';
import { useInicioUltimosMovimientosQuery, type MovimientoReciente } from '../api/inicioApi';
import { formatearDiaMes } from '../lib/calculos';
import { ErrorCarga, Esqueleto } from './Estados';

/** Desde md la tarjeta se ajusta al alto de la columna derecha; por debajo, una columna con 4. */
const CONSULTA_MD = '(min-width: 48rem)';
const EN_MOVIL = 4;

function useEsMd(): boolean {
  const consulta = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(CONSULTA_MD).matches;
  const [md, setMd] = useState(consulta);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(CONSULTA_MD);
    const cambio = () => setMd(mq.matches);
    mq.addEventListener('change', cambio);
    return () => mq.removeEventListener('change', cambio);
  }, []);
  return md;
}

interface Props {
  /**
   * Desde md (Inicio): la celda que la contiene marca el alto H (Cuentas + hueco + Objetivos) y aquí
   * se mide: disponible = H − cabecera y márgenes de la tarjeta; n = ⌊disponible / alto natural de
   * una fila⌋ (mínimo 1) y cada fila mide disponible / n. La tarjeta va en absoluto dentro de la
   * celda: nunca influye en H. Con menos de n movimientos en total, termina en el último.
   */
  ajustarAlto?: boolean;
}

export function UltimosMovimientos({ ajustarAlto = false }: Props) {
  const t = useT('inicio');
  const nombreCategoria = useNombreCategoria();
  const nombreCuenta = useNombreCuenta();
  const { locale } = useIdioma();
  const { data, isLoading, isError, refetch } = useInicioUltimosMovimientosQuery();
  const md = useEsMd();
  const ajustar = ajustarAlto && md;

  const raiz = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const muestra = useRef<HTMLLIElement>(null);
  const total = data?.length ?? 0;
  // Misma medición que Mayores movimientos de Análisis (shared/hooks/useFilasQueCaben).
  const ajuste = useFilasQueCaben({ activo: ajustar, total, raiz, lista, muestra });

  const visibles = data === undefined ? [] : ajustar ? (ajuste === null ? data.slice(0, 1) : data.slice(0, ajuste.n)) : data.slice(0, EN_MOVIL);
  const llena = ajustar && ajuste !== null && ajuste.alto !== null;

  const fila = (m: MovimientoReciente) => {
    const importe = importeMovimiento(m, locale);
    const traspaso = m.tipo === 'traspaso' && m.cuenta && m.destino ? { origen: nombreCuenta(m.cuenta), destino: nombreCuenta(m.destino) } : null;
    const cuenta = traspaso === null && m.cuenta ? nombreCuenta(m.cuenta) : '';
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
            {traspaso !== null ? (
              <CuentasTraspaso {...traspaso} etiqueta={t('movimientos.traspasoSr', traspaso)} />
            ) : m.tipo === 'traspaso' || m.tipo === 'ajuste' ? (
              <Badge>{t(m.tipo === 'traspaso' ? 'movimientos.tipo.traspaso' : 'movimientos.tipo.ajuste')}</Badge>
            ) : m.categoria ? (
              <span className="flex min-w-0 items-center gap-1.5">
                <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: m.categoria.color }} />
                <span className="truncate">{nombreCategoria(m.categoria)}</span>
              </span>
            ) : (
              <span>{t('movimientos.sinCategoria')}</span>
            )}
            {m.tipo === 'devolucion' && <Badge tono="positivo">{t('movimientos.tipo.devolucion')}</Badge>}
            {cuenta !== '' && <span className="truncate">{cuenta}</span>}
          </span>
        </span>
        <span className={cx('cifras shrink-0 text-sm font-semibold', importe.clase)}>{importe.texto}</span>
      </Link>
    );
  };

  return (
    <div
      ref={raiz}
      data-testid="ultimos-movimientos"
      className={cx(ajustar && 'absolute inset-x-0 top-0', llena && 'bottom-0')}
    >
    <Card
      titulo={t('movimientos.titulo')}
      // Desde md, 4 px de margen inferior (no 20): el espacio ganado se reparte entre las filas.
      className={cx(ajustar && 'pb-1!', llena && 'h-full')}
      accion={
        <Link to="/movimientos" className="text-sm text-enlace hover:underline">
          {t('movimientos.verTodos')}
        </Link>
      }
    >
      {isLoading ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Esqueleto key={i} className="h-12" />
          ))}
        </div>
      ) : isError || !data ? (
        <ErrorCarga onReintentar={() => void refetch()} />
      ) : data.length === 0 ? (
        <EmptyState
          titulo={t('movimientos.vacio')}
          accion={
            <Link to="/movimientos/nuevo" className={clasesBoton('primario', 'sm')}>
              {t('movimientos.anadir')}
            </Link>
          }
        />
      ) : (
        <div className="relative">
          <ul ref={lista} className="flex flex-col">
            {visibles.map((m) => (
              // Todas con la línea de arriba, también la primera (como Objetivos y Cuentas). Con
              // box-sizing border-box, el alto incluye la línea: todas las filas miden lo mismo.
              <li
                key={m.id}
                className="border-t border-borde"
                style={llena && ajuste?.alto != null ? { height: ajuste.alto } : undefined}
              >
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
    </div>
  );
}
