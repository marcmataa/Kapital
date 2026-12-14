import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowDown, ArrowUp, BarChart3 } from 'lucide-react';
import {
  useEstadisticasComparativaQuery,
  useEstadisticasGastoPorCategoriaQuery,
  useEstadisticasIngresosPorCategoriaQuery,
} from '@/features/estadisticas/api/estadisticasApi';
import { signoPorcentaje } from '@/features/estadisticas/lib/formato';
import { useNombreCategoriaCatalogo } from '@/shared/hooks/useNombreCategoria';
import { useIdioma, useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { aCentimos, formatearEuros, formatearPorcentaje } from '@/shared/lib/dinero';
import { formatearDiaMes, formatearFecha, partesDe } from '@/shared/lib/fechas';
import type { Rango } from '@/shared/lib/periodos';
import { Spinner, clasesBoton } from '@/shared/ui';
import { useMovimientosEntradasSalidasQuery, useMovimientosResumenFiltroQuery } from '../api/sqlApi';
import type { Filtros } from '../lib/filtros';
import { mediaDiaria } from '../lib/media';
import { tituloDia } from '../lib/presentacion';
import { repartirGastoCategorias, type PorcionCategoria } from '../lib/reparto-categorias';
import type { Movimiento } from '../lib/tipos';

export type ModoResumen = 'gastos' | 'ingresos';

interface Props {
  /** Gastos (sin tipo, o solo gastos) o ingresos (solo ingresos). */
  modo: ModoResumen;
  /** Filtros ya resueltos (solo periodo y, como mucho, el tipo del modo). */
  filtros: Filtros;
  /** Tramo del resumen (null = sin datos todavía). */
  tramo: Rango | null;
  /** Tramo del periodo anterior; null = no se compara (Todo, fechas a mano o sin datos). */
  anterior: Rango | null;
  /** true si el periodo admite comparación (los periodos rápidos salvo «Todo»). */
  comparable: boolean;
  /** Ingreso más reciente de la lista (modo ingresos). */
  ultimoIngreso: Movimiento | null;
  hoy: string;
}

const RADIO = 42;
const GROSOR = 13;
const CIRCUNFERENCIA = 2 * Math.PI * RADIO;

/** Anillo por categoría. Las fracciones salen de céntimos enteros (solo geometría). */
function Anillo({ porciones, etiqueta }: { porciones: readonly PorcionCategoria[]; etiqueta: string }) {
  const total = porciones.reduce((s, p) => s + p.centimos, 0n);
  let acumulado = 0;
  return (
    <svg viewBox="0 0 112 112" role="img" aria-label={etiqueta} className="size-28 shrink-0 -rotate-90">
      <circle cx="56" cy="56" r={RADIO} fill="none" strokeWidth={GROSOR} className="stroke-superficie-2" />
      {total > 0n &&
        porciones.map((p) => {
          // Única conversión a number: fracción del anillo (diezmilésimas), nunca dinero.
          const fraccion = Number((p.centimos * 10_000n) / total) / 10_000;
          const largo = fraccion * CIRCUNFERENCIA;
          const hueco = porciones.length > 1 ? Math.min(2, largo / 2) : 0;
          const segmento = (
            <circle
              key={p.id}
              cx="56"
              cy="56"
              r={RADIO}
              fill="none"
              strokeWidth={GROSOR}
              stroke={p.color ?? 'var(--color-apagado)'}
              strokeDasharray={`${Math.max(largo - hueco, 0)} ${CIRCUNFERENCIA}`}
              strokeDashoffset={-acumulado}
            />
          );
          acumulado += largo;
          return segmento;
        })}
    </svg>
  );
}

function Dato({ etiqueta, children, detalle }: { etiqueta: string; children: ReactNode; detalle?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-apagado">{etiqueta}</dt>
      <dd className="truncate text-xl font-semibold text-texto tabular-nums">{children}</dd>
      {detalle !== undefined && <dd className="truncate text-xs text-apagado">{detalle}</dd>}
    </div>
  );
}

/**
 * Panel de escritorio sin movimiento elegido, cuando se filtra solo por periodo (y como mucho por
 * «solo gastos» o «solo ingresos»).
 *
 * Gastos:
 * - Cifra principal: GASTOS NETOS del periodo, con las devoluciones imputadas al mes de su compra
 *   (reglas, sección 3), la misma cifra que Inicio y Estadísticas (comparativa_estadisticas).
 * - Comparación con el tramo anterior (sección 8): rojo si suben los gastos, verde si bajan.
 * - Gasto por categoría (sección 8, gasto_por_categoria), movimientos y media diaria.
 * - Entradas, salidas y neto por fecha real (sección 8), aparte y con su aclaración.
 *
 * Ingresos:
 * - Ingresos del periodo y su comparación (verde si suben), ingresos por categoría de ingreso
 *   (nunca mezcladas con las de gasto), media diaria y el último ingreso.
 */
export function ResumenPeriodo({ modo, filtros, tramo, anterior, comparable, ultimoIngreso, hoy }: Props) {
  const t = useT('movimientos');
  const { locale } = useIdioma();
  const nombreCategoria = useNombreCategoriaCatalogo();
  const ingresos = modo === 'ingresos';
  const sinTramo = tramo === null;
  const rango = tramo ?? { desde: hoy, hasta: hoy };
  const comparativa = useEstadisticasComparativaQuery({ actual: rango, anterior }, { skip: sinTramo });
  const gastoCategorias = useEstadisticasGastoPorCategoriaQuery(rango, { skip: sinTramo || ingresos });
  const ingresoCategorias = useEstadisticasIngresosPorCategoriaQuery(rango, { skip: sinTramo || !ingresos });
  const resumen = useMovimientosResumenFiltroQuery(filtros, { skip: ingresos });
  const dinero = useMovimientosEntradasSalidasQuery(filtros, { skip: ingresos });

  const anioHoy = partesDe(hoy).anio;
  const fecha = (f: string) => (partesDe(f).anio === anioHoy ? formatearDiaMes(f, locale) : formatearFecha(f, locale, 'media'));
  const textoRango = (r: Rango) => (r.desde === r.hasta ? fecha(r.desde) : t('resumen.rango', { desde: fecha(r.desde), hasta: fecha(r.hasta) }));
  const euros = (v: string | null | undefined, signo: 'auto' | 'siempre' = 'auto') =>
    v === null || v === undefined ? t('detalle.sinDato') : formatearEuros(v, locale, { signo });

  const categorias = ingresos ? ingresoCategorias : gastoCategorias;
  const cargando = comparativa.isLoading || categorias.isLoading || resumen.isLoading || dinero.isLoading;

  let cuerpo;
  if (sinTramo) {
    cuerpo = <p className="text-sm text-apagado">{t('resumen.sinDatos')}</p>;
  } else if (cargando) {
    cuerpo = (
      <div className="flex justify-center py-6">
        <Spinner />
      </div>
    );
  } else if (comparativa.isError || !comparativa.data) {
    cuerpo = <p className="text-sm text-apagado">{t('resumen.error')}</p>;
  } else {
    const c = comparativa.data;
    const total = ingresos ? c.ingresos : c.gastos_netos;
    const filas = ingresos
      ? (ingresoCategorias.data ?? []).map((f) => ({ categoria_id: f.categoria_id, nombre: f.nombre, color: f.color, gasto: f.ingreso }))
      : (gastoCategorias.data ?? []);
    const porciones = repartirGastoCategorias(filas);
    const variacion = anterior === null ? null : ingresos ? c.variacion_ingresos : c.variacion_gastos;
    const sentido = variacion === null ? 0 : signoPorcentaje(variacion);
    // Color por significado (sección 8): que suban los gastos es malo; que suban los ingresos, bueno.
    const bueno = ingresos ? sentido > 0 : sentido < 0;
    const malo = ingresos ? sentido < 0 : sentido > 0;
    const d = dinero.data ?? null;
    const neto = d?.neto ?? null;
    const tonoNeto = neto === null || aCentimos(neto) === 0n ? 'text-texto' : aCentimos(neto) > 0n ? 'text-positivo' : 'text-negativo';
    const ajustes = resumen.data?.ajustes ?? null;

    cuerpo = (
      <>
        <div>
          <p
            data-testid="total-periodo"
            className={cx('text-[2rem] leading-tight font-semibold tabular-nums', ingresos ? 'text-positivo' : 'text-texto')}
          >
            {formatearEuros(total, locale, { signo: ingresos ? 'siempre' : 'auto' })}
          </p>
          <p className="mt-1 text-sm text-apagado">
            {t(ingresos ? 'resumen.ingresosPeriodo' : 'resumen.gastosNetos')} · {textoRango(rango)}
          </p>
          {comparable && (
            <p data-testid="comparacion-periodo" className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-sm">
              {variacion === null || anterior === null ? (
                <span className="text-apagado">{t('resumen.sinAnterior')}</span>
              ) : (
                <>
                  <span
                    className={cx(
                      'inline-flex items-center gap-0.5 font-semibold tabular-nums',
                      bueno ? 'text-positivo' : malo ? 'text-negativo' : 'text-apagado',
                    )}
                  >
                    {sentido > 0 && <ArrowUp aria-hidden="true" className="size-3.5" />}
                    {sentido < 0 && <ArrowDown aria-hidden="true" className="size-3.5" />}
                    <span className="sr-only">{t(sentido > 0 ? 'resumen.suben' : sentido < 0 ? 'resumen.bajan' : 'resumen.igual')} </span>
                    {formatearPorcentaje(variacion.replace(/^-/, ''), locale)}
                  </span>
                  <span className="text-apagado">{t('resumen.vsAnterior', { rango: textoRango(anterior) })}</span>
                </>
              )}
            </p>
          )}
        </div>

        {porciones.length > 0 ? (
          <div className="flex items-center gap-5">
            <Anillo porciones={porciones} etiqueta={t(ingresos ? 'resumen.ingresosCategoriasGrafico' : 'resumen.categoriasGrafico')} />
            <ul
              aria-label={t(ingresos ? 'resumen.ingresosCategorias' : 'resumen.categorias')}
              className="flex min-w-0 flex-1 flex-col gap-2 text-sm"
            >
              {porciones.map((p) => (
                <li key={p.id} className="flex items-center gap-2.5">
                  <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: p.color ?? 'var(--color-apagado)' }} />
                  <span className="min-w-0 flex-1 truncate text-texto" title={formatearEuros(p.importe, locale)}>
                    {p.nombre === null ? t('resumen.otras') : nombreCategoria({ id: p.id, nombre: p.nombre })}
                  </span>
                  <span className="shrink-0 text-apagado tabular-nums">{formatearPorcentaje(p.porcentaje, locale)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-apagado">{t(ingresos ? 'resumen.sinIngresos' : 'resumen.sinGastos')}</p>
        )}

        {ingresos ? (
          <dl className="grid grid-cols-2 gap-4 border-t border-borde pt-4">
            <Dato etiqueta={t('resumen.mediaDiariaGasto')}>{euros(mediaDiaria(c.ingresos, c.dias), 'siempre')}</Dato>
            <Dato
              etiqueta={t('resumen.ultimoIngreso')}
              detalle={ultimoIngreso === null ? undefined : tituloDia(ultimoIngreso.fecha, hoy, locale)}
            >
              {ultimoIngreso === null ? t('detalle.sinDato') : formatearEuros(ultimoIngreso.importe, locale, { signo: 'siempre' })}
            </Dato>
          </dl>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-4 border-t border-borde pt-4">
              <Dato etiqueta={t('resumen.movimientos')}>{resumen.data ? String(resumen.data.n) : t('detalle.sinDato')}</Dato>
              <Dato etiqueta={t('resumen.mediaDiariaGasto')}>{formatearEuros(c.gasto_medio_diario, locale)}</Dato>
            </dl>
            {/* Totales de la lista: dinero que entra y sale por fecha real (sección 8). */}
            <div className="flex flex-col gap-2 rounded-xl bg-superficie-2 p-3">
              <dl className="grid grid-cols-3 gap-2 text-sm">
                {[
                  { id: 'entradas', etiqueta: t('resumen.entradas'), valor: euros(d?.entradas), tono: 'text-texto' },
                  { id: 'salidas', etiqueta: t('resumen.salidas'), valor: euros(d?.salidas), tono: 'text-texto' },
                  { id: 'neto', etiqueta: t('resumen.neto'), valor: euros(neto, 'siempre'), tono: tonoNeto },
                ].map((x) => (
                  <div key={x.id} className="flex min-w-0 flex-col">
                    <dt className="text-xs text-apagado">{x.etiqueta}</dt>
                    <dd className={cx('truncate font-semibold tabular-nums', x.tono)}>{x.valor}</dd>
                  </div>
                ))}
              </dl>
              <p data-testid="aclaracion-fecha-real" className="text-xs text-apagado">
                {t('resumen.aclaracion')}
              </p>
              {ajustes !== null && aCentimos(ajustes) !== 0n && (
                <p className="text-xs text-apagado">
                  {t('resumen.ajustes')}: <span className="tabular-nums">{euros(ajustes, 'siempre')}</span>
                </p>
              )}
            </div>
          </>
        )}
      </>
    );
  }

  return (
    <section aria-labelledby="resumen-periodo" className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-acento-suave text-acento">
          <BarChart3 className="size-4.5" />
        </span>
        <h2 id="resumen-periodo" className="text-base font-semibold text-texto">
          {t('resumen.titulo')}
        </h2>
      </div>
      {cuerpo}
      <Link to="/estadisticas" className={cx(clasesBoton('secundario'), 'w-full')}>
        <BarChart3 aria-hidden="true" className="size-4" />
        {t('resumen.verEstadisticas')}
      </Link>
    </section>
  );
}
