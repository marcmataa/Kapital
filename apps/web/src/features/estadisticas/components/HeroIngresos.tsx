import { AyudaGrafico } from '@/shared/ui';
import { LOCALE_DE, useIdioma, useT } from '@/shared/i18n';
import { aCentimos, formatearEuros } from '@/shared/lib/dinero';
import { cx } from '@/shared/lib/cx';
import type { Comparativa } from '../api/estadisticasApi';
import { maximoAbsoluto, proporcion } from '../lib/agregaciones';
import { capitalizar, mesCorto, mesDesde, nombreMes } from '../lib/formato';
import type { PeriodosComparacion } from '../lib/periodos';
import { diaDe, type NominaPendiente } from '../lib/prevision';
import { GraficoSeisMeses, type PuntoMes } from './GraficoSeisMeses';
import { CifraHero, Hero, LineaComparacion } from './Hero';

interface Props {
  periodos: PeriodosComparacion;
  comparativa: Comparativa;
  /** Ingresos del mes anterior completo (resumen_mensual); null si no hay mes anterior. */
  mesAnteriorCompleto: string | null;
  /** Media de los 5 meses anteriores (los que haya con datos); null si no hay ninguno. */
  media: string | null;
  nomina: NominaPendiente | null;
  meses: readonly PuntoMes[];
  mesEnCurso: string;
}

/**
 * Hero de Ingresos: total del tramo, comparación con el mismo punto del mes anterior y tres barras
 * con la misma escala (este mes en acento, el mes anterior completo y la media de los 5 meses
 * anteriores). Debajo, el aviso «Falta la nómina» si toca. A la derecha, los 6 meses (sin previsión).
 */
export function HeroIngresos({ periodos, comparativa, mesAnteriorCompleto, media, nomina, meses, mesEnCurso }: Props) {
  const t = useT('estadisticas');
  const { idioma } = useIdioma();
  const locale = LOCALE_DE[idioma];
  const mes = periodos.actual.desde;
  const titulo = t('hero.ingresos.titulo', { mes: mesDesde(mes, locale) });
  const anterior = periodos.anterior;
  const corto = capitalizar(mesCorto(mes, locale).replace(/\.$/, ''));
  const barras = [
    {
      id: 'actual',
      etiqueta: periodos.enCurso ? t('hero.ingresos.hastaHoy', { mes: corto }) : capitalizar(nombreMes(mes, locale)),
      importe: comparativa.ingresos,
      acento: true,
    },
    ...(anterior !== null && mesAnteriorCompleto !== null
      ? [
          {
            id: 'anterior',
            etiqueta: capitalizar(nombreMes(anterior.desde, locale)),
            importe: mesAnteriorCompleto,
            acento: false,
          },
        ]
      : []),
    ...(media !== null
      ? [
          {
            id: 'media',
            etiqueta: t('hero.ingresos.media'),
            importe: media,
            acento: false,
          },
        ]
      : []),
  ];
  const maximo = maximoAbsoluto(barras.map((b) => b.importe));
  const tituloMeses = t('hero.ingresos.meses');

  return (
    <Hero
      titulo={titulo}
      testId="hero-ingresos"
      izquierda={
        <>
          <div className="flex flex-col items-center gap-1 text-center">
          <h2 className="flex items-center justify-center gap-1 text-sm text-apagado sm:text-base">
            {titulo}
            <AyudaGrafico definicion={t('ayuda.ingresos')} alinear="izquierda" />
          </h2>
          <CifraHero testId="hero-total" valor={formatearEuros(comparativa.ingresos, locale)} />
          <LineaComparacion actual={comparativa.ingresos} anterior={comparativa.ingresos_anterior} subirEsBueno periodos={periodos} />
          </div>
          <ul
            aria-label={t('hero.ingresos.barras')}
            className="mt-2 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 text-sm sm:text-base"
          >
            {barras.map((b) => (
              <li key={b.id} data-testid={`barra-ingresos-${b.id}`} className="contents">
                <span className={cx(b.acento ? 'text-texto' : 'text-apagado')}>{b.etiqueta}</span>
                <span aria-hidden="true" className="block h-2.5 rounded-full bg-superficie-2">
                  <span
                    className={cx(
                      'block h-2.5 rounded-full',
                      b.acento ? 'bg-acento' : 'bg-gasto',
                      aCentimos(b.importe) > 0n && 'min-w-1.5',
                    )}
                    style={{ width: `${proporcion(b.importe, maximo)}%` }}
                  />
                </span>
                <span className="cifras text-right font-semibold text-texto">{formatearEuros(b.importe, locale)}</span>
              </li>
            ))}
          </ul>
          {nomina !== null && anterior !== null && (
            <div
              data-testid="aviso-nomina"
              role="status"
              className="mt-2 flex items-center justify-between gap-3 rounded-xl bg-superficie-2 px-4 py-3"
            >
              <span className="flex min-w-0 flex-col">
                <span className="font-semibold text-texto">{t('hero.ingresos.faltaNomina')}</span>
                <span className="text-sm text-apagado">
                  {t('hero.ingresos.nominaEntro', {
                    mes: mesDesde(anterior.desde, locale),
                    dia: String(diaDe(nomina.fecha)),
                  })}
                </span>
              </span>
              <span className="cifras shrink-0 font-semibold text-texto">{formatearEuros(nomina.importe, locale)}</span>
            </div>
          )}
        </>
      }
      derecha={
        meses.length > 0 ? (
          <>
            <h3 className="font-semibold text-texto">{tituloMeses}</h3>
            <GraficoSeisMeses
              meses={meses}
              mesElegido={mes}
              modo="ingresos"
              titulo={tituloMeses}
              columnaMes={t('tabla.mes')}
              columna={t('tabla.ingresos')}
              mesEnCurso={mesEnCurso}
              sufijoEnCurso={t('balance.hastaHoy')}
              llenar
              className="flex-1"
            />
            {periodos.enCurso && (
              <p className="text-[13px] text-apagado sm:text-sm">
                {t('hero.hastaHoy', {
                  mes: capitalizar(nombreMes(mes, locale)),
                })}
              </p>
            )}
          </>
        ) : undefined
      }
    />
  );
}
