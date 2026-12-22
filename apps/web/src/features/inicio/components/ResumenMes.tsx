import { Link } from 'react-router';
import { useIdioma, useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { aCentimos, formatearEuros } from '@/shared/lib/dinero';
import { enlaceMovimientos } from '@/shared/lib/enlaces';
import { inicioDeMes } from '@/shared/lib/fechas';
import { Card } from '@/shared/ui';
import type { ResumenPeriodo } from '../api/inicioApi';
import { fechasPatrimonio } from '../lib/patrimonio';

interface Props {
  hoy: string;
  /** Mes mostrado (cualquier día). */
  mes: string;
  /** Mes en curso: 1..hoy. Mes cerrado: el mes completo (sección 7). */
  resumenActual: ResumenPeriodo;
}

/** Signo del balance (sección 3) comparando céntimos exactos: verde > 0, rojo < 0, texto normal = 0. */
export function tonoBalance(balance: string): 'text-positivo' | 'text-negativo' | 'text-texto' {
  const c = aCentimos(balance);
  return c > 0n ? 'text-positivo' : c < 0n ? 'text-negativo' : 'text-texto';
}

interface ColumnaProps {
  titulo: string;
  enlace: string;
  valor: string;
  tono?: string;
  testid: string;
}

/**
 * Una columna: toda ella es el enlace a los movimientos que explican la cifra (F08), con al menos
 * 44 px de alto. Título pequeño y apagado, centrado sobre su importe. El importe nunca se recorta:
 * una sola línea, sin ellipsis, con un tamaño que se ajusta al ancho (clamp).
 */
function Columna({ titulo, enlace, valor, tono = 'text-texto', testid }: ColumnaProps) {
  const t = useT('inicio');
  return (
    <article data-testid={testid} className="min-w-0">
      <Link
        to={enlace}
        aria-label={t('kpi.enlaceColumna', { titulo, valor })}
        className="flex min-h-11 flex-col items-center justify-center rounded-xl px-1 py-2.5 text-center hover:bg-superficie-2 focus-visible:outline-2 focus-visible:outline-acento lg:min-h-0 lg:flex-row lg:items-baseline lg:gap-1.5 lg:rounded-lg lg:px-4 lg:py-1.5 lg:text-sm lg:whitespace-nowrap lg:hover:bg-superficie"
      >
        <h3 className="max-w-full text-[13px] text-apagado lg:text-sm">{titulo}</h3>
        <p
          data-testid={`${testid}-valor`}
          className={cx(
            'cifras text-[clamp(0.8125rem,4.2vw,1.125rem)] font-semibold tracking-tight whitespace-nowrap lg:text-sm',
            tono,
          )}
        >
          {valor}
        </p>
      </Link>
    </article>
  );
}

/**
 * Resumen del mes en una tarjeta baja: Ingresos | Gasto neto | Balance (sección 3), tres columnas
 * iguales con divisores. En escritorio (lg), una sola línea con la forma del selector
 * Gastos/Ingresos/Balance de Estadísticas (mismo borde, fondo, radio y alto que SegmentedControl):
 * «Ingresos 16,43 € | Gasto neto … | Balance …», del ancho de su contenido (nunca se corta). El balance va en verde si es positivo, en rojo si es negativo y en el
 * color del texto si es 0. El balance nunca se mezcla con el patrimonio (sección 4).
 */
export function ResumenMes({ hoy, mes, resumenActual }: Props) {
  const t = useT('inicio');
  const { locale } = useIdioma();
  const { fecha } = fechasPatrimonio(mes, hoy);
  // Tramo de las cifras del mes: del día 1 a la fecha de referencia (hoy o el último día).
  const periodo = { desde: inicioDeMes(fecha), hasta: fecha };

  return (
    <Card
      as="section"
      sinPadding
      aria-label={t('kpi.region')}
      className="p-1 lg:w-max lg:rounded-xl lg:bg-superficie-2 lg:shadow-none"
      data-testid="resumen-mes"
    >
      <div className="grid grid-cols-3 divide-x divide-borde lg:flex lg:items-center">
        <Columna
          testid="kpi-ingresos"
          titulo={t('kpi.ingresos')}
          enlace={enlaceMovimientos({ tipo: 'ingreso', ...periodo })}
          valor={formatearEuros(resumenActual.ingresos, locale)}
        />
        <Columna
          testid="kpi-gastos"
          titulo={t('kpi.gastoNeto')}
          // Sin filtro de tipo: el gasto neto incluye devoluciones. Movimientos enseña para este
          // tramo cómo se llega a esta cifra (ConciliacionGastosNetos).
          enlace={enlaceMovimientos(periodo)}
          valor={formatearEuros(resumenActual.gastos_netos, locale)}
        />
        <Columna
          testid="kpi-balance"
          titulo={t('kpi.balance')}
          enlace={enlaceMovimientos(periodo)}
          valor={formatearEuros(resumenActual.balance, locale, { signo: 'siempre' })}
          tono={tonoBalance(resumenActual.balance)}
        />
      </div>
    </Card>
  );
}
