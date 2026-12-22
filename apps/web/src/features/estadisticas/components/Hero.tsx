import type { ReactNode } from 'react';
import { LOCALE_DE, useIdioma, useT } from '@/shared/i18n';
import { aCentimos, desdeCentimos, formatearEuros } from '@/shared/lib/dinero';
import { partesDe } from '@/shared/lib/fechas';
import { cx } from '@/shared/lib/cx';
import { mesDesde } from '../lib/formato';
import type { PeriodosComparacion } from '../lib/periodos';

/**
 * Tarjeta principal de cada pestaña (mismo aspecto que el resultado de Análisis): las cifras a la
 * izquierda y la evolución mensual a la derecha; en móvil, una debajo de otra.
 */
export function Hero({
  titulo,
  izquierda,
  derecha,
  testId,
  className,
}: {
  titulo: string;
  izquierda: ReactNode;
  derecha?: ReactNode;
  testId: string;
  className?: string;
}) {
  return (
    <section
      aria-label={titulo}
      data-testid={testId}
      className={cx(
        'grid overflow-hidden rounded-2xl border border-borde bg-superficie shadow-tarjeta',
        derecha !== undefined && 'lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]',
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-3 p-4 sm:p-6">{izquierda}</div>
      {derecha !== undefined && (
        <div className="flex min-w-0 flex-col gap-3 border-t border-borde p-4 sm:p-6 lg:border-t-0 lg:border-l">{derecha}</div>
      )}
    </section>
  );
}

/** La cifra grande del hero. */
export function CifraHero({ valor, tono = 'texto', testId }: { valor: string; tono?: 'texto' | 'positivo' | 'negativo'; testId?: string }) {
  return (
    <p
      data-testid={testId}
      className={cx(
        'cifras text-4xl leading-tight font-bold tracking-tight sm:text-5xl',
        tono === 'positivo' ? 'text-positivo' : tono === 'negativo' ? 'text-negativo' : 'text-texto',
      )}
    >
      {valor}
    </p>
  );
}

/** «Previsión a fin de mes ········ unos 1.465 €». */
export function FilaHero({ etiqueta, valor, ayuda, testId }: { etiqueta: ReactNode; valor: string; ayuda?: ReactNode; testId?: string }) {
  return (
    <div data-testid={testId} className="flex items-center justify-between gap-3 py-3 text-sm sm:text-base">
      <span className="flex min-w-0 items-center gap-1 text-apagado">
        {etiqueta}
        {ayuda}
      </span>
      <span className="cifras shrink-0 font-semibold text-texto">{valor}</span>
    </div>
  );
}

/**
 * «1.555,57 € menos que del 1 al 22 de noviembre» (mes en curso, mismo punto del mes anterior) o
 * «… que en noviembre» (mes cerrado). El importe y «más / menos» van en verde si es bueno y en rojo
 * si es malo; igual, «Lo mismo que …». Sin mes anterior: «Sin datos del mes anterior para comparar».
 */
export function LineaComparacion({
  actual,
  anterior,
  subirEsBueno,
  periodos,
  balance = false,
}: {
  actual: string;
  anterior: string | null;
  subirEsBueno: boolean;
  periodos: PeriodosComparacion;
  /** «Tu balance mejora 1.569,15 € frente al mismo punto de noviembre». */
  balance?: boolean;
}) {
  const t = useT('estadisticas');
  const { idioma } = useIdioma();
  const locale = LOCALE_DE[idioma];
  const tramo = periodos.anterior;
  if (anterior === null || tramo === null) {
    return (
      <p data-testid="linea-comparacion" className="text-sm text-apagado sm:text-base">
        {t('periodo.sinAnterior')}
      </p>
    );
  }
  const params = {
    mes: mesDesde(tramo.desde, locale),
    dia: String(partesDe(tramo.hasta).dia),
  };
  const que = t(periodos.enCurso ? 'hero.queEnCurso' : 'hero.queCerrado', params);
  const diferencia = aCentimos(actual) - aCentimos(anterior);
  if (diferencia === 0n) {
    return (
      <p data-testid="linea-comparacion" className="text-sm text-texto sm:text-base">
        {balance
          ? t('hero.balance.igual', {
              frente: t(periodos.enCurso ? 'hero.balance.frenteEnCurso' : 'hero.balance.frenteCerrado', params),
            })
          : t('hero.igual', { que })}
      </p>
    );
  }
  const sube = diferencia > 0n;
  const abs = desdeCentimos(sube ? diferencia : -diferencia);
  if (balance) {
    const frente = t(periodos.enCurso ? 'hero.balance.frenteEnCurso' : 'hero.balance.frenteCerrado', params);
    return (
      <p data-testid="linea-comparacion" className="text-sm text-texto sm:text-base">
        {t(sube ? 'hero.balance.mejora' : 'hero.balance.empeora')}{' '}
        <span className={cx('cifras font-semibold', sube ? 'text-positivo' : 'text-negativo')}>{formatearEuros(abs, locale)}</span> {frente}
      </p>
    );
  }
  return (
    <p data-testid="linea-comparacion" className="text-sm text-texto sm:text-base">
      <span className={cx('cifras font-semibold', sube === subirEsBueno ? 'text-positivo' : 'text-negativo')}>
        {t(sube ? 'hero.mas' : 'hero.menos', {
          importe: formatearEuros(abs, locale),
        })}
      </span>{' '}
      {que}
    </p>
  );
}
