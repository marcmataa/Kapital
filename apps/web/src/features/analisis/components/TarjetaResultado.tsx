import { ChevronRight } from 'lucide-react';
import { useT } from '@/shared/i18n';
import { aCentimos, formatearEuros, formatearPorcentaje } from '@/shared/lib/dinero';
import { cx } from '@/shared/lib/cx';
import { formatearDiaMes, sumarMeses } from '@/shared/lib/fechas';
import { useLocale } from '../hooks/useLocale';
import { barraResultado, barrasBalance, diferenciaBalance } from '../lib/analisisMes';
import { mesEnFrase } from '../lib/formato';
import type { DatosAnalisis } from '../schemas/esquemas';
import { marca, TextoResaltado } from './TextoResaltado';

interface Props {
  datos: DatosAnalisis;
  /** Balance de los últimos meses (hasta 3, del más antiguo al analizado). */
  meses: { mes: string; balance: string }[];
  className?: string;
}

/** 'Nov' / 'Sept': nombre corto del mes, igual en todos los navegadores. */
function mesCorto(mes: string, locale: string): string {
  const nombre = formatearDiaMes(mes, locale).split(' ')[1] ?? '';
  return nombre.charAt(0).toLocaleUpperCase(locale) + nombre.slice(1);
}

/**
 * Resultado del mes: balance (gasto neto), % ahorrado, diferencia con el mes anterior, barra
 * gastos/ingresos y balance de los últimos meses. Contempla balance negativo, ingresos 0 y la
 * falta de mes anterior (sección 8: sin comparación).
 */
export function TarjetaResultado({ datos, meses, className }: Props) {
  const t = useT('analisis');
  const locale = useLocale();
  const { resumen } = datos;
  const mes = mesEnFrase(datos.mes, locale);
  const balance = aCentimos(resumen.balance);
  const sinIngresos = aCentimos(resumen.ingresos) <= 0n;
  const euros = (v: string) => formatearEuros(v, locale);
  const barra = barraResultado(resumen.ingresos, resumen.gastos_netos);

  const frase = sinIngresos
    ? t('resultado.sinIngresos')
    : balance > 0n
      ? t('resultado.ahorraste', { porcentaje: marca('porcentaje') })
      : balance < 0n
        ? t('resultado.deMas', { importe: marca('deMas') })
        : t('resultado.aCero');

  const anterior = datos.resumen_mes_anterior;
  const diferencia = diferenciaBalance(resumen.balance, anterior?.balance ?? null);
  const mesAnterior = mesEnFrase(sumarMeses(datos.mes, -1), locale);
  let comparacion: string | null = null;
  let difTexto = '';
  if (diferencia !== null) {
    const d = aCentimos(diferencia);
    difTexto = euros(diferencia.replace('-', ''));
    comparacion =
      d === 0n
        ? t('resultado.igual', { mes: mesAnterior })
        : t(d > 0n ? 'resultado.mejoro' : 'resultado.empeoro', {
            importe: marca('diferencia'),
            mes: mesAnterior,
          });
  }
  const valores = {
    porcentaje: { texto: formatearPorcentaje(resumen.ahorro_pct, locale), clase: 'text-positivo' },
    deMas: { texto: euros(resumen.balance.replace('-', '')), clase: 'text-negativo' },
    diferencia: {
      texto: difTexto,
      clase: diferencia !== null && aCentimos(diferencia) < 0n ? 'text-negativo' : 'text-positivo',
    },
  };

  const grafico = <GraficoBalance meses={meses} actual={datos.mes} />;

  return (
    <section
      aria-labelledby="resultado-titulo"
      data-testid="tarjeta-resultado"
      className={cx(
        'grid overflow-hidden rounded-2xl border border-borde bg-superficie shadow-tarjeta sm:grid-cols-[minmax(0,1fr)_minmax(15rem,0.62fr)]',
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-3 p-4 sm:p-6">
        <h2 id="resultado-titulo" className="text-sm text-apagado">
          {t(balance < 0n ? 'resultado.faltaron' : 'resultado.quedaron', { mes })}
        </h2>
        <p
          data-testid="balance-mes"
          className={cx(
            'cifras text-4xl font-bold tracking-tight sm:text-5xl',
            balance > 0n ? 'text-positivo' : balance < 0n ? 'text-negativo' : 'text-texto',
          )}
        >
          {formatearEuros(resumen.balance, locale, { signo: 'siempre' })}
        </p>
        <p data-testid="frase-resultado" className="text-base text-texto sm:text-lg">
          <TextoResaltado texto={frase} valores={valores} />
          {comparacion !== null && (
            <>
              {' '}
              <TextoResaltado texto={comparacion} valores={valores} />
            </>
          )}
        </p>
        <div className="mt-2 flex h-3 gap-1" aria-hidden="true">
          {barra.gastos > 0 && <span className="h-full rounded-full bg-gasto" style={{ width: `${barra.gastos}%` }} />}
          {barra.balance > 0 && <span className="h-full rounded-full bg-positivo" style={{ width: `${barra.balance}%` }} />}
          {barra.exceso > 0 && (
            <>
              {/* Marca: aquí acaban los ingresos; lo que sigue es gasto por encima de ellos. */}
              {barra.gastos > 0 && <span className="-my-1 w-0.5 shrink-0 rounded bg-texto" />}
              <span className="h-full rounded-full bg-negativo" style={{ width: `${barra.exceso}%` }} />
            </>
          )}
          {barra.gastos === 0 && barra.balance === 0 && barra.exceso === 0 && <span className="h-full w-full rounded-full bg-superficie-3" />}
        </div>
        {barra.exceso > 0 && (
          <p data-testid="exceso-resultado" className="cifras -mt-1 text-right text-sm font-semibold text-negativo">
            {t('resultado.exceso', { importe: euros(resumen.balance.replace('-', '')) })}
          </p>
        )}
        <dl className="flex items-start justify-between gap-4">
          <div>
            <dt className="text-sm text-apagado">{t('resultado.gastaste')}</dt>
            <dd className="cifras text-lg font-semibold text-texto">{euros(resumen.gastos_netos)}</dd>
          </div>
          <div className="text-right">
            <dt className="text-sm text-apagado">{t('resultado.deIngresos')}</dt>
            <dd className="cifras text-lg font-semibold text-texto">{euros(resumen.ingresos)}</dd>
          </div>
        </dl>
      </div>
      {meses.length > 0 && (
        <>
          {/* Móvil: el gráfico va plegado. Desde 640 px, a la derecha y siempre a la vista. */}
          <details className="group border-t border-borde sm:hidden">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 py-3 font-semibold text-texto">
              <ChevronRight aria-hidden="true" className="size-4 text-apagado transition-transform group-open:rotate-90" />
              {t('grafico.titulo')}
            </summary>
            <div className="px-4 pb-4">{grafico}</div>
          </details>
          <div className="hidden min-w-0 flex-col gap-4 border-l border-borde p-6 sm:flex">
            <h3 className="font-semibold text-texto">{t('grafico.titulo')}</h3>
            {grafico}
          </div>
        </>
      )}
    </section>
  );
}

/** Barras de balance por mes: hacia arriba en positivo, hacia abajo en negativo (colores del tema, como sus cifras). */
function GraficoBalance({ meses, actual }: { meses: { mes: string; balance: string }[]; actual: string }) {
  const locale = useLocale();
  const barras = barrasBalance(meses);
  const ALTO = 64;
  return (
    <ul className="grid flex-1 items-stretch" style={{ gridTemplateColumns: `repeat(${barras.length}, minmax(0, 1fr))` }}>
      {barras.map((b) => {
        const alto = Math.max(b.alto > 0 ? 6 : 2, (b.alto / 100) * ALTO);
        const importe = formatearEuros(b.balance, locale, { signo: 'siempre' });
        return (
          <li key={b.mes} className="flex flex-col items-center" data-testid="barra-mes">
            {/* Mitad superior (positivos) y mitad inferior (negativos), con la línea de cero en medio. */}
            <div className="flex w-full flex-col items-center justify-end border-b border-borde-fuerte" style={{ height: ALTO + 22 }}>
              {!b.negativo && (
                <>
                  <span className="sr-only">{importe}</span>
                  <span className="w-3/5 max-w-16 rounded-t-md bg-positivo" style={{ height: alto }} />
                </>
              )}
            </div>
            <div className="flex w-full flex-col items-center" style={{ height: ALTO + 22 }}>
              {b.negativo ? (
                <>
                  <span className="w-3/5 max-w-16 rounded-b-md bg-negativo" style={{ height: alto }} />
                  <span aria-hidden="true" className="cifras mt-1 text-xs font-semibold whitespace-nowrap text-negativo">
                    {importe}
                  </span>
                  <span className="sr-only">{importe}</span>
                </>
              ) : (
                <span aria-hidden="true" className="cifras mt-1 text-xs font-semibold whitespace-nowrap text-positivo">
                  {importe}
                </span>
              )}
            </div>
            <span className={cx('mt-1 text-sm', b.mes === actual ? 'font-semibold text-texto' : 'text-apagado')}>
              {mesCorto(b.mes, locale)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
