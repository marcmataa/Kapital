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

interface PropsBarra {
  etiqueta: string;
  importe: string;
  /** % de la escala común (el mayor de ingresos y gastos) que comparten las dos barras. */
  comun: number;
  /** % de más de esta barra (lo que sobró o lo gastado de más); 0 si no hay. */
  extra: number;
  /** Fondo del tramo de más y color de su nota. */
  claseExtra: string;
  nota: string | null;
  testId: string;
}

/**
 * Una barra del resultado: etiqueta a la izquierda e importe a la derecha (en móvil, encima de la
 * barra, que ocupa todo el ancho). La parte común va neutra; el tramo de más, en su color y con su
 * nota debajo, alineada con ese tramo.
 */
function BarraResultado({ etiqueta, importe, comun, extra, claseExtra, nota, testId }: PropsBarra) {
  const [fondo = '', texto = ''] = claseExtra.split(' ');
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[5.5rem_minmax(0,1fr)_auto]">
      <span className="text-sm text-apagado">{etiqueta}</span>
      <span className="cifras text-right font-semibold text-texto sm:order-3">{importe}</span>
      <div className="col-span-2 flex flex-col gap-1 sm:order-2 sm:col-span-1">
        <div className="flex h-3 overflow-hidden rounded-full bg-superficie-2" aria-hidden="true">
          {comun > 0 && <span className="h-full bg-borde-fuerte" style={{ width: `${comun}%` }} />}
          {extra > 0 && <span className={cx('h-full', fondo)} style={{ width: `${extra}%` }} />}
        </div>
        {nota !== null && (
          // Debajo del tramo de más: empieza donde él si cabe; si el tramo es corto, acaba con él.
          <p
            data-testid={testId}
            className={cx('cifras text-sm font-semibold whitespace-nowrap', texto, comun > 50 && 'text-right')}
            style={comun > 50 ? undefined : { paddingLeft: `${comun}%` }}
          >
            {nota}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Resultado del mes: balance (gasto neto), % ahorrado, diferencia con el mes anterior, barras
 * de ingresos y gastos y balance de los últimos meses. Contempla balance negativo, ingresos 0 y la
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

  // Sin la frase de «gastaste de más»: ese exceso ya se ve, con su importe, en la barra de gastos.
  const frase = sinIngresos
    ? t('resultado.sinIngresos')
    : balance > 0n
      ? t('resultado.ahorraste', { porcentaje: marca('porcentaje') })
      : balance === 0n
        ? t('resultado.aCero')
        : null;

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
        <h2 id="resultado-titulo" className="text-center text-sm text-apagado">
          {t(balance < 0n ? 'resultado.faltaron' : 'resultado.quedaron', { mes })}
        </h2>
        <p
          data-testid="balance-mes"
          className={cx(
            'cifras text-center text-4xl font-bold tracking-tight sm:text-5xl',
            balance > 0n ? 'text-positivo' : balance < 0n ? 'text-negativo' : 'text-texto',
          )}
        >
          {formatearEuros(resumen.balance, locale, { signo: 'siempre' })}
        </p>
        {(frase !== null || comparacion !== null) && (
          <p data-testid="frase-resultado" className="text-center text-base text-texto sm:text-lg">
            {frase !== null && <TextoResaltado texto={frase} valores={valores} />}
            {frase !== null && comparacion !== null && ' '}
            {comparacion !== null && <TextoResaltado texto={comparacion} valores={valores} />}
          </p>
        )}
        <div className="mt-2 flex flex-col gap-3">
          <BarraResultado
            etiqueta={t('resultado.ingresos')}
            importe={euros(resumen.ingresos)}
            comun={barra.comun}
            extra={barra.sobrante}
            claseExtra="bg-positivo text-positivo"
            nota={barra.sobrante > 0 ? t('resultado.ahorrados', { importe: euros(resumen.balance) }) : null}
            testId="sobrante-resultado"
          />
          <BarraResultado
            etiqueta={t('resultado.gastos')}
            importe={euros(aCentimos(resumen.gastos_netos) < 0n ? '0.00' : resumen.gastos_netos)}
            comun={barra.comun}
            extra={barra.exceso}
            claseExtra="bg-negativo text-negativo"
            nota={barra.exceso > 0 ? t('resultado.deMasBarra', { importe: euros(resumen.balance.replace('-', '')) }) : null}
            testId="exceso-resultado"
          />
        </div>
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
            <h3 className="text-center font-semibold text-texto">{t('grafico.titulo')}</h3>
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
