import { AyudaGrafico } from '@/shared/ui';
import { LOCALE_DE, useIdioma, useT } from '@/shared/i18n';
import { aCentimos, formatearEuros, porcentajeDe } from '@/shared/lib/dinero';
import { diasDelMes, partesDe } from '@/shared/lib/fechas';
import type { Comparativa } from '../api/estadisticasApi';
import { mesDesde } from '../lib/formato';
import type { PeriodosComparacion } from '../lib/periodos';
import { redondearAlEuro, type RitmoSinFijos } from '../lib/prevision';
import { GraficoSeisMeses, type PuntoMes } from './GraficoSeisMeses';
import { CifraHero, FilaHero, Hero, LineaComparacion } from './Hero';

interface Props {
  periodos: PeriodosComparacion;
  comparativa: Comparativa;
  /** Devoluciones del tramo (ritmo_gasto, SQL); mientras carga, no se muestran. */
  devoluciones: string | undefined;
  /** Gasto al día sin fijos y previsión; null mientras carga o si no se puede calcular. */
  ritmo: RitmoSinFijos | null;
  meses: readonly PuntoMes[];
  mesEnCurso: string;
}

/**
 * Hero de Gastos: gasto neto del tramo, comparación con el mismo punto del mes anterior,
 * previsión (solo en el mes en curso), gasto al día sin los fijos, devoluciones y los 6 meses
 * (la previsión, en contorno discontinuo sobre la barra del mes en curso).
 */
export function HeroGastos({ periodos, comparativa, devoluciones, ritmo, meses, mesEnCurso }: Props) {
  const t = useT('estadisticas');
  const { idioma } = useIdioma();
  const locale = LOCALE_DE[idioma];
  const mes = periodos.actual.desde;
  const titulo = t('hero.gastos.titulo', { mes: mesDesde(mes, locale) });
  const prevision = periodos.enCurso && ritmo !== null ? ritmo.prevision : null;
  const diaActual = partesDe(periodos.actual.hasta).dia;
  const { anio, mes: numMes } = partesDe(mes);
  const diasMes = diasDelMes(anio, numMes);
  // Gastado / previsión, como mucho 100 % (dibujo).
  const avance = (() => {
    if (prevision === null) return '0';
    const pct = porcentajeDe(aCentimos(comparativa.gastos_netos), aCentimos(prevision));
    if (pct === null || pct.startsWith('-')) return '0';
    return aCentimos(comparativa.gastos_netos) >= aCentimos(prevision) ? '100' : pct;
  })();
  const tituloMeses = t('hero.gastos.meses');

  return (
    <Hero
      titulo={titulo}
      testId="hero-gastos"
      izquierda={
        <>
          <div className="flex flex-col items-center gap-1 text-center">
            <h2 className="flex items-center justify-center gap-1 text-sm text-apagado sm:text-base">
              {titulo}
              <AyudaGrafico definicion={t('ayuda.gastoNeto')} alinear="izquierda" />
            </h2>
            <CifraHero testId="hero-total" valor={formatearEuros(comparativa.gastos_netos, locale)} />
            <LineaComparacion
              actual={comparativa.gastos_netos}
              anterior={comparativa.gastos_netos_anterior}
              subirEsBueno={false}
              periodos={periodos}
            />
          </div>
          {/* En escritorio, las filas reparten el alto de la columna: sin hueco al final. */}
          <div className="mt-2 flex flex-1 flex-col justify-between gap-3">
            {prevision !== null && (
              <div data-testid="proyeccion-fin-mes" className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-3 text-sm sm:text-base">
                  <span className="text-apagado">{t('hero.gastos.dia', { dia: String(diaActual), total: String(diasMes) })}</span>
                  <span className="flex items-center gap-1 text-apagado">
                    {t('hero.gastos.previsionCorta')}{' '}
                    <span className="cifras font-semibold text-texto">
                      {formatearEuros(redondearAlEuro(prevision), locale, { sinCentimosSiRedondo: true })}
                    </span>
                    <AyudaGrafico definicion={t('ayuda.prevision')} alinear="derecha" />
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={t('hero.gastos.barra')}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(Number(avance))}
                  className="h-2 overflow-hidden rounded-full bg-superficie-2"
                >
                  <div data-testid="barra-prevision" className="h-full rounded-full bg-acento" style={{ width: `${avance}%` }} />
                </div>
              </div>
            )}
            <div className="flex flex-col divide-y divide-borde border-t border-borde">
              {periodos.enCurso
                ? ritmo !== null && (
                    <FilaHero
                      testId="al-dia-sin-fijos"
                      etiqueta={t('hero.gastos.alDia')}
                      valor={formatearEuros(ritmo.alDia, locale)}
                      ayuda={
                        <AyudaGrafico
                          definicion={t('ayuda.alDia', { fijos: formatearEuros(ritmo.fijos, locale) })}
                          alinear="izquierda"
                        />
                      }
                    />
                  )
                : (
                    <>
                      <FilaHero testId="media-diaria" etiqueta={t('hero.gastos.media')} valor={formatearEuros(comparativa.gasto_medio_diario, locale)} />
                      {comparativa.mayor_concepto !== null && comparativa.mayor_importe !== null && (
                        <FilaHero
                          testId="mayor-gasto"
                          etiqueta={
                            <span className="min-w-0 truncate">
                              {t('hero.gastos.mayor')} · <span className="text-texto">{comparativa.mayor_concepto}</span>
                            </span>
                          }
                          valor={formatearEuros(comparativa.mayor_importe, locale)}
                        />
                      )}
                    </>
                  )}
              {devoluciones !== undefined && (
                <FilaHero testId="devoluciones-mes" etiqueta={t('hero.gastos.devoluciones')} valor={formatearEuros(devoluciones, locale)} />
              )}
            </div>
          </div>
        </>
      }
      derecha={
        meses.length > 0 ? (
          <>
            <h3 className="font-semibold text-texto">{tituloMeses}</h3>
            <GraficoSeisMeses
              meses={meses}
              mesElegido={mes}
              modo="gastos"
              prevision={prevision}
              titulo={tituloMeses}
              columnaMes={t('tabla.mes')}
              columna={t('tabla.gastoNeto')}
              mesEnCurso={mesEnCurso}
              sufijoEnCurso={t('balance.hastaHoy')}
              etiquetaPrevision={t('hero.gastos.prevision')}
              llenar
              className="flex-1"
            />
            {prevision !== null && (
              <p className="text-[13px] text-apagado sm:text-sm">{t('hero.gastos.contorno', { mes: mesDesde(mes, locale) })}</p>
            )}
          </>
        ) : undefined
      }
    />
  );
}
