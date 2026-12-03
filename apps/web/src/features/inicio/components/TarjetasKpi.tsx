import { useIdioma, useT } from '@/shared/i18n';
import {
  aCentimos,
  compararImportes,
  formatearEuros,
  formatearPorcentaje,
  variacionImporte as diferenciaBalance,
  variacionPorcentual,
} from '@/shared/lib/dinero';
import { lecturaAhorro } from '@/shared/lib/ahorro';
import { enlaceMovimientos } from '@/shared/lib/enlaces';
import { formatearFecha, inicioDeMes } from '@/shared/lib/fechas';
import { AyudaGrafico, type Tendencia, type VariacionStat } from '@/shared/ui';
import type { ResumenPeriodo } from '../api/inicioApi';
import { restarImportes } from '../lib/calculos';
import type { CuentaDesglose } from '../lib/desglose';
import { fechasPatrimonio } from '../lib/patrimonio';
import { DesgloseCuentas } from './DesgloseCuentas';
import { KpiMes } from './KpiMes';

interface Props {
  hoy: string;
  /** Mes mostrado (día 1). Por defecto, el de hoy (mes en curso). */
  mes?: string | undefined;
  /**
   * Patrimonio al cierre de la fecha de la tarjeta (hoy, o el último día del mes cerrado) y de su
   * base (sección 7, «Tarjeta de patrimonio de Inicio»): en curso, d' del mes anterior; mes
   * cerrado, el último día del mes anterior. Las dos fechas salen de `fechasPatrimonio`.
   */
  patrimonioHoy: string | null;
  patrimonioAnterior: string | null;
  /** Mes en curso: 1..hoy y 1..d'. Mes cerrado: mes completo y mes anterior completo (sección 7). */
  resumenActual: ResumenPeriodo;
  resumenAnterior: ResumenPeriodo | null;
  /**
   * Cuentas con su valor (SQL) al cierre de la fecha de referencia, para el desglose bajo el
   * patrimonio (mientras cargan, o si fallan, no hay desglose).
   */
  cuentas?: readonly CuentaDesglose[] | undefined;
}

const TENDENCIA: Record<-1 | 0 | 1, Tendencia> = { [-1]: 'baja', 0: 'igual', 1: 'sube' };

/**
 * Resumen del mes: Patrimonio · Ingresos · Gastos netos · Balance.
 * - En curso: patrimonio a hoy frente a d', ingresos, gastos netos y balance de 1..hoy vs 1..d'.
 * - Cerrado: patrimonio al cierre del mes frente al cierre del mes anterior (cierre frente a
 *   cierre; ver lib/patrimonio.ts), y el mes completo frente al anterior completo.
 * El patrimonio dice sus dos fechas junto a la diferencia («30/09/2026 frente a 31/08/2026»); sin
 * patrimonio en la base no hay comparación y no se cita esa fecha. Las cifras del mes solo llevan
 * su variación: con qué se comparan se dice UNA vez en la cabecera de Inicio.
 * Móvil: UNA tarjeta, el patrimonio grande arriba (con su desglose) y debajo una lista compacta.
 * Escritorio: dos tarjetas del mismo ancho que las de debajo. A un lado el patrimonio con sus
 * cuentas (lo que tienes); al otro el mes (lo que ha pasado): Ingresos, Gastos netos y, separado
 * como resultado, el Balance. La altura la marca el patrimonio. Las categorías no se repiten aquí:
 * están en el reparto por categoría.
 * Color por significado (sección 8): que suban los gastos es rojo. Base 0 o sin datos →
 * «Sin datos del mes anterior». El balance (sección 3) no se mezcla con el patrimonio (sección 4);
 * su ahorro (%) viene de SQL y es «—» si los ingresos son 0.
 */
export function TarjetasKpi({
  hoy,
  mes: mesMostrado,
  patrimonioHoy,
  patrimonioAnterior,
  resumenActual,
  resumenAnterior,
  cuentas,
}: Props) {
  const t = useT('inicio');
  const tc = useT('common');
  const { locale } = useIdioma();
  const enCurso = mesMostrado === undefined || inicioDeMes(mesMostrado) === inicioDeMes(hoy);
  const { fecha, base } = fechasPatrimonio(mesMostrado ?? hoy, hoy);
  // Tasa de ahorro solo entre −100 % y 100 % (reglas §3, cambio del 02/11/2026).
  const ahorro = lecturaAhorro(resumenActual.ingresos, resumenActual.ahorro_pct);
  // Tramo de las cifras del mes: del día 1 a la fecha de referencia (hoy o el último día).
  const periodo = { desde: inicioDeMes(fecha), hasta: fecha };

  const variacionImporte = (
    actual: string,
    anterior: string | null,
    subirEsBueno: boolean,
  ): VariacionStat | undefined => {
    const pct = variacionPorcentual(actual, anterior);
    if (pct === null || anterior === null) return undefined;
    return {
      texto: formatearPorcentaje(pct, locale, { signo: 'siempre' }),
      tendencia: TENDENCIA[compararImportes(actual, anterior)],
      subirEsBueno,
    };
  };

  // Patrimonio (sección 7): la diferencia en euros siempre y, si patrimonio(base) > 0, también el
  // %, con las dos fechas comparadas al lado. Así «−107,73 €» se puede poner junto al balance sin
  // confundir una cifra con la otra (F10).
  const fechaCorta = (f: string) => formatearFecha(f, locale, 'corta');
  let variacionPatrimonio: VariacionStat | undefined;
  if (patrimonioHoy !== null && patrimonioAnterior !== null) {
    const euros = formatearEuros(restarImportes(patrimonioHoy, patrimonioAnterior), locale, { signo: 'siempre' });
    const pct =
      aCentimos(patrimonioAnterior) > 0n
        ? formatearPorcentaje(variacionPorcentual(patrimonioHoy, patrimonioAnterior), locale, { signo: 'siempre' })
        : null;
    variacionPatrimonio = {
      texto: pct === null ? euros : `${euros} (${pct})`,
      tendencia: TENDENCIA[compararImportes(patrimonioHoy, patrimonioAnterior)],
      contexto: t('kpi.patrimonioFechas', { fecha: fechaCorta(fecha), base: fechaCorta(base) }),
    };
  }

  const sinAnterior = t('kpi.sinAnterior');
  const ingresos = variacionImporte(resumenActual.ingresos, resumenAnterior?.ingresos ?? null, true);
  const gastos = variacionImporte(resumenActual.gastos_netos, resumenAnterior?.gastos_netos ?? null, false);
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
  const balanceNegativo = aCentimos(resumenActual.balance) < 0n;

  return (
    <section
      aria-label={t('kpi.region')}
      className="grid grid-cols-1 rounded-2xl border border-borde bg-superficie p-4 shadow-tarjeta lg:grid-cols-2 lg:gap-5 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none"
    >
      <KpiMes
        titulo={t('kpi.patrimonio', { fecha: fechaCorta(fecha) })}
        valor={patrimonioHoy !== null ? formatearEuros(patrimonioHoy, locale) : t('kpi.sinValor')}
        {...(variacionPatrimonio ? { variacion: variacionPatrimonio } : { pie: sinAnterior })}
        // Patrimonio y balance miden ventanas y cosas distintas (secciones 3–5): se explica aquí (F10).
        ayuda={
          <AyudaGrafico
            alinear="izquierda"
            // Sin comparación no se cita la fecha base: puede ser un día sin datos (B-04).
            definicion={
              variacionPatrimonio
                ? t('kpi.patrimonioAyuda', { fecha: fechaCorta(fecha), anterior: fechaCorta(base) })
                : t('kpi.patrimonioAyudaSinBase', { fecha: fechaCorta(fecha) })
            }
          />
        }
        destacado
      >
        {cuentas !== undefined && <DesgloseCuentas cuentas={cuentas} fecha={fecha} />}
      </KpiMes>
      {/* En el móvil `contents`: sus tres cifras son filas de la tarjeta única. En escritorio, una tarjeta. */}
      <div
        className="contents lg:flex lg:flex-col lg:justify-center lg:rounded-2xl lg:border lg:border-borde lg:bg-superficie lg:px-5 lg:py-2 lg:shadow-tarjeta"
      >
        <KpiMes
          agrupado
          titulo={t('kpi.ingresos')}
          enlace={enlaceMovimientos({ tipo: 'ingreso', ...periodo })}
          etiquetaEnlace={t('kpi.verMovimientos')}
          valor={formatearEuros(resumenActual.ingresos, locale)}
          {...(ingresos ? { variacion: ingresos } : { pie: sinAnterior })}
        />
        <KpiMes
          agrupado
          titulo={t('kpi.gastos')}
          // Sin filtro de tipo: el gasto neto incluye devoluciones. Movimientos enseña para este
          // tramo cómo se llega a esta cifra (por fecha de compra) desde los gastos menos las
          // devoluciones abonadas en el tramo (fecha real), con las devoluciones que cruzan de
          // periodo (ConciliacionGastosNetos).
          enlace={enlaceMovimientos(periodo)}
          etiquetaEnlace={t('kpi.verMovimientos')}
          valor={formatearEuros(resumenActual.gastos_netos, locale)}
          {...(gastos ? { variacion: gastos } : { pie: sinAnterior })}
        />
        <KpiMes
          agrupado
          resultado
          titulo={t('kpi.balance')}
          enlace={enlaceMovimientos(periodo)}
          etiquetaEnlace={t('kpi.verMovimientos')}
          valor={formatearEuros(resumenActual.balance, locale, { signo: 'siempre' })}
          {...(balanceNegativo && { tonoValor: 'negativo' as const })}
          {...(balance ? { variacion: balance } : { pie: sinAnterior })}
        >
          <p data-testid="kpi-ahorro" className="mt-1 text-[13px] text-apagado">
            {ahorro.tipo === 'porcentaje'
              ? t('kpi.ahorro', { porcentaje: formatearPorcentaje(ahorro.porcentaje, locale) })
              : ahorro.tipo === 'sinIngresos'
                ? t('kpi.ahorroSinIngresos', { motivo: tc('ahorro.sinIngresos') })
                : tc(enCurso ? 'ahorro.fueraDeRango' : 'ahorro.fueraDeRangoCerrado')}
          </p>
        </KpiMes>
      </div>
    </section>
  );
}
