import { useIdioma } from '@/shared/i18n';
import { aCentimos, desdeCentimos, formatearEuros } from '@/shared/lib/dinero';
import { cx } from '@/shared/lib/cx';
import { etiquetaMes, mesCorto } from '../lib/formato';
import { proporcion } from '../lib/agregaciones';
import { TablaAccesible } from './TablaAccesible';

export interface PuntoMes {
  /** Día 1 del mes. */
  mes: string;
  /** Importe del mes (SQL). */
  importe: string;
}

interface Props {
  meses: readonly PuntoMes[];
  /** Mes elegido en la pantalla: su barra va en acento (en balance, en negrita). */
  mesElegido: string;
  /** gastos / ingresos: barras desde el cero. balance: positivo arriba, negativo abajo. */
  modo: 'gastos' | 'ingresos' | 'balance';
  /** Solo gastos y mes en curso: la previsión, en contorno discontinuo sobre la barra del mes. */
  prevision?: string | null | undefined;
  /** Nombre de la tabla accesible y de su columna de importes. */
  titulo: string;
  columnaMes: string;
  columna: string;
  /** Mes en curso y su aclaración en la tabla («hasta hoy»). */
  mesEnCurso?: string | undefined;
  sufijoEnCurso?: string | undefined;
  /** Fila de la previsión en la tabla accesible («Previsión a fin de mes»). */
  etiquetaPrevision?: string | undefined;
  /** Llena el alto del contenedor (columna derecha del hero en escritorio). */
  llenar?: boolean;
  className?: string;
}

/** '127440' céntimos → '1.274' (sin € ni decimales): la cifra encima de cada barra. */
function cifraCorta(importe: string, locale: string, conSigno: boolean): string {
  const c = aCentimos(importe);
  const abs = c < 0n ? -c : c;
  const euros = (abs + 50n) / 100n;
  const texto = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
    useGrouping: 'always',
  }).format(euros.toString() as Intl.StringNumericLiteral);
  if (!conSigno || euros === 0n) return texto;
  return `${c < 0n ? '−' : '+'}${texto}`;
}

const mayor = (valores: bigint[]) => valores.reduce((a, b) => (b > a ? b : a), 0n);

/**
 * Los últimos meses en barras con su cifra siempre a la vista, para el hero de cada pestaña (sin
 * puntero ni teclado: no hay nada oculto que recorrer). La tabla accesible da los importes exactos.
 * Meses pasados en el color neutro de dato (--k-gasto), el elegido en acento. En balance,
 * positivo hacia arriba y negativo hacia abajo. Alturas en céntimos `bigint` (solo dibujo).
 */
export function GraficoSeisMeses({
  meses,
  mesElegido,
  modo,
  prevision,
  titulo,
  columnaMes,
  columna,
  mesEnCurso,
  sufijoEnCurso,
  etiquetaPrevision,
  llenar = false,
  className,
}: Props) {
  const { locale } = useIdioma();
  const balance = modo === 'balance';
  const prev = prevision != null && !balance ? prevision : null;
  const centimos = meses.map((m) => aCentimos(m.importe));
  const maxPos = mayor([...centimos, ...(prev !== null ? [aCentimos(prev)] : [])]);
  const maxNeg = mayor(centimos.map((c) => -c));
  // Fracción del alto para las barras; el resto queda para las cifras de arriba (y de abajo).
  const util = maxNeg > 0n ? 0.62 : 0.78;
  const total = maxPos + maxNeg;
  const altura = (v: string) => (total === 0n ? 0 : (proporcion(v, total) / 100) * util);
  const cero = maxNeg > 0n ? 0.17 + altura(desdeCentimos(maxNeg)) : 0;
  const pct = (f: number) => `${f * 100}%`;

  return (
    <div className={cx('flex min-w-0 flex-col', llenar && 'h-full', className)}>
      <div aria-hidden="true" className={cx('relative flex gap-2 sm:gap-3', llenar ? 'min-h-40 flex-1' : 'h-40')}>
        {maxNeg > 0n && <span className="absolute inset-x-0 border-t border-borde-fuerte" style={{ bottom: pct(cero) }} />}
        {meses.map((m, i) => {
          const c = centimos[i] ?? 0n;
          const elegido = m.mes === mesElegido;
          const negativo = c < 0n;
          const alto = altura(m.importe);
          const altoPrev = elegido && prev !== null && aCentimos(prev) > c ? altura(prev) : null;
          const color = balance ? (negativo ? 'bg-negativo' : 'bg-positivo') : elegido ? 'bg-acento' : 'bg-gasto';
          const cima = cero + Math.max(alto, altoPrev ?? 0);
          return (
            <div key={m.mes} data-testid="barra-seis-meses" data-mes={m.mes} className="relative flex min-w-0 flex-1 justify-center">
              <div className="relative h-full w-full max-w-16">
                {altoPrev !== null && (
                  <span
                    data-testid="prevision-mes"
                    className="absolute inset-x-0 rounded-t-md border-2 border-dashed border-acento"
                    style={{ bottom: pct(cero), height: pct(altoPrev) }}
                  />
                )}
                <span
                  className={cx(
                    'absolute inset-x-0',
                    negativo ? 'rounded-b-md' : 'rounded-t-md',
                    color,
                    // Meses pasados al 60 % de color; el elegido, pleno.
                    !elegido && 'opacity-60',
                  )}
                  style={negativo ? { bottom: pct(cero - alto), height: pct(alto) } : { bottom: pct(cero), height: pct(alto) }}
                />
                <span
                  className={cx(
                    'cifras absolute -inset-x-2 text-center text-[11px] whitespace-nowrap sm:text-xs',
                    elegido ? 'font-semibold text-texto' : 'text-apagado',
                    balance && (negativo ? 'text-negativo' : 'text-positivo'),
                  )}
                  style={negativo ? { top: `calc(${pct(1 - cero + alto)} + 2px)` } : { bottom: `calc(${pct(cima)} + 2px)` }}
                >
                  {cifraCorta(m.importe, locale, balance)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <div aria-hidden="true" className={cx('flex gap-2 pt-1.5 sm:gap-3', maxNeg === 0n && 'border-t border-borde-fuerte')}>
        {meses.map((m) => (
          <span
            key={m.mes}
            className={cx('flex-1 text-center text-xs sm:text-sm', m.mes === mesElegido ? 'font-semibold text-texto' : 'text-apagado')}
          >
            {mesCorto(m.mes, locale).replace(/\.$/, '')}
          </span>
        ))}
      </div>
      <TablaAccesible caption={titulo}>
        <thead>
          <tr>
            <th scope="col">{columnaMes}</th>
            <th scope="col">{columna}</th>
          </tr>
        </thead>
        <tbody>
          {meses.map((m) => (
            <tr key={m.mes}>
              <th scope="row">
                {etiquetaMes(m.mes, locale)}
                {m.mes === mesEnCurso && sufijoEnCurso !== undefined && ` (${sufijoEnCurso})`}
              </th>
              <td>{formatearEuros(m.importe, locale, balance ? { signo: 'siempre' } : {})}</td>
            </tr>
          ))}
          {prev !== null && (
            <tr>
              <th scope="row">{etiquetaPrevision ?? etiquetaMes(mesElegido, locale)}</th>
              <td>{formatearEuros(prev, locale)}</td>
            </tr>
          )}
        </tbody>
      </TablaAccesible>
    </div>
  );
}
