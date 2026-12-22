import { AyudaGrafico } from '@/shared/ui';
import { LOCALE_DE, useIdioma, useT } from '@/shared/i18n';
import { aCentimos, formatearEuros } from '@/shared/lib/dinero';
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
  const hayDevoluciones = devoluciones !== undefined && aCentimos(devoluciones) > 0n;
  const tituloMeses = t('hero.gastos.meses');

  return (
    <Hero
      titulo={titulo}
      testId="hero-gastos"
      izquierda={
        <>
          <h2 className="flex items-center gap-1 text-sm text-apagado sm:text-base">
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
          <div className="mt-2 flex flex-col gap-2.5">
            {prevision !== null && (
              <FilaHero
                testId="proyeccion-fin-mes"
                etiqueta={t('hero.gastos.prevision')}
                valor={t('hero.unos', {
                  importe: formatearEuros(redondearAlEuro(prevision), locale, {
                    sinCentimosSiRedondo: true,
                  }),
                })}
                ayuda={<AyudaGrafico definicion={t('ayuda.prevision')} alinear="izquierda" />}
              />
            )}
            {ritmo !== null && (
              <FilaHero
                testId="al-dia-sin-fijos"
                etiqueta={t('hero.gastos.alDia')}
                valor={formatearEuros(ritmo.alDia, locale)}
                ayuda={
                  <AyudaGrafico
                    definicion={t('ayuda.alDia', {
                      fijos: formatearEuros(ritmo.fijos, locale),
                    })}
                    alinear="izquierda"
                  />
                }
              />
            )}
            {hayDevoluciones && (
              <FilaHero testId="devoluciones-mes" etiqueta={t('hero.gastos.devoluciones')} valor={formatearEuros(devoluciones, locale)} />
            )}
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
