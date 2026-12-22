import { Card, EmptyState } from '@/shared/ui';
import { LOCALE_DE, useIdioma, useT } from '@/shared/i18n';
import { aCentimos, formatearEuros } from '@/shared/lib/dinero';
import { cx } from '@/shared/lib/cx';
import type { ResumenMes, ResumenPeriodo } from '../api/estadisticasApi';
import { capitalizar, etiquetaMes, mesCorto } from '../lib/formato';

interface Props {
  /** Meses (resumen_mensual, SQL), en orden cronológico; se muestran del más reciente al más antiguo. */
  meses: readonly ResumenMes[];
  /** Total de esos meses (resumen_periodo del mismo rango, SQL); null mientras carga. */
  total: ResumenPeriodo | null;
  mesEnCurso: string;
}

const tono = (v: string) => {
  const c = aCentimos(v);
  return c < 0n ? 'text-negativo' : c > 0n ? 'text-positivo' : 'text-texto';
};

/**
 * «Lo que entró y lo que salió»: ingresos, gastos netos y balance de los últimos meses y su total,
 * en una tabla de verdad (lectores de pantalla incluidos). Todo sale de SQL.
 */
export function TablaBalance({ meses, total, mesEnCurso }: Props) {
  const t = useT('estadisticas');
  const { idioma } = useIdioma();
  const locale = LOCALE_DE[idioma];
  const titulo = t('tablaBalance.titulo');
  const euros = (v: string) => formatearEuros(v, locale);
  const conSigno = (v: string) => formatearEuros(v, locale, { signo: 'siempre' });
  const celda = 'py-3 text-right sm:py-3.5';

  return (
    <Card titulo={titulo} data-testid="tabla-balance">
      {meses.length === 0 ? (
        <EmptyState titulo={t('balance.vacio')} className="py-6" />
      ) : (
        <table className="cifras w-full table-fixed text-[13px] sm:text-base">
          <caption className="sr-only">{titulo}</caption>
          <thead className="text-apagado">
            <tr className="border-b border-borde">
              <th scope="col" className="w-[17%] py-2 text-left font-normal">
                {t('tabla.mes')}
              </th>
              <th scope="col" className="py-2 text-right font-normal">
                {t('tabla.ingresos')}
              </th>
              <th scope="col" className="py-2 text-right font-normal">
                {t('tablaBalance.gastos')}
              </th>
              <th scope="col" className="py-2 text-right font-normal">
                {t('tabla.balance')}
              </th>
            </tr>
          </thead>
          <tbody>
            {[...meses].reverse().map((m) => (
              <tr key={m.mes} className="border-b border-borde text-texto">
                <th scope="row" className="py-3 text-left font-normal sm:py-3.5">
                  <abbr title={etiquetaMes(m.mes, locale)} className="no-underline">
                    {capitalizar(mesCorto(m.mes, locale).replace(/\.$/, ''))}
                  </abbr>
                  {m.mes === mesEnCurso && <span className="sr-only"> ({t('balance.hastaHoy')})</span>}
                </th>
                <td className={celda}>{euros(m.ingresos)}</td>
                <td className={celda}>{euros(m.gastos_netos)}</td>
                <td className={cx(celda, 'font-semibold', tono(m.balance))}>{conSigno(m.balance)}</td>
              </tr>
            ))}
          </tbody>
          {total !== null && (
            <tfoot className="font-semibold text-texto">
              <tr>
                <th scope="row" className="py-3 text-left sm:py-3.5">
                  {t('tablaBalance.total')}
                </th>
                <td className={celda}>{euros(total.ingresos)}</td>
                <td className={celda}>{euros(total.gastos_netos)}</td>
                <td className={cx(celda, tono(total.balance))}>{conSigno(total.balance)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      )}
    </Card>
  );
}
