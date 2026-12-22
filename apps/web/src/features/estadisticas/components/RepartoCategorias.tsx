import { useState } from 'react';
import { Link } from 'react-router';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Card, EmptyState, SegmentedControl } from '@/shared/ui';
import { LOCALE_DE, useIdioma, useT } from '@/shared/i18n';
import { aCentimos, desdeCentimos, formatearEuros, formatearPorcentaje } from '@/shared/lib/dinero';
import { cx } from '@/shared/lib/cx';
import { categoriasDelResultado, type FilaCategoriaResultado } from '@/shared/lib/resultadoMes';
import { emparejar, proporcion } from '../lib/agregaciones';
import { Rosco, type PorcionRosco } from './Rosco';
import { TablaAccesible } from './TablaAccesible';

export interface CategoriaReparto {
  id: string;
  nombre: string;
  color: string;
  importe: string;
  /** Movimientos de la categoría en el tramo. */
  href?: string | undefined;
}

type Vista = 'reparto' | 'comparar';

interface Props {
  titulo: string;
  /** gastos: subir es malo. ingresos: subir es bueno. */
  modo: 'gastos' | 'ingresos';
  /** Importes del tramo actual (SQL). */
  actuales: readonly CategoriaReparto[];
  /** Mismo tramo del mes anterior; null = no hay mes anterior que comparar (sin «Comparar»). */
  anteriores: readonly CategoriaReparto[] | null;
  /** Total del tramo (SQL): el centro del rosco. */
  total: string;
  /** «nov»: la segunda opción del selector. */
  mesAnteriorCorto: string;
  /** Línea bajo el selector en «Comparar» («Del 1 al 22 de cada mes. La marca vertical es noviembre.»). */
  notaComparar: string;
  /** Mínimo de categorías para el rosco; con menos, una barra única segmentada. */
  minimoRosco?: number;
  /** Selector junto al título desde 1024 px (tarjeta a todo el ancho). */
  selectorEnCabecera?: boolean;
  className?: string;
}

const ID_RESTO = '__resto__';
const COLOR_RESTO = 'var(--k-tenue)';

/** Fracción (0–1) de `parte` sobre `total`, en céntimos: solo dibujo. */
const fraccion = (parte: string, total: bigint) => proporcion(parte, total) / 100;

/**
 * «En qué se fue el gasto» / «De dónde viene»: reparto (rosco + 5 mayores + «Resto (n)») o
 * comparación con el mes anterior (todas, por mayor cambio absoluto, cada fila con su escala y la
 * marca del mes anterior). Tocar una porción o una fila la destaca, pone su importe en el centro
 * y enseña «Ver sus movimientos»; tocarla otra vez la suelta. Los importes van en el color del
 * texto: el color de la categoría solo en el punto, la barra y el rosco.
 */
export function RepartoCategorias({
  titulo,
  modo,
  actuales,
  anteriores,
  total,
  mesAnteriorCorto,
  notaComparar,
  minimoRosco = 1,
  selectorEnCabecera = false,
  className,
}: Props) {
  const t = useT('estadisticas');
  const { idioma } = useIdioma();
  const locale = LOCALE_DE[idioma];
  const [vista, setVista] = useState<Vista>('reparto');
  const verComparar = vista === 'comparar' && anteriores !== null;
  const vacio = actuales.every((c) => aCentimos(c.importe) === 0n) && (anteriores ?? []).every((c) => aCentimos(c.importe) === 0n);

  const conSelector = anteriores !== null && !vacio;
  const selector = (clase: string) => (
    <SegmentedControl<Vista>
      etiqueta={t('reparto.selector')}
      valor={vista}
      onChange={setVista}
      tono="suave"
      anchoCompleto
      className={clase}
      opciones={[
        { valor: 'reparto', etiqueta: t('reparto.reparto') },
        {
          valor: 'comparar',
          etiqueta: t('reparto.comparar', { mes: mesAnteriorCorto }),
        },
      ]}
    />
  );

  return (
    <Card
      titulo={titulo}
      className={cx('flex flex-col', className)}
      // Con sitio (tarjeta a todo el ancho en escritorio), el selector va junto al título; si no, debajo.
      accion={conSelector && selectorEnCabecera ? <div className="hidden w-80 lg:block">{selector('')}</div> : undefined}
    >
      {conSelector && <div className={cx('mb-4', selectorEnCabecera && 'lg:hidden')}>{selector('')}</div>}
      {vacio ? (
        <EmptyState titulo={t(modo === 'gastos' ? 'categorias.vacio' : 'ingresos.vacio')} className="py-6" />
      ) : verComparar ? (
        <Comparar modo={modo} actuales={actuales} anteriores={anteriores} nota={notaComparar} locale={locale} titulo={titulo} />
      ) : (
        <Reparto actuales={actuales} total={total} locale={locale} titulo={titulo} minimoRosco={minimoRosco} />
      )}
    </Card>
  );
}

function Reparto({
  actuales,
  total,
  locale,
  titulo,
  minimoRosco,
}: {
  actuales: readonly CategoriaReparto[];
  total: string;
  locale: string;
  titulo: string;
  minimoRosco: number;
}) {
  const t = useT('estadisticas');
  const [destacada, setDestacada] = useState<string | null>(null);
  const [restoAbierto, setRestoAbierto] = useState(false);
  const euros = (v: string) => formatearEuros(v, locale);
  const pct = (p: string | null) => formatearPorcentaje(p, locale);
  const { principales, resto, negativas } = categoriasDelResultado(
    actuales.map((c) => ({
      id: c.id,
      nombre: c.nombre,
      color: c.color,
      gasto: c.importe,
      href: c.href,
    })),
  );
  // Las categorías dentro de «Resto», también elegibles una a una (al desplegarlo).
  const sueltasResto = categoriasDelResultado(
    actuales.map((c) => ({
      id: c.id,
      nombre: c.nombre,
      color: c.color,
      gasto: c.importe,
      href: c.href,
    })),
    Number.MAX_SAFE_INTEGER,
  ).principales.slice(principales.length);
  const todas = [...principales, ...sueltasResto];
  const totalPositivas = todas.reduce((s, c) => s + aCentimos(c.gasto), 0n);
  const alternar = (id: string) => setDestacada((d) => (d === id ? null : id));
  const elegida = todas.find((c) => c.id === destacada) ?? null;
  const elegidaEnResto = elegida !== null && sueltasResto.some((c) => c.id === elegida.id);

  const porciones: PorcionRosco[] = [
    ...principales.map((c) => ({
      id: c.id,
      color: c.color,
      fraccion: fraccion(c.gasto, totalPositivas),
    })),
    ...(resto
      ? [
          {
            id: ID_RESTO,
            color: COLOR_RESTO,
            fraccion: fraccion(resto.gasto, totalPositivas),
          },
        ]
      : []),
  ];
  // Escala de las barras de las filas (solo escritorio): la categoría mayor.
  const mayor = [...todas.map((c) => aCentimos(c.gasto)), resto ? aCentimos(resto.gasto) : 0n].reduce((m, v) => (v > m ? v : m), 0n);
  /** Barra de 8 px entre el nombre y el importe, en el color de la categoría; alineada entre filas. */
  const barra = (gasto: string, color: string) => (
    <span aria-hidden="true" data-testid="barra-fila" className="relative hidden h-2 min-w-8 flex-1 rounded-full bg-superficie-2 lg:block">
      <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${mayor > 0n && aCentimos(gasto) > 0n ? proporcion(gasto, mayor) : 0}%`, backgroundColor: color }} />
    </span>
  );
  const destacadaRosco = elegidaEnResto ? ID_RESTO : destacada === ID_RESTO ? ID_RESTO : (elegida?.id ?? null);
  const centro =
    elegida !== null ? (
      <>
        <span className="line-clamp-2 text-xs text-apagado sm:text-sm">{elegida.nombre}</span>
        <span className="cifras text-lg font-bold text-texto sm:text-xl">{euros(elegida.gasto)}</span>
      </>
    ) : destacada === ID_RESTO && resto ? (
      <>
        <span className="text-xs text-apagado sm:text-sm">{t('reparto.resto', { n: String(resto.nombres.length) })}</span>
        <span className="cifras text-lg font-bold text-texto sm:text-xl">{euros(resto.gasto)}</span>
      </>
    ) : (
      <>
        <span className="text-xs text-apagado sm:text-sm">{t('reparto.total')}</span>
        <span className="cifras text-lg font-bold text-texto sm:text-xl">{euros(total)}</span>
      </>
    );
  const usarRosco = principales.length + (resto ? resto.nombres.length : 0) >= minimoRosco;

  const fila = (c: FilaCategoriaResultado, sangria = false) => (
    <li key={c.id} className="border-t border-borde">
      <button
        type="button"
        aria-pressed={destacada === c.id}
        onClick={() => alternar(c.id)}
        className={cx(
          'flex min-h-11 w-full items-center gap-3 py-2 text-left transition-opacity focus-visible:outline-2 focus-visible:outline-acento lg:min-h-12 lg:gap-4',
          sangria && 'pl-5',
          destacada !== null && destacada !== c.id && 'opacity-55',
        )}
      >
        <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
        <span className={cx('min-w-0 flex-1 break-words text-texto lg:flex-none', sangria ? 'lg:w-35' : 'lg:w-40', destacada === c.id && 'font-semibold')}>{c.nombre}</span>
        {barra(c.gasto, c.color)}
        <span className="cifras shrink-0 font-semibold text-texto lg:w-28 lg:text-right">{euros(c.gasto)}</span>
        <span className="cifras w-14 shrink-0 text-right text-[13px] text-apagado">{pct(c.porcentaje)}</span>
      </button>
    </li>
  );

  return (
    <div className={cx('grid flex-1 grid-cols-1 items-center gap-5', usarRosco && 'md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] md:gap-8')}>
      <div className="flex flex-col items-center gap-3">
        {usarRosco ? (
          <Rosco porciones={porciones} destacada={destacadaRosco} onElegir={alternar} centro={centro} className="max-w-52 sm:max-w-56 lg:max-w-[232px]" />
        ) : (
          <BarraSegmentada porciones={porciones} destacada={destacadaRosco} onElegir={alternar} total={euros(total)} />
        )}
        <div className="min-h-6 text-center text-sm" aria-live="polite">
          {elegida?.href !== undefined && elegida !== null ? (
            <Link
              to={elegida.href}
              className="inline-flex items-center gap-0.5 font-medium text-enlace hover:underline focus-visible:outline-2 focus-visible:outline-acento"
            >
              {t('reparto.verMovimientos')}
              <ChevronRight aria-hidden="true" className="size-4" />
            </Link>
          ) : (
            <span className="text-apagado">{t('reparto.pista')}</span>
          )}
        </div>
      </div>
      <div className="flex min-w-0 flex-col">
        <ul aria-label={titulo} className="flex flex-col text-sm sm:text-base">
          {principales.map((c) => fila(c))}
          {resto && (
            <li className="border-t border-borde">
              <button
                type="button"
                aria-expanded={restoAbierto}
                onClick={() => {
                  setRestoAbierto((a) => !a);
                  alternar(ID_RESTO);
                }}
                className={cx(
                  'flex min-h-11 w-full items-center gap-3 py-2 text-left transition-opacity focus-visible:outline-2 focus-visible:outline-acento lg:min-h-12 lg:gap-4',
                  destacada !== null && destacada !== ID_RESTO && !elegidaEnResto && 'opacity-55',
                )}
              >
                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: COLOR_RESTO }} />
                <span className="flex min-w-0 flex-1 items-center gap-1 text-texto lg:w-40 lg:flex-none">
                  {t('reparto.resto', { n: String(resto.nombres.length) })}
                  <ChevronDown
                    aria-hidden="true"
                    className={cx('size-4 text-apagado transition-transform', restoAbierto && 'rotate-180')}
                  />
                </span>
                {barra(resto.gasto, COLOR_RESTO)}
                <span className="cifras shrink-0 font-semibold text-texto lg:w-28 lg:text-right">{euros(resto.gasto)}</span>
                <span className="cifras w-14 shrink-0 text-right text-[13px] text-apagado">{pct(resto.porcentaje)}</span>
              </button>
              {restoAbierto && <ul className="pb-1">{sueltasResto.map((c) => fila(c, true))}</ul>}
            </li>
          )}
        </ul>
        {negativas.length > 0 && (
          <ul aria-label={t('categorias.negativasTitulo')} className="mt-2 flex flex-col gap-2 border-t border-borde pt-3 text-sm">
            {negativas.map((c) => (
              <li key={c.id} className="flex justify-between gap-3 text-apagado">
                <span>
                  {c.nombre} <span className="text-xs">({t('categorias.negativaNota')})</span>
                </span>
                <span className="cifras shrink-0 font-semibold text-texto">{euros(c.gasto)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** Con menos categorías que `minimoRosco`: una sola barra repartida, con el total encima. */
function BarraSegmentada({
  porciones,
  destacada,
  onElegir,
  total,
}: {
  porciones: readonly PorcionRosco[];
  destacada: string | null;
  onElegir: (id: string) => void;
  total: string;
}) {
  const t = useT('estadisticas');
  return (
    <div className="flex w-full flex-col gap-2">
      <p className="flex items-baseline justify-between gap-3 text-sm text-apagado">
        {t('reparto.total')}
        <span className="cifras text-lg font-bold text-texto">{total}</span>
      </p>
      <div
        aria-hidden="true"
        data-testid="barra-segmentada"
        className="flex h-4 w-full gap-0.5 overflow-hidden rounded-full bg-superficie-2"
      >
        {porciones.map((p) => (
          <button
            type="button"
            key={p.id}
            tabIndex={-1}
            onClick={() => onElegir(p.id)}
            className={cx('h-full cursor-pointer transition-opacity', destacada !== null && destacada !== p.id && 'opacity-30')}
            style={{ width: `${p.fraccion * 100}%`, backgroundColor: p.color }}
          />
        ))}
      </div>
    </div>
  );
}

function Comparar({
  modo,
  actuales,
  anteriores,
  nota,
  locale,
  titulo,
}: {
  modo: 'gastos' | 'ingresos';
  actuales: readonly CategoriaReparto[];
  anteriores: readonly CategoriaReparto[];
  nota: string;
  locale: string;
  titulo: string;
}) {
  const t = useT('estadisticas');
  const euros = (v: string, signo = false) => formatearEuros(v, locale, signo ? { signo: 'siempre' } : {});
  const filas = emparejar(actuales, anteriores, true)
    .map((f) => ({
      ...f,
      cambio: aCentimos(f.actual) - aCentimos(f.anterior ?? '0'),
    }))
    .filter((f) => aCentimos(f.actual) !== 0n || aCentimos(f.anterior ?? '0') !== 0n)
    .sort((a, b) => {
      const abs = (x: bigint) => (x < 0n ? -x : x);
      const d = abs(b.cambio) - abs(a.cambio);
      return d > 0n ? 1 : d < 0n ? -1 : a.nombre.localeCompare(b.nombre);
    });
  const color = (cambio: bigint) =>
    cambio === 0n ? 'text-apagado' : cambio > 0n === (modo === 'ingresos') ? 'text-positivo' : 'text-negativo';

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-apagado">{nota}</p>
      <ul aria-label={titulo} className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-10">
        {filas.map((f) => {
          const a = aCentimos(f.actual);
          const b = aCentimos(f.anterior ?? '0');
          const escala = (a > b ? a : b) > 0n ? (a > b ? a : b) : 0n;
          const ancho = a > 0n ? proporcion(f.actual, escala) : 0;
          const marca = b > 0n ? proporcion(f.anterior ?? '0', escala) : 0;
          return (
            <li key={f.id} data-testid="fila-comparar" className="flex flex-col gap-1.5 border-t border-borde py-3 text-sm sm:text-base">
              <span className="flex items-baseline gap-3">
                <span aria-hidden="true" className="size-2.5 shrink-0 self-center rounded-full" style={{ backgroundColor: f.color }} />
                <span className="min-w-0 flex-1 break-words text-texto">{f.nombre}</span>
                <span className="cifras shrink-0 font-semibold text-texto">{euros(f.actual)}</span>
                <span data-testid="cambio-categoria" className={cx('cifras w-24 shrink-0 text-right font-semibold', color(f.cambio))}>
                  {f.cambio === 0n ? t('reparto.igual') : euros(desdeCentimos(f.cambio), true)}
                </span>
              </span>
              <span className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <span aria-hidden="true" className="relative block h-2.5 rounded-full bg-superficie-2">
                  <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${ancho}%`, backgroundColor: f.color }} />
                  <span
                    data-testid="marca-anterior"
                    className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-texto"
                    style={{ left: `${marca}%` }}
                  />
                </span>
                <span className="cifras w-32 text-right text-[13px] text-apagado sm:text-sm">
                  {t('reparto.antes', { importe: euros(f.anterior ?? '0.00') })}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <TablaAccesible caption={titulo}>
        <thead>
          <tr>
            <th scope="col">{t('tabla.categoria')}</th>
            <th scope="col">{t('tabla.actual')}</th>
            <th scope="col">{t('tabla.anterior')}</th>
            <th scope="col">{t('tabla.cambio')}</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.id}>
              <th scope="row">{f.nombre}</th>
              <td>{euros(f.actual)}</td>
              <td>{euros(f.anterior ?? '0.00')}</td>
              <td>{f.cambio === 0n ? t('reparto.igual') : euros(desdeCentimos(f.cambio), true)}</td>
            </tr>
          ))}
        </tbody>
      </TablaAccesible>
    </div>
  );
}
