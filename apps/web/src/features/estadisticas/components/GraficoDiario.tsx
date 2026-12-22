import { AyudaGrafico, Card, EtiquetasEje, LineasEje } from '@/shared/ui';
import { LOCALE_DE, useIdioma, useT } from '@/shared/i18n';
import { useSeleccionGrafico } from '@/shared/hooks/useSeleccionGrafico';
import { aCentimos, formatearEuros } from '@/shared/lib/dinero';
import { tramoBarra, type EscalaEje } from '@/shared/lib/ejes';
import { formatearFecha } from '@/shared/lib/fechas';
import { cx } from '@/shared/lib/cx';
import { escalaDiaria, lineasDia, recortarLineas, type DiaSerie } from '../lib/agregaciones';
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
  /** Color de la categoría de cada movimiento (id → color), para el punto del detalle. */
  colores?: ReadonlyMap<string, string>;
  className?: string;
}

const MARCAS_EJE = [1, 5, 10, 15, 20, 25];
/** Movimientos del detalle: 5 en escritorio y 3 en móvil. */
const MAXIMO_ESCRITORIO = 5;
const MAXIMO_MOVIL = 3;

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
 * en su día) y un panel de detalle FIJO —a la derecha en escritorio, debajo en móvil— con la fecha,
 * el total y los movimientos del día. El panel siempre enseña un día: al cargar, hoy (o el de mayor
 * gasto en un mes cerrado); cambia con el ratón, el dedo (`touch-action: pan-y`) o las flechas, y se
 * queda en el último elegido. Toda la columna del día es zona sensible. Alternativa accesible:
 * tabla oculta con todos los días.
 */
export function GraficoDiario({ dias, modo, nombreMes, colores, className }: Props) {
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
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_290px] lg:gap-6">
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
        {elegido && <PanelDia dia={elegido} modo={modo} valor={valor(elegido)} colores={colores} locale={locale} />}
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
 * Detalle FIJO del día elegido: fecha y total; movimientos de mayor a menor (devoluciones en
 * negativo), hasta 5 en escritorio y 3 en móvil, y «y {n} más, {suma}». Alto constante: nada salta
 * al cambiar de día (en escritorio, el alto de la gráfica).
 */
function PanelDia({
  dia,
  modo,
  valor,
  colores,
  locale,
}: {
  dia: DiaSerie;
  modo: ModoDiario;
  valor: string;
  colores: ReadonlyMap<string, string> | undefined;
  locale: string;
}) {
  const t = useT('estadisticas');
  const euros = (v: string) => formatearEuros(v, locale);
  const lineas = dia.datos === null ? [] : lineasDia(dia.datos, modo);
  const escritorio = recortarLineas(lineas, MAXIMO_ESCRITORIO);
  const movil = recortarLineas(lineas, MAXIMO_MOVIL);
  const vacio = dia.datos !== null && lineas.length === 0;
  return (
    <div
      data-testid="panel-dia"
      aria-live="polite"
      className="flex h-[11.5rem] flex-col gap-1.5 overflow-hidden rounded-xl bg-superficie-2 px-4 py-3.5 text-sm sm:text-base lg:h-auto"
    >
      <p className="flex items-baseline justify-between gap-3 font-semibold text-texto">
        <span className="min-w-0 truncate">{diaYMes(dia.fecha, locale)}</span>
        <span data-testid="panel-dia-total" className="cifras shrink-0">
          {valor}
        </span>
      </p>
      {vacio && <p className="text-apagado">{t(modo === 'gastos' ? 'diario.panel.sinGastos' : 'diario.panel.sinIngresos')}</p>}
      {lineas.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {escritorio.visibles.map((l, i) => (
            <li
              key={l.id}
              data-testid="panel-dia-movimiento"
              className={cx('items-center gap-2.5 text-texto', i >= MAXIMO_MOVIL ? 'hidden lg:flex' : 'flex')}
            >
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-borde-fuerte"
                style={colores?.has(l.id) ? { backgroundColor: colores.get(l.id) } : undefined}
              />
              <span className="min-w-0 flex-1 truncate">{l.concepto}</span>
              <span className="cifras shrink-0">{euros(l.importe)}</span>
            </li>
          ))}
        </ul>
      )}
      {movil.restantes > 0 && (
        <p className={cx('text-apagado', escritorio.restantes === 0 && 'lg:hidden')}>
          <span className="lg:hidden">{t('diario.panel.mas', { n: String(movil.restantes), importe: euros(movil.sumaRestantes) })}</span>
          {escritorio.restantes > 0 && (
            <span className="hidden lg:inline">
              {t('diario.panel.mas', { n: String(escritorio.restantes), importe: euros(escritorio.sumaRestantes) })}
            </span>
          )}
        </p>
      )}
    </div>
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
