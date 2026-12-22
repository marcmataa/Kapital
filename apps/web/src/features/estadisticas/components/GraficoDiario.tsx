import { AyudaGrafico, Card, EtiquetasEje, FranjaDia, LineasEje } from '@/shared/ui';
import { LOCALE_DE, useIdioma, useT } from '@/shared/i18n';
import { useSeleccionGrafico } from '@/shared/hooks/useSeleccionGrafico';
import { aCentimos, formatearEuros } from '@/shared/lib/dinero';
import { tramoBarra, type EscalaEje } from '@/shared/lib/ejes';
import { formatearDiaMes, formatearFecha } from '@/shared/lib/fechas';
import { cx } from '@/shared/lib/cx';
import { compararDia, escalaDiaria, type DiaSerie } from '../lib/agregaciones';
import { TablaAccesible } from './TablaAccesible';

export type ModoDiario = 'gastos' | 'ingresos';

interface Props {
  dias: readonly DiaSerie[];
  /**
   * gastos: una barra por día con el gasto neto (gastos − devoluciones, sección 3; las devoluciones
   * vinculadas ya van en el día de su compra). ingresos: una barra por día con los ingresos reales.
   */
  modo: ModoDiario;
  /** «Octubre de 2026»: nombre de la tabla accesible. */
  nombreMes: string;
  /**
   * Total de cada día del mes anterior (fecha → importe, mismo criterio que las barras), para la
   * franja «±x € frente al 12 nov». null o ausente: sin comparación.
   */
  anterior?: ReadonlyMap<string, string> | null;
  className?: string;
}

const MARCAS_EJE = [1, 5, 10, 15, 20, 25];

/** «1 de diciembre» (es), «December 1» (en), «1 de desembre» (ca). */
const diaYMes = (fecha: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${fecha}T00:00:00Z`));

/** Día que se enseña al cargar: hoy (mes en curso) o el de mayor importe (mes cerrado). */
function diaInicial(dias: readonly DiaSerie[], valorDe: (d: DiaSerie) => string | null): number {
  const hoy = dias.findIndex((d) => d.hoy);
  if (hoy >= 0) return hoy;
  let mejor = 0;
  let mayor: bigint | null = null;
  dias.forEach((d, i) => {
    const v = valorDe(d);
    if (v === null) return;
    const c = aCentimos(v);
    if (mayor === null || c > mayor) {
      mayor = c;
      mejor = i;
    }
  });
  return mejor;
}

/**
 * Gráfico por día del mes con escala real desde 0 (ninguna barra se corta: todos los gastos cuentan
 * en su día) y, debajo, una franja FIJA con la fecha, el total y la diferencia con el mismo día del
 * mes anterior. La franja siempre enseña un día: al cargar, hoy (o el de mayor
 * gasto en un mes cerrado); cambia con el ratón, el dedo (`touch-action: pan-y`) o las flechas, y se
 * queda en el último elegido. Toda la columna del día es zona sensible. Alternativa accesible:
 * tabla oculta con todos los días.
 */
export function GraficoDiario({ dias, modo, nombreMes, anterior = null, className }: Props) {
  const t = useT('estadisticas');
  const { idioma } = useIdioma();
  const locale = LOCALE_DE[idioma];
  const gastos = modo === 'gastos';
  const valorDe = (d: DiaSerie): string | null => (d.datos === null ? null : gastos ? d.datos.gasto_neto : d.datos.ingresos);
  const escala = escalaDiaria(dias.map(valorDe));
  const ultimo = dias.length;
  const seleccion = useSeleccionGrafico({ total: ultimo, inicial: diaInicial(dias, valorDe) });
  const { indice } = seleccion;
  const elegido = dias[indice];

  const euros = (v: string) => formatearEuros(v, locale);
  const etiquetaDia = (d: DiaSerie) => formatearFecha(d.fecha, locale, 'media');
  const titulo = (d: DiaSerie) => (d.hoy ? t('diario.lectura.hoy', { fecha: etiquetaDia(d) }) : etiquetaDia(d));
  const valor = (d: DiaSerie) => {
    const v = valorDe(d);
    return v === null ? t('diario.lectura.futuro') : euros(v);
  };
  const tituloCard = t(gastos ? 'diario.tituloGastos' : 'diario.tituloIngresos', { mes: nombreMes });

  return (
    <Card
      titulo={tituloCard}
      className={className}
      accion={<AyudaGrafico unidad="dia" definicion={t(gastos ? 'ayuda.gastoNeto' : 'ayuda.ingresos')} />}
    >
      <div className="flex flex-col gap-4">
        <div
          role="slider"
          tabIndex={0}
          aria-label={t('diario.control')}
          aria-valuemin={1}
          aria-valuemax={ultimo}
          aria-valuenow={indice + 1}
          aria-valuetext={elegido ? `${titulo(elegido)} · ${valor(elegido)}` : undefined}
          onKeyDown={seleccion.alTeclado}
          className="flex min-w-0 gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
        >
          {/* Precios a la izquierda, como en Inicio. */}
          <EtiquetasEje escala={escala} locale={locale} className="h-[200px]" />
          <div aria-hidden="true" className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div
              data-testid="superficie-diario"
              className="relative flex h-[200px] cursor-crosshair touch-pan-y select-none"
              {...seleccion.superficie}
            >
              <LineasEje escala={escala} />
              {dias.map((d, i) => {
                const v = valorDe(d);
                return (
                  // Toda la columna es zona sensible (la posición sale del puntero sobre la superficie).
                  // El hueco entre barras sale del ancho de la barra (76 % de su columna), nunca de un
                  // padding en % (auditoría F01).
                  <div
                    key={d.dia}
                    data-dia={d.dia}
                    data-elegido={i === indice ? 'true' : undefined}
                    className="relative flex h-full min-w-0 flex-1 justify-center"
                  >
                    {v !== null && (
                      <Barra
                        valor={v}
                        escala={escala}
                        hoy={d.hoy}
                        activa={i === indice}
                        color={aCentimos(v) < 0n ? 'negativo' : gastos ? 'gasto' : 'ingreso'}
                      />
                    )}
                  </div>
                );
              })}
            </div>
            <div className="relative h-4 text-xs text-apagado">
              {[...MARCAS_EJE, ultimo].map((dia) => (
                <span key={dia} className="absolute -translate-x-1/2" style={{ left: `${((dia - 0.5) / ultimo) * 100}%` }}>
                  {dia}
                </span>
              ))}
            </div>
          </div>
        </div>
        {elegido && <Franja dia={elegido} valor={valorDe(elegido)} anterior={anterior} subirEsBueno={!gastos} locale={locale} />}
      </div>
      <TablaAccesible caption={tituloCard}>
        <thead>
          <tr>
            <th scope="col">{t('tabla.dia')}</th>
            <th scope="col">{t(gastos ? 'tabla.gastoNeto' : 'tabla.ingresos')}</th>
          </tr>
        </thead>
        <tbody>
          {dias.flatMap((d) => {
            const v = valorDe(d);
            return v === null
              ? []
              : [
                  <tr key={d.dia}>
                    <th scope="row">{etiquetaDia(d)}</th>
                    <td>
                      {euros(v)}
                      {d.hoy && ` (${t('diario.hoy')})`}
                    </td>
                  </tr>,
                ];
          })}
        </tbody>
      </TablaAccesible>
    </Card>
  );
}

/**
 * Franja FIJA bajo la gráfica (la misma que «Evolución de tu capital»): «12 de diciembre» (y
 * «, hoy») · total del día · «+87,62 € frente al 12 nov» (verde si es bueno, rojo si es malo;
 * «Igual que el 12 nov» en apagado). Sin ese día en el mes anterior, sin comparación. Día futuro:
 * «Sin datos todavía» y lo del mismo día del mes anterior.
 */
function Franja({
  dia,
  valor,
  anterior,
  subirEsBueno,
  locale,
}: {
  dia: DiaSerie;
  valor: string | null;
  anterior: ReadonlyMap<string, string> | null;
  subirEsBueno: boolean;
  locale: string;
}) {
  const t = useT('estadisticas');
  const comparacion = compararDia(dia.fecha, valor, anterior);
  const fecha = diaYMes(dia.fecha, locale);
  const detalle = (() => {
    switch (comparacion.tipo) {
      case 'diferencia': {
        const sube = aCentimos(comparacion.diferencia) > 0n;
        return (
          <>
            <span className={cx('cifras font-semibold', sube === subirEsBueno ? 'text-positivo' : 'text-negativo')}>
              {formatearEuros(comparacion.diferencia, locale, { signo: 'siempre' })}
            </span>{' '}
            {t('diario.franja.frente', { fecha: formatearDiaMes(comparacion.fechaAnterior, locale) })}
          </>
        );
      }
      case 'igual':
        return t('diario.franja.igual', { fecha: formatearDiaMes(comparacion.fechaAnterior, locale) });
      case 'futuro':
        return (
          <span className="cifras">
            {t('diario.franja.anterior', {
              fecha: formatearDiaMes(comparacion.fechaAnterior, locale),
              importe: formatearEuros(comparacion.anterior, locale),
            })}
          </span>
        );
      default:
        return '\u00a0';
    }
  })();
  return (
    <FranjaDia
      testId="franja-diario"
      titulo={dia.hoy ? t('diario.franja.hoy', { fecha }) : fecha}
      valor={valor === null ? t('diario.franja.futuro') : formatearEuros(valor, locale)}
      detalle={detalle}
    />
  );
}

const FONDO = {
  gasto: 'bg-gasto',
  ingreso: 'bg-ingreso',
  negativo: 'bg-negativo',
} as const;
const BORDE = {
  gasto: 'border-gasto',
  ingreso: 'border-ingreso',
  negativo: 'border-negativo',
} as const;

function Barra({
  valor,
  escala,
  hoy,
  activa,
  color,
}: {
  valor: string;
  escala: EscalaEje;
  hoy: boolean;
  /** Día elegido: en acento. */
  activa: boolean;
  color: keyof typeof FONDO;
}) {
  const negativo = color === 'negativo';
  const { abajo, alto } = tramoBarra(valor, escala);
  // Hoy (provisional): solo el contorno, con un mínimo visible aunque aún no haya gasto.
  const altoVisible = hoy ? Math.max(alto, 4) : alto;
  return (
    <span data-testid="columna-barra" className="relative h-full w-[76%] min-w-[2px]">
      <span
        data-provisional={hoy ? 'true' : undefined}
        className={cx(
          'absolute inset-x-0',
          negativo ? 'rounded-b-[3px]' : 'rounded-t-[3px]',
          hoy ? cx('border-[1.5px] border-dashed', activa ? 'border-acento' : BORDE[color]) : activa ? 'bg-acento' : FONDO[color],
        )}
        style={{ bottom: `${abajo}%`, height: `${altoVisible}%` }}
      />
    </span>
  );
}
