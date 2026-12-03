import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { useIdioma, useT } from '@/shared/i18n';
import { lecturaAhorro } from '@/shared/lib/ahorro';
import { cx } from '@/shared/lib/cx';
import {
  aCentimos,
  compararImportes,
  formatearEuros,
  formatearPorcentaje,
  variacionImporte as diferenciaBalance,
  variacionPorcentual,
} from '@/shared/lib/dinero';
import { enlaceMovimientos } from '@/shared/lib/enlaces';
import { inicioDeMes } from '@/shared/lib/fechas';
import { Card, type VariacionStat } from '@/shared/ui';
import type { ResumenPeriodo } from '../api/inicioApi';
import { fechasPatrimonio } from '../lib/patrimonio';
import { TENDENCIA, Variacion } from './Variacion';

interface Props {
  hoy: string;
  /** Mes mostrado (cualquier día). */
  mes: string;
  /** Mes en curso: 1..hoy y 1..d'. Mes cerrado: mes completo y mes anterior completo (sección 7). */
  resumenActual: ResumenPeriodo;
  resumenAnterior: ResumenPeriodo | null;
}

/** Signo del balance (sección 3) comparando céntimos exactos: verde > 0, rojo < 0, texto normal = 0. */
export function tonoBalance(balance: string): 'text-positivo' | 'text-negativo' | 'text-texto' {
  const c = aCentimos(balance);
  return c > 0n ? 'text-positivo' : c < 0n ? 'text-negativo' : 'text-texto';
}

interface ColumnaProps {
  titulo: string;
  enlace: string;
  etiquetaEnlace: string;
  valor: string;
  tono?: string;
  variacion: VariacionStat | undefined;
  sinAnterior: string;
  testid: string;
  children?: ReactNode;
}

/**
 * Una columna del resumen: título (enlace a los movimientos que explican la cifra, F08) centrado
 * sobre su importe y, debajo, la variación. El importe nunca se recorta: sin ellipsis ni
 * overflow, con un tamaño que se ajusta al ancho (clamp); las etiquetas sí pueden partirse.
 * Las tres columnas comparten filas (subgrid): si una etiqueta ocupa dos líneas, los importes
 * siguen alineados a la misma altura.
 */
function Columna({ titulo, enlace, etiquetaEnlace, valor, tono = 'text-texto', variacion, sinAnterior, testid, children }: ColumnaProps) {
  const corte = titulo.lastIndexOf(' ') + 1;
  const inicio = titulo.slice(0, corte);
  const ultima = titulo.slice(corte);
  return (
    <article
      data-testid={testid}
      className="row-span-4 grid min-w-0 grid-rows-subgrid content-start justify-items-center gap-0 text-center"
    >
      {/* En línea (no flex): en pantallas estrechas la etiqueta se parte en dos líneas en vez de desbordar. */}
      <h3 className="max-w-full self-end text-sm text-apagado">
        <Link
          to={enlace}
          title={etiquetaEnlace}
          className="rounded hover:text-texto hover:underline focus-visible:outline-2 focus-visible:outline-acento"
        >
          {inicio}
          {/*
            La última palabra lleva la flecha pegada (nunca queda sola en una línea), pero en
            posición absoluta: fuera del flujo, así el texto queda centrado sobre su importe.
          */}
          <span className="relative whitespace-nowrap">
            {ultima}
            <ChevronRight aria-hidden="true" className="absolute top-1/2 left-full ml-0.5 size-3.5 -translate-y-1/2" />
          </span>
        </Link>
      </h3>
      <p
        data-testid={`${testid}-valor`}
        className={cx(
          'cifras mt-1 text-[clamp(0.8125rem,4.2vw,1.25rem)] font-semibold tracking-tight whitespace-nowrap lg:text-2xl',
          tono,
        )}
      >
        {valor}
      </p>
      {variacion ? (
        <p className="mt-0.5 max-w-full text-[clamp(0.6875rem,3.1vw,0.8125rem)]">
          <Variacion variacion={variacion} className="flex-wrap justify-center" />
        </p>
      ) : (
        <p className="mt-0.5 text-[clamp(0.6875rem,3.1vw,0.8125rem)] text-apagado">{sinAnterior}</p>
      )}
      {children}
    </article>
  );
}

/**
 * Resumen del mes en tres columnas iguales: Ingresos · Gasto neto · Balance (sección 3). Cada
 * una enlaza a sus movimientos y lleva su variación frente al mismo tramo del mes anterior
 * (sección 8: base 0 o sin datos → «Sin datos del mes anterior»). El balance va en verde si es
 * positivo, en rojo si es negativo y en el color del texto si es 0, y debajo su tasa de ahorro
 * (SQL; «—» si los ingresos son 0). El balance nunca se mezcla con el patrimonio (sección 4).
 */
export function ResumenMes({ hoy, mes, resumenActual, resumenAnterior }: Props) {
  const t = useT('inicio');
  const tc = useT('common');
  const { locale } = useIdioma();
  const { fecha, enCurso } = fechasPatrimonio(mes, hoy);
  // Tramo de las cifras del mes: del día 1 a la fecha de referencia (hoy o el último día).
  const periodo = { desde: inicioDeMes(fecha), hasta: fecha };
  const ahorro = lecturaAhorro(resumenActual.ingresos, resumenActual.ahorro_pct);

  const variacion = (actual: string, anterior: string | null, subirEsBueno: boolean): VariacionStat | undefined => {
    const pct = variacionPorcentual(actual, anterior);
    if (pct === null || anterior === null) return undefined;
    return {
      texto: formatearPorcentaje(pct, locale, { signo: 'siempre' }),
      tendencia: TENDENCIA[compararImportes(actual, anterior)],
      subirEsBueno,
    };
  };

  // Balance (puede ser ≤ 0): la diferencia en euros y el % solo con las dos bases > 0 (sección 8,
  // cambio del 27/10/2026); de +243 € a −204 € no se lee «−183,9 %».
  let balance: VariacionStat | undefined;
  if (resumenAnterior !== null) {
    const { diferencia, porcentaje } = diferenciaBalance(resumenActual.balance, resumenAnterior.balance);
    const euros = formatearEuros(diferencia, locale, { signo: 'siempre' });
    balance = {
      texto: porcentaje === null ? euros : `${euros} (${formatearPorcentaje(porcentaje, locale, { signo: 'siempre' })})`,
      tendencia: TENDENCIA[compararImportes(resumenActual.balance, resumenAnterior.balance)],
      subirEsBueno: true,
    };
  }

  const sinAnterior = t('kpi.sinAnterior');
  const etiquetaEnlace = t('kpi.verMovimientos');

  return (
    <Card as="section" sinPadding aria-label={t('kpi.region')} className="px-3 py-4 sm:p-5">
      <div className="grid grid-cols-3 grid-rows-[auto_auto_auto_auto] gap-x-2 sm:gap-x-4">
        <Columna
          testid="kpi-ingresos"
          titulo={t('kpi.ingresos')}
          enlace={enlaceMovimientos({ tipo: 'ingreso', ...periodo })}
          etiquetaEnlace={etiquetaEnlace}
          valor={formatearEuros(resumenActual.ingresos, locale)}
          variacion={variacion(resumenActual.ingresos, resumenAnterior?.ingresos ?? null, true)}
          sinAnterior={sinAnterior}
        />
        <Columna
          testid="kpi-gastos"
          titulo={t('kpi.gastos')}
          // Sin filtro de tipo: el gasto neto incluye devoluciones. Movimientos enseña para este
          // tramo cómo se llega a esta cifra (ConciliacionGastosNetos).
          enlace={enlaceMovimientos(periodo)}
          etiquetaEnlace={etiquetaEnlace}
          valor={formatearEuros(resumenActual.gastos_netos, locale)}
          // Que suban los gastos es rojo (sección 8).
          variacion={variacion(resumenActual.gastos_netos, resumenAnterior?.gastos_netos ?? null, false)}
          sinAnterior={sinAnterior}
        />
        <Columna
          testid="kpi-balance"
          titulo={t('kpi.balance')}
          enlace={enlaceMovimientos(periodo)}
          etiquetaEnlace={etiquetaEnlace}
          valor={formatearEuros(resumenActual.balance, locale, { signo: 'siempre' })}
          tono={tonoBalance(resumenActual.balance)}
          variacion={balance}
          sinAnterior={sinAnterior}
        >
          <p data-testid="kpi-ahorro" className="mt-1 text-[clamp(0.6875rem,3.1vw,0.8125rem)] text-apagado">
            {ahorro.tipo === 'porcentaje'
              ? t('kpi.ahorro', { porcentaje: formatearPorcentaje(ahorro.porcentaje, locale) })
              : ahorro.tipo === 'sinIngresos'
                ? t('kpi.ahorroSinIngresos', { motivo: tc('ahorro.sinIngresos') })
                : tc(enCurso ? 'ahorro.fueraDeRango' : 'ahorro.fueraDeRangoCerrado')}
          </p>
        </Columna>
      </div>
    </Card>
  );
}
