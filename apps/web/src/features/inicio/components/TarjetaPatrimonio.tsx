import { useId, type ReactNode } from 'react';
import { useIdioma, useT } from '@/shared/i18n';
import { aCentimos, compararImportes, formatearEuros, formatearPorcentaje, variacionPorcentual } from '@/shared/lib/dinero';
import { cx } from '@/shared/lib/cx';
import { formatearFecha, partesDe } from '@/shared/lib/fechas';
import { Card, type VariacionStat } from '@/shared/ui';
import { AyudaPatrimonio } from './AyudaPatrimonio';
import { restarImportes } from '../lib/calculos';

/** '2026-11-16' → «16 de noviembre» (es) / «November 16» (en) / «16 de novembre» (ca). */
function diaMesLargo(fecha: string, locale: string): string {
  const { anio, mes, dia } = partesDe(fecha);
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(anio, mes - 1, dia)),
  );
}
import { fechasPatrimonio } from '../lib/patrimonio';
import { TENDENCIA, Variacion } from './Variacion';

interface Props {
  hoy: string;
  /** Mes mostrado (cualquier día). */
  mes: string;
  /**
   * Patrimonio al cierre de la fecha de la tarjeta y de su base (sección 7, «Tarjeta de
   * patrimonio de Inicio»). Las dos fechas salen de `fechasPatrimonio`.
   */
  patrimonioHoy: string | null;
  patrimonioAnterior: string | null;
  /** Solo en escritorio (lg): arriba a la derecha, junto al título (la leyenda del gráfico). */
  leyenda?: ReactNode;
  className?: string;
}

/**
 * Tarjeta de patrimonio de Inicio (sección 7): «Patrimonio a [fecha]» con su (i), la cifra
 * centrada y, debajo, la flecha con la diferencia en euros y, si la base es > 0, el %.
 * - Mes cerrado: cierre del mes frente al cierre del mes anterior.
 * - Mes en curso: hoy frente a d' (el mismo día del mes anterior o, si ese mes es más corto, su
 *   último día).
 * Las dos fechas comparadas y la regla se explican dentro del (i), no en una línea visible.
 * Sin patrimonio en la fecha base no hay comparación y no se cita esa fecha (B-04).
 * El patrimonio no es el balance del mes (secciones 3–5): también se explica en el (i) (F10).
 * Escritorio (lg): título a la izquierda (con `leyenda` a la derecha) y la cifra a la izquierda
 * con la variación en su misma línea. En móvil, todo centrado (sin cambios).
 */
export function TarjetaPatrimonio({ hoy, mes, patrimonioHoy, patrimonioAnterior, leyenda, className }: Props) {
  const t = useT('inicio');
  const { locale } = useIdioma();
  const idTitulo = useId();
  const { fecha, base, enCurso } = fechasPatrimonio(mes, hoy);
  const fechaCorta = (f: string) => formatearFecha(f, locale, 'corta');

  let variacion: VariacionStat | undefined;
  if (patrimonioHoy !== null && patrimonioAnterior !== null) {
    // «+366,71 € (+28,7 %) frente al 16 de noviembre»: la fecha es la base real (fechasPatrimonio).
    // Con base ≤ 0 no hay %: solo la diferencia en euros.
    const euros = formatearEuros(restarImportes(patrimonioHoy, patrimonioAnterior), locale, { signo: 'siempre' });
    const pct =
      aCentimos(patrimonioAnterior) > 0n
        ? formatearPorcentaje(variacionPorcentual(patrimonioHoy, patrimonioAnterior), locale, { signo: 'siempre' })
        : null;
    variacion = {
      texto: t('kpi.variacionFrente', { cifra: pct === null ? euros : `${euros} (${pct})`, fecha: diaMesLargo(base, locale) }),
      tendencia: TENDENCIA[compararImportes(patrimonioHoy, patrimonioAnterior)],
    };
  }

  const ayuda = variacion
    ? t(enCurso ? 'kpi.patrimonioAyudaEnCurso' : 'kpi.patrimonioAyudaCerrado', {
        fecha: fechaCorta(fecha),
        anterior: fechaCorta(base),
      })
    : t('kpi.patrimonioAyudaSinBase', { fecha: fechaCorta(fecha) });

  return (
    <Card
      as="section"
      aria-labelledby={idTitulo}
      className={cx('flex flex-col items-center text-center lg:items-stretch lg:text-left', className)}
    >
      {/* relative: el texto del (i) se abre a todo el ancho de la tarjeta, sin salirse de la pantalla. */}
      <div className="relative flex w-full items-center justify-center gap-1 lg:justify-start">
        <h2 id={idTitulo} className="text-sm text-apagado">{t('kpi.patrimonio', { fecha: fechaCorta(fecha) })}</h2>
        <AyudaPatrimonio definicion={ayuda} />
        {leyenda !== undefined && <span className="ml-auto hidden lg:flex">{leyenda}</span>}
      </div>
      {/* Escritorio: la cifra y, en la misma línea a su derecha, la variación. Móvil: una debajo de otra. */}
      <div className="flex flex-col items-center lg:flex-row lg:items-baseline lg:gap-4">
        <p
          data-testid="patrimonio-valor"
          className="cifras mt-1 max-w-full text-4xl font-semibold tracking-tight text-texto lg:text-2xl xl:text-3xl"
        >
          {patrimonioHoy !== null ? formatearEuros(patrimonioHoy, locale) : t('kpi.sinValor')}
        </p>
        <p data-testid="patrimonio-variacion" className="mt-1 text-[13px] lg:text-sm">
          {variacion ? <Variacion variacion={variacion} /> : <span className="text-apagado">{t('kpi.sinAnterior')}</span>}
        </p>
      </div>
    </Card>
  );
}
