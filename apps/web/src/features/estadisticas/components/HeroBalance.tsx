import { AyudaGrafico } from '@/shared/ui';
import { LOCALE_DE, useIdioma, useT } from '@/shared/i18n';
import { lecturaAhorro } from '@/shared/lib/ahorro';
import { aCentimos, formatearEuros, formatearPorcentaje } from '@/shared/lib/dinero';
import { cx } from '@/shared/lib/cx';
import type { Comparativa } from '../api/estadisticasApi';
import { maximoAbsoluto, proporcion } from '../lib/agregaciones';
import { capitalizar, mesDesde, nombreMes } from '../lib/formato';
import type { PeriodosComparacion } from '../lib/periodos';
import { GraficoSeisMeses, type PuntoMes } from './GraficoSeisMeses';
import { CifraHero, Hero, LineaComparacion } from './Hero';

interface Props {
  periodos: PeriodosComparacion;
  comparativa: Comparativa;
  /** Ingresos y tasa de ahorro del tramo (resumen_periodo, SQL); null mientras carga. */
  ingresos: string;
  ahorroPct: string | null;
  meses: readonly PuntoMes[];
  mesEnCurso: string;
  /** «Ver en qué se fue el gasto»: abre la pestaña Gastos. */
  onVerGastos: () => void;
}

/**
 * Hero de Balance (sección 3: balance = ingresos − gastos netos): «Te faltan / Te sobran en
 * diciembre», el balance, la comparación con el mismo punto del mes anterior, las barras de
 * ingresos y gastos en la misma escala, la tasa de ahorro (o por qué no se calcula) y los 6 meses,
 * positivo hacia arriba y negativo hacia abajo.
 */
export function HeroBalance({ periodos, comparativa, ingresos, ahorroPct, meses, mesEnCurso, onVerGastos }: Props) {
  const t = useT('estadisticas');
  const tc = useT('common');
  const { idioma } = useIdioma();
  const locale = LOCALE_DE[idioma];
  const mes = periodos.actual.desde;
  const balance = aCentimos(comparativa.balance);
  const params = { mes: mesDesde(mes, locale) };
  const titulo = t(balance < 0n ? 'hero.balance.faltan' : 'hero.balance.sobran', params);
  const ahorro = lecturaAhorro(ingresos, ahorroPct);
  const maximo = maximoAbsoluto([comparativa.ingresos, comparativa.gastos_netos]);
  const barras = [
    {
      id: 'ingresos',
      etiqueta: t('hero.balance.ingresos'),
      importe: comparativa.ingresos,
      fondo: 'bg-gasto',
    },
    {
      id: 'gastos',
      etiqueta: t('hero.balance.gastos'),
      importe: comparativa.gastos_netos,
      // Gastos de más (balance negativo): en rojo; si no, neutro.
      fondo: balance < 0n ? 'bg-negativo' : 'bg-gasto',
    },
  ];
  const tituloMeses = t('hero.balance.meses');

  return (
    <Hero
      titulo={titulo}
      testId="cabecera-balance"
      izquierda={
        <>
          <div className="flex flex-col items-center gap-1 text-center">
          <h2 className="flex items-center justify-center gap-1 text-sm text-apagado sm:text-base">
            {titulo}
            <AyudaGrafico definicion={t('ayuda.balance')} alinear="izquierda" />
          </h2>
          <CifraHero
            testId="cabecera-balance-valor"
            valor={formatearEuros(comparativa.balance, locale, {
              signo: 'siempre',
            })}
            tono={balance < 0n ? 'negativo' : balance > 0n ? 'positivo' : 'texto'}
          />
          <LineaComparacion actual={comparativa.balance} anterior={comparativa.balance_anterior} subirEsBueno balance periodos={periodos} />
          </div>
          <ul
            aria-label={t('hero.balance.barras')}
            className="mt-2 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 text-sm sm:text-base"
          >
            {barras.map((b) => (
              <li key={b.id} className="contents">
                <span className="text-apagado">{b.etiqueta}</span>
                <span aria-hidden="true" className="block h-2.5 rounded-full bg-superficie-2">
                  <span
                    data-testid="barra-resultado"
                    data-tipo={b.id}
                    className={cx('block h-2.5 rounded-full', b.fondo, aCentimos(b.importe) > 0n && 'min-w-1.5')}
                    style={{
                      width: `${aCentimos(b.importe) > 0n ? proporcion(b.importe, maximo) : 0}%`,
                    }}
                  />
                </span>
                <span className="cifras text-right font-semibold text-texto">{formatearEuros(b.importe, locale)}</span>
              </li>
            ))}
          </ul>
          <p data-testid="tasa-ahorro" className="text-sm text-apagado sm:text-base">
            {ahorro.tipo === 'porcentaje'
              ? t('cabecera.tasaAhorro', {
                  porcentaje: formatearPorcentaje(ahorro.porcentaje, locale),
                })
              : ahorro.tipo === 'sinIngresos'
                ? t('cabecera.tasaAhorroSinIngresos', {
                    motivo: tc('ahorro.sinIngresos'),
                  })
                : tc(periodos.enCurso ? 'ahorro.fueraDeRango' : 'ahorro.fueraDeRangoCerrado')}
          </p>
          <button
            type="button"
            onClick={onVerGastos}
            className="self-start py-1 text-left font-medium text-enlace hover:underline focus-visible:outline-2 focus-visible:outline-acento sm:text-base"
          >
            {t('hero.balance.verGasto')}
          </button>
        </>
      }
      derecha={
        meses.length > 0 ? (
          <>
            <h3 className="font-semibold text-texto">{tituloMeses}</h3>
            <GraficoSeisMeses
              meses={meses}
              mesElegido={mes}
              modo="balance"
              titulo={tituloMeses}
              columnaMes={t('tabla.mes')}
              columna={t('tabla.balance')}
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
