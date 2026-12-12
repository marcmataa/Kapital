import { Link } from 'react-router';
import { useIdioma, useT } from '@/shared/i18n';
import { aCentimos, formatearEuros } from '@/shared/lib/dinero';
import { formatearFecha } from '@/shared/lib/fechas';
import { Spinner } from '@/shared/ui';
import { useMovimientosConciliacionGastosNetosQuery } from '../api/sqlApi';

interface Props {
  desde: string;
  hasta: string;
}

/**
 * Gastos netos de un periodo por los dos criterios (S4-01, S4-02), visible en móvil y escritorio.
 * Es el destino del KPI «Gastos netos» de Inicio (`/movimientos?desde=…&hasta=…`):
 * - por fecha de compra: la cifra de Inicio y Estadísticas (sección 3, imputación);
 * - gastos menos devoluciones abonadas en el periodo (fecha real, sección 8). No se llama «gastos
 *   netos»: ese nombre es solo para la cifra por fecha de compra;
 * - la diferencia, explicada devolución a devolución con su compra (sección 5, devoluciones
 *   desplazadas). Cada devolución y cada compra enlazan a su detalle.
 * Todas las cifras vienen de SQL (conciliacion_gastos_netos, devoluciones_desplazadas_periodo).
 */
export function ConciliacionGastosNetos({ desde, hasta }: Props) {
  const t = useT('movimientos');
  const { locale } = useIdioma();
  // currentData: al cambiar las fechas no se enseñan las cifras del rango anterior bajo el título nuevo.
  const { currentData: data, isFetching, isError } = useMovimientosConciliacionGastosNetosQuery({ desde, hasta });
  const fecha = (f: string) => formatearFecha(f, locale, 'corta');
  const euros = (v: string, signo: 'auto' | 'siempre' = 'auto') => formatearEuros(v, locale, { signo });
  // Lo que se resta lleva «-», salvo 0,00 € (nunca «-0,00 €»).
  const restado = (v: string) => (aCentimos(v) === 0n ? euros(v) : `-${euros(v)}`);

  let cuerpo;
  if (data === undefined && isFetching) {
    cuerpo = (
      <div className="flex justify-center py-3">
        <Spinner />
      </div>
    );
  } else if (isError || !data?.totales) {
    cuerpo = <p className="text-sm text-apagado">{t('resumen.conciliacion.error')}</p>;
  } else {
    const c = data.totales;
    const fila = (etiqueta: string, valor: string, destacado = false, testid?: string) => (
      <div className="flex items-baseline justify-between gap-3">
        <dt className={destacado ? 'font-semibold text-texto' : 'text-apagado'}>{etiqueta}</dt>
        <dd data-testid={testid} className={destacado ? 'font-semibold text-texto tabular-nums' : 'text-texto tabular-nums'}>
          {valor}
        </dd>
      </div>
    );
    cuerpo = (
      <>
        <dl className="flex flex-col gap-1.5 text-sm">
          {fila(t('resumen.conciliacion.gastos'), euros(c.gastos))}
          {fila(t('resumen.conciliacion.devolucionesCompra'), restado(c.devoluciones_compra))}
          {fila(t('resumen.conciliacion.porCompra'), euros(c.gastos_netos_compra), true, 'gastos-netos-compra')}
          <div className="mt-1 border-t border-borde pt-2" />
          {fila(t('resumen.conciliacion.gastos'), euros(c.gastos))}
          {fila(t('resumen.conciliacion.devolucionesAbono'), restado(c.devoluciones_abono))}
          {fila(t('resumen.conciliacion.porAbono'), euros(c.gastos_netos_abono), true, 'gastos-netos-abono')}
          <div className="mt-1 border-t border-borde pt-2" />
          {fila(t('resumen.conciliacion.diferencia'), euros(c.diferencia, 'siempre'), true, 'diferencia')}
        </dl>
        {data.desplazadas.length === 0 ? (
          <p className="text-sm text-apagado">{t('resumen.conciliacion.sinDesplazadas')}</p>
        ) : (
          <details open className="text-sm">
            <summary className="cursor-pointer font-semibold text-texto">
              {t('resumen.conciliacion.desplazadas', { n: data.desplazadas.length })}
            </summary>
            <ul aria-label={t('resumen.conciliacion.desplazadasLista')} className="mt-2 flex flex-col gap-2">
              {data.desplazadas.map((d) => {
                const abonada = d.efecto === 'abonada_en_periodo';
                return (
                  <li key={d.id} data-testid="devolucion-desplazada" className="flex items-start justify-between gap-3 border-t border-borde pt-2">
                    <span className="min-w-0 text-apagado">
                      <Link to={`/movimientos/${d.id}`} className="font-medium text-enlace hover:underline">
                        {d.concepto}
                      </Link>{' '}
                      {t(abonada ? 'resumen.conciliacion.abonada' : 'resumen.conciliacion.comprada', {
                        importe: euros(d.importe),
                        fecha: fecha(d.fecha),
                        fechaCompra: fecha(d.gasto_fecha),
                        importeCompra: euros(d.gasto_importe),
                      })}{' '}
                      <Link to={`/movimientos/${d.gasto_id}`} className="text-enlace hover:underline">
                        {t('resumen.conciliacion.verCompra', { compra: d.gasto_concepto })}
                      </Link>
                    </span>
                    <span className="shrink-0 font-semibold text-texto tabular-nums">
                      {abonada ? `+${euros(d.importe)}` : `-${euros(d.importe)}`}
                    </span>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </>
    );
  }

  return (
    <section
      aria-labelledby="conciliacion-gastos"
      data-testid="conciliacion-gastos-netos"
      className="flex flex-col gap-3 rounded-2xl border border-borde bg-superficie p-4"
    >
      <div>
        <h2 id="conciliacion-gastos" className="text-base font-semibold text-texto">
          {t('resumen.conciliacion.titulo', { desde: fecha(desde), hasta: fecha(hasta) })}
        </h2>
        <p className="mt-0.5 text-sm text-apagado">{t('resumen.conciliacion.explicacion')}</p>
      </div>
      {cuerpo}
    </section>
  );
}
