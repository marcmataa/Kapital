import type { ReactNode } from 'react';
import { useNombreCategoria } from '@/shared/hooks/useNombreCategoria';
import { useIdioma, useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { aCentimos, formatearEuros } from '@/shared/lib/dinero';
import { Spinner } from '@/shared/ui';
import { useMovimientosEntradasSalidasQuery, useMovimientosResumenFiltroQuery } from '../api/sqlApi';
import type { Catalogos } from '../hooks/useCatalogos';
import type { Filtros } from '../lib/filtros';

interface Props {
  filtros: Filtros;
  hayFiltros: boolean;
  catalogos: Pick<Catalogos, 'categoriaPorId'>;
}

function Dato({ etiqueta, valor, detalle, tono }: { etiqueta: string; valor: ReactNode; detalle?: ReactNode; tono?: string | undefined }) {
  return (
    <div className="flex flex-col gap-0.5 border-t border-borde pt-3">
      <dt className="text-xs text-apagado">{etiqueta}</dt>
      <dd className={cx('text-lg font-semibold tabular-nums', tono ?? 'text-texto')}>{valor}</dd>
      {detalle !== undefined && <dd className="text-xs text-apagado">{detalle}</dd>}
    </div>
  );
}

/** Tipos con los que no hay gasto: la media diaria y la categoría principal no dicen nada (C-01). */
const SIN_GASTO = new Set(['ingreso', 'traspaso', 'ajuste']);

/**
 * Panel de escritorio sin movimiento elegido: resumen del filtro activo. Los totales de la lista
 * son MOVIMIENTOS DE DINERO por fecha real (reglas, sección 8): Entradas (ingresos + devoluciones,
 * con las devoluciones aparte), Salidas (gastos) y Neto, con la aclaración literal de la sección 8.
 * No se llaman «Balance» ni «Gastos netos»: esos van por la fecha de la compra (sección 3) y los
 * concilia `ConciliacionGastosNetos` (S4-01). Todo sale de SQL (entradas_salidas_filtro y
 * resumen_filtro); los ajustes, aparte.
 */
export function ResumenFiltro({ filtros, hayFiltros, catalogos }: Props) {
  const t = useT('movimientos');
  const { locale } = useIdioma();
  const nombreCategoria = useNombreCategoria();
  const resumen = useMovimientosResumenFiltroQuery(filtros);
  const dinero = useMovimientosEntradasSalidasQuery(filtros);

  let cuerpo;
  if (resumen.isLoading || dinero.isLoading) {
    cuerpo = (
      <div className="flex justify-center py-6">
        <Spinner />
      </div>
    );
  } else if (resumen.isError || dinero.isError || !resumen.data) {
    cuerpo = <p className="text-sm text-apagado">{t('resumen.error')}</p>;
  } else {
    const data = resumen.data;
    const d = dinero.data ?? null;
    const euros = (v: string | null | undefined, signo: 'auto' | 'siempre' = 'auto') =>
      v === null || v === undefined ? t('detalle.sinDato') : formatearEuros(v, locale, { signo });
    const neto = d?.neto ?? null;
    const tonoNeto =
      neto === null || aCentimos(neto) === 0n ? undefined : aCentimos(neto) > 0n ? 'text-positivo' : 'text-negativo';
    const categoria = data.categoria_id === null ? undefined : catalogos.categoriaPorId.get(data.categoria_id);
    const conGasto = filtros.tipos.length === 0 || filtros.tipos.some((tipo) => !SIN_GASTO.has(tipo));
    cuerpo = (
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        <Dato etiqueta={t('resumen.movimientos')} valor={String(data.n)} />
        <Dato etiqueta={t('resumen.neto')} valor={euros(neto, 'siempre')} tono={tonoNeto} />
        <Dato
          etiqueta={t('resumen.entradas')}
          valor={euros(d?.entradas)}
          detalle={
            d?.devoluciones === null || d?.devoluciones === undefined
              ? undefined
              : t('resumen.entradasDevoluciones', { importe: formatearEuros(d.devoluciones, locale) })
          }
        />
        <Dato etiqueta={t('resumen.salidas')} valor={euros(d?.salidas)} />
        {conGasto && (
          <>
            <Dato
              etiqueta={t('resumen.mediaDiaria')}
              valor={euros(data.gasto_medio_diario)}
              detalle={data.dias === null ? undefined : t('resumen.enDias', { n: data.dias })}
            />
            <Dato
              etiqueta={t('resumen.categoriaPrincipal')}
              valor={categoria ? nombreCategoria(categoria) : t('detalle.sinDato')}
              detalle={data.categoria_gasto === null ? undefined : formatearEuros(data.categoria_gasto, locale)}
            />
          </>
        )}
        {data.ajustes !== null && aCentimos(data.ajustes) !== 0n && (
          <div className="col-span-2">
            <Dato etiqueta={t('resumen.ajustes')} valor={euros(data.ajustes, 'siempre')} tono="text-apagado" />
          </div>
        )}
      </dl>
    );
  }

  return (
    <section aria-labelledby="resumen-filtro" className="flex flex-col gap-3">
      <div>
        <h2 id="resumen-filtro" className="text-base font-semibold text-texto">
          {hayFiltros ? t('resumen.tituloFiltro') : t('resumen.titulo')}
        </h2>
        <p data-testid="aclaracion-fecha-real" className="mt-0.5 text-sm text-apagado">
          {t('resumen.aclaracion')}
        </p>
        <p className="mt-1 text-xs text-apagado">{t('resumen.ayuda')}</p>
      </div>
      {cuerpo}
    </section>
  );
}
