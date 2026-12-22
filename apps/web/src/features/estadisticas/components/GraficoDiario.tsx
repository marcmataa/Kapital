import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { AyudaGrafico, Card, EtiquetasEje, LecturaGrafico, LineasEje } from '@/shared/ui';
import { LOCALE_DE, useIdioma, useT } from '@/shared/i18n';
import { useSeleccionGrafico } from '@/shared/hooks/useSeleccionGrafico';
import { aCentimos, formatearEuros } from '@/shared/lib/dinero';
import { escalaDeImportes, tramoBarra } from '@/shared/lib/ejes';
import { formatearFecha } from '@/shared/lib/fechas';
import { cx } from '@/shared/lib/cx';
import { diaDesbordado, type DiaSerie } from '../lib/agregaciones';
import { TablaAccesible } from './TablaAccesible';

export type ModoDiario = 'gastos' | 'ingresos';

interface Props {
  dias: readonly DiaSerie[];
  /**
   * gastos: una barra por día con el gasto neto (gastos − devoluciones, sección 3); al elegir un
   * día, «Gastos X · Devoluciones −Y · Neto Z» (el dinero del día, sin la lista de compras).
   * ingresos: una barra por día con los ingresos reales. Las devoluciones nunca salen aquí: restan
   * del gasto de su categoría (sección 2).
   */
  modo: ModoDiario;
  /** «Octubre de 2026»: nombre de la tabla accesible. */
  nombreMes: string;
  className?: string;
}

const MARCAS_EJE = [1, 5, 10, 15, 20, 25];

/**
 * Gráfico por día del mes. Los días futuros quedan vacíos; el de hoy, en contorno (provisional).
 * Si el día mayor supera el doble del segundo, su barra se corta arriba con su importe al lado y
 * la escala se ajusta al resto (un alquiler no aplasta el resto del mes). Eje con números redondos
 * (`shared/lib/ejes`) y los días en negativo, por debajo del cero. Se recorre día a día con ratón,
 * dedo (`touch-action: pan-y`) o teclado (control deslizante). La lectura (totales del día, SQL)
 * flota sobre el gráfico mientras se usa. Alternativa accesible: tabla oculta con todos los días.
 */
export function GraficoDiario({ dias, modo, nombreMes, className }: Props) {
  const t = useT('estadisticas');
  const { idioma } = useIdioma();
  const locale = LOCALE_DE[idioma];
  const gastos = modo === 'gastos';
  const valorDe = (d: DiaSerie): string | null => (d.datos === null ? null : gastos ? d.datos.gasto_neto : d.datos.ingresos);
  const valores = dias.map(valorDe);
  const cortado = diaDesbordado(valores);
  // Eje con números redondos según el resto de días; si hay días en negativo, el cero queda dentro.
  const escala = escalaDeImportes(valores.filter((_, i) => i !== cortado));
  const ultimo = dias.length;
  const ultimoConDatos = dias.reduce((acc, d, i) => (d.datos !== null ? i : acc), 0);
  const seleccion = useSeleccionGrafico({
    total: ultimo,
    inicial: ultimoConDatos,
  });
  const { indice } = seleccion;
  // La lectura solo se ve mientras se usa el gráfico (ratón encima, dedo o teclado).
  const [activo, setActivo] = useState(false);
  const superficie = {
    onPointerDown: (e: PointerEvent<Element>) => {
      setActivo(true);
      seleccion.superficie.onPointerDown(e);
    },
    onPointerMove: (e: PointerEvent<Element>) => {
      setActivo(true);
      seleccion.superficie.onPointerMove(e);
    },
    // Con ratón se oculta al salir; con el dedo se queda el último día tocado.
    onPointerLeave: (e: PointerEvent<Element>) => {
      if (e.pointerType === 'mouse') setActivo(false);
    },
  };
  const alTeclado = (e: KeyboardEvent<Element>) => {
    setActivo(true);
    seleccion.alTeclado(e);
  };
  const elegido = dias[indice];

  const euros = (v: string) => formatearEuros(v, locale);
  const etiquetaDia = (d: DiaSerie) => formatearFecha(d.fecha, locale, 'media');
  const titulo = (d: DiaSerie) => (d.hoy ? t('diario.lectura.hoy', { fecha: etiquetaDia(d) }) : etiquetaDia(d));
  const valor = (d: DiaSerie) => {
    const v = valorDe(d);
    return v === null ? t('diario.lectura.futuro') : euros(v);
  };
  /** Desglose del día (solo gastos): «Gastos X · Devoluciones −Y · Neto Z». */
  const detalle = (d: DiaSerie): string[] => {
    if (d.datos === null || !gastos) return [];
    const devoluciones = aCentimos(d.datos.devoluciones) !== 0n;
    return [
      t('diario.lectura.gastos', { importe: euros(d.datos.gastos) }),
      ...(devoluciones
        ? [
            t('diario.lectura.devoluciones', {
              importe: formatearEuros(d.datos.devoluciones, locale, {
                signo: 'negativo',
              }),
            }),
          ]
        : []),
      t('diario.lectura.neto', { importe: euros(d.datos.gasto_neto) }),
    ];
  };

  const tituloCard = t(gastos ? 'diario.tituloGastos' : 'diario.tituloIngresos', { mes: nombreMes });
  const diaCortado = cortado === null ? undefined : dias[cortado];
  const valorCortado = diaCortado === undefined ? null : valorDe(diaCortado);

  return (
    <Card
      titulo={tituloCard}
      className={className}
      accion={<AyudaGrafico unidad="dia" definicion={t(gastos ? 'ayuda.gastoNeto' : 'ayuda.ingresos')} />}
    >
      <div className="relative flex flex-col gap-3">
        {activo && elegido && (
          <LecturaGrafico
            data-testid="lectura-diario"
            titulo={titulo(elegido)}
            valor={valor(elegido)}
            className="pointer-events-none absolute top-0 z-10 w-60 max-w-full border border-borde shadow-tarjeta"
            style={{
              left: `clamp(0px, calc(${((indice + 0.5) / ultimo) * 100}% - 7.5rem), calc(100% - 15rem))`,
            }}
          >
            {detalle(elegido).length > 0 && <span className="cifras text-[13px] text-apagado">{detalle(elegido).join(' · ')}</span>}
          </LecturaGrafico>
        )}
        <div
          role="slider"
          tabIndex={0}
          aria-label={t('diario.control')}
          aria-valuemin={1}
          aria-valuemax={ultimo}
          aria-valuenow={indice + 1}
          aria-valuetext={elegido ? [`${titulo(elegido)} · ${valor(elegido)}`, ...detalle(elegido)].join('. ') : undefined}
          onKeyDown={alTeclado}
          className="flex gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
        >
          <EtiquetasEje escala={escala} locale={locale} className={cx('h-48', cortado !== null && 'mt-6')} />
          <div aria-hidden="true" className="flex min-w-0 flex-1 flex-col gap-1.5">
            {/* Espacio para la etiqueta del día cortado, por encima del eje. */}
            {cortado !== null && valorCortado !== null && (
              <div className="relative h-6">
                <span
                  data-testid="etiqueta-dia-cortado"
                  className="cifras absolute top-0.5 text-[13px] font-semibold whitespace-nowrap text-texto"
                  style={
                    cortado < ultimo / 2
                      ? {
                          left: `calc(${((cortado + 1) / ultimo) * 100}% + 4px)`,
                        }
                      : {
                          right: `calc(${((ultimo - cortado) / ultimo) * 100}% + 4px)`,
                        }
                  }
                >
                  {euros(valorCortado)}
                </span>
              </div>
            )}
            <div data-testid="superficie-diario" className="relative flex h-48 cursor-crosshair touch-pan-y select-none" {...superficie}>
              <LineasEje escala={escala} />
              {dias.map((d, i) => {
                const esElegido = activo && i === indice;
                const v = valorDe(d);
                return (
                  // El hueco entre barras sale del ancho de la barra (76 % de su columna), nunca de un
                  // padding en %: el padding en % se calcula sobre el ancho del PADRE (toda la superficie)
                  // y con 31 columnas dejaba cada barra en 0 px (auditoría F01).
                  <div key={d.dia} data-dia={d.dia} className="relative flex h-full min-w-0 flex-1 justify-center">
                    {esElegido && <span className="absolute inset-y-0 left-1/2 w-[1.5px] -translate-x-1/2 bg-borde-fuerte" />}
                    {v !== null && (
                      <Barra
                        valor={v}
                        escala={escala}
                        hoy={d.hoy}
                        cortada={i === cortado}
                        color={aCentimos(v) < 0n ? 'negativo' : gastos ? 'gasto' : 'ingreso'}
                        apagada={activo && !esElegido}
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
  cortada,
  color,
  apagada,
}: {
  valor: string;
  escala: Parameters<typeof tramoBarra>[1];
  hoy: boolean;
  cortada: boolean;
  color: keyof typeof FONDO;
  apagada: boolean;
}) {
  const negativo = color === 'negativo';
  const { abajo, alto } = tramoBarra(valor, escala);
  // Hoy (provisional): solo el contorno, con un mínimo visible aunque aún no haya gasto.
  const altoVisible = hoy ? Math.max(alto, 4) : alto;
  return (
    <span data-testid="columna-barra" className="relative h-full w-[76%] min-w-[2px]">
      <span
        data-provisional={hoy ? 'true' : undefined}
        data-cortada={cortada ? 'true' : undefined}
        className={cx(
          'absolute inset-x-0',
          negativo ? 'rounded-b-[3px]' : 'rounded-t-[3px]',
          hoy ? cx('border-[1.5px] border-dashed', BORDE[color]) : FONDO[color],
          apagada && !hoy && 'opacity-70',
        )}
        style={cortada ? { bottom: `${abajo}%`, top: 0 } : { bottom: `${abajo}%`, height: `${altoVisible}%` }}
      />
      {/* Corte: una franja del color de la tarjeta, en diagonal, cerca de la cima. */}
      {cortada && <span className="absolute inset-x-[-2px] top-[14%] h-1 -skew-y-12 bg-superficie" />}
    </span>
  );
}
