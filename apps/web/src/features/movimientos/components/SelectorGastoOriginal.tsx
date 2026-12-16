import { useEffect, useId, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import type { Categoria } from '@/shared/api/catalogos';
import { useNombreCategoria } from '@/shared/hooks/useNombreCategoria';
import { useIdioma, useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { aCentimos, formatearEuros, importePositivo } from '@/shared/lib/dinero';
import { formatearDiaMes } from '@/shared/lib/fechas';
import { IconoCategoria } from '@/shared/ui/IconoCategoria';
import { useMovimientosGastosDevolviblesQuery, type GastoDevolvible } from '../api/sqlApi';
import { esFechaValida } from '../lib/tipos';
import { useRoving } from './SelectoresFormulario';

/** Pausa tras escribir antes de pedir sugerencias o buscar (la consulta no bloquea el formulario). */
export const ESPERA_SUGERENCIAS_MS = 400;
/** Sugerencias como mucho, y puntuación mínima (0..100) para proponer un gasto sin palabras en común. */
const MAX_SUGERENCIAS = 3;
const PUNTUACION_MINIMA = 30;
const LIMITE_LISTA = 20;
/** Gastos a la vista antes de «Ver más gastos». */
const A_LA_VISTA = 3;

/** `valor` tras `ms` sin cambios. */
function useDiferido<T>(valor: T, ms: number): T {
  const [diferido, setDiferido] = useState(valor);
  useEffect(() => {
    const id = window.setTimeout(() => setDiferido(valor), ms);
    return () => window.clearTimeout(id);
  }, [valor, ms]);
  return diferido;
}

interface Comunes {
  /** Lo que ya sabe el formulario de la devolución (texto tal cual). */
  concepto: string;
  importe: string;
  fecha: string;
  /** La devolución que se edita (no cuenta contra su propio gasto). */
  excluir: string | null;
  categorias: readonly Categoria[];
  error?: string | undefined;
}

/** Editar una devolución: un solo gasto (radiogroup). */
interface PropsUno extends Comunes {
  multiple?: false;
  /** Id del gasto elegido ('' si ninguno). */
  valor: string;
  /** Datos del gasto elegido (se ve en la lista aunque no salga entre los recientes). */
  elegido: GastoDevolvible | null;
  onElegir: (gasto: GastoDevolvible) => void;
}

/** Devolución nueva: uno o varios gastos (casillas), en el orden en que se marcan. */
interface PropsVarios extends Comunes {
  multiple: true;
  seleccion: readonly GastoDevolvible[];
  onAlternar: (gasto: GastoDevolvible) => void;
}

type Props = PropsUno | PropsVarios;

/**
 * «¿Qué compra te devuelven?» (obligatorio). Una tarjeta con el buscador (encuentra también
 * gastos antiguos) y debajo los gastos: primero las sugerencias puntuadas por la base
 * (buscar_gastos_devolvibles: manda el parecido del nombre; importe y fecha desempatan; sin IA) y
 * después los recientes; 3 a la vista y «Ver más gastos». Nada se elige solo. Al editar, la lista es
 * un radiogroup (un gasto); en una devolución nueva, casillas (varios gastos, reglas, sección 3).
 */
export function SelectorGastoOriginal(props: Props) {
  const { concepto, importe, fecha, excluir, categorias, error } = props;
  const multiple = props.multiple === true;
  const t = useT('movimientos');
  const { locale } = useIdioma();
  const nombreCategoria = useNombreCategoria();
  const id = useId();
  const [busqueda, setBusqueda] = useState('');
  const [verMas, setVerMas] = useState(false);

  const importeNormal = importePositivo(importe, locale);
  const fechaValida = esFechaValida(fecha) ? fecha : null;
  // Valores primitivos: el temporizador solo se reinicia cuando cambian de verdad.
  const pedido = {
    concepto: useDiferido(concepto.trim(), ESPERA_SUGERENCIAS_MS),
    importe: useDiferido(importeNormal, ESPERA_SUGERENCIAS_MS),
    fecha: useDiferido(fechaValida, ESPERA_SUGERENCIAS_MS),
  };
  const q = useDiferido(busqueda.trim(), ESPERA_SUGERENCIAS_MS);
  const buscando = q !== '';

  const sugerenciasQ = useMovimientosGastosDevolviblesQuery(
    {
      concepto: pedido.concepto === '' ? null : pedido.concepto,
      importe: pedido.importe,
      fecha: pedido.fecha,
      busqueda: null,
      excluir,
      limite: 10,
    },
    { skip: pedido.concepto.length < 3 && pedido.importe === null },
  );
  const listaQ = useMovimientosGastosDevolviblesQuery({
    concepto: null,
    importe: null,
    fecha: fechaValida,
    busqueda: buscando ? q : null,
    excluir,
    limite: LIMITE_LISTA,
  });

  // Una sugerencia tiene que encajar: palabras en común con el concepto o una puntuación mínima.
  // Al editar (un solo gasto) además tiene que caber el importe; en una devolución nueva lo que
  // no cabe se reparte o sobra. `data`: las anteriores se quedan mientras llegan las nuevas (sin
  // parpadeo); si la consulta falla, no hay sugerencias y el formulario sigue igual.
  const sugerencias = buscando
    ? []
    : (sugerenciasQ.isError ? [] : (sugerenciasQ.data ?? []))
        .filter(
          (g) =>
            g.motivo !== 'reciente' &&
            (g.motivo === 'concepto_parecido' || g.motivo === 'palabras_en_comun' || g.puntuacion >= PUNTUACION_MINIMA) &&
            (multiple || importeNormal === null || aCentimos(g.pendiente) >= aCentimos(importeNormal)),
        )
        .slice(0, MAX_SUGERENCIAS);
  // currentData: mientras llega otra búsqueda no se enseñan resultados de la anterior.
  const recientes = listaQ.currentData ?? [];
  // Los elegidos siempre a la vista (aunque sean antiguos), luego sugerencias y recientes, sin repetir.
  const elegidosDatos = multiple ? props.seleccion : props.elegido !== null && props.valor === props.elegido.id ? [props.elegido] : [];
  const vistos = new Set<string>();
  const gastos = [...(buscando ? [] : elegidosDatos), ...sugerencias, ...recientes].filter((g) => {
    if (vistos.has(g.id)) return false;
    vistos.add(g.id);
    return true;
  });
  const visibles = verMas ? gastos : gastos.slice(0, A_LA_VISTA);

  const elegidos = multiple ? props.seleccion.map((g) => g.id) : props.valor === '' ? [] : [props.valor];
  const marcar = (g: GastoDevolvible) => (multiple ? props.onAlternar(g) : props.onElegir(g));
  const idEtiqueta = `${id}-etiqueta`;
  const idError = `${id}-error`;

  const { mover, registrar } = useRoving(visibles.length, (i) => {
    const g = visibles[i];
    if (g && !multiple) marcar(g);
  });
  const tabulable = visibles.find((g) => elegidos.includes(g.id))?.id ?? visibles[0]?.id;

  const datos = (g: GastoDevolvible) => {
    const c = categorias.find((x) => x.id === g.categoria_id);
    return [formatearDiaMes(g.fecha, locale), c ? nombreCategoria(c) : t('meta.sinCategoria')].join(' · ');
  };
  const textoConcepto = (g: GastoDevolvible) =>
    g.comercio !== null && g.comercio !== '' && g.comercio !== g.concepto ? `${g.concepto} · ${g.comercio}` : g.concepto;

  let estado: string | null = null;
  if (listaQ.isError) estado = t('form.gastosError');
  else if (gastos.length === 0) {
    estado = listaQ.isFetching ? t('form.gastosCargando') : buscando ? t('form.gastosSinResultados') : t('form.gastosVacio');
  }

  return (
    <section aria-labelledby={idEtiqueta} className="flex flex-col gap-2">
      <h2 id={idEtiqueta} className="text-sm font-medium text-texto">
        {t('form.gastoOriginal')}
      </h2>

      <div
        className={cx(
          'flex flex-col divide-y divide-borde overflow-hidden rounded-2xl border bg-superficie-2/50',
          error ? 'border-negativo' : 'border-borde',
        )}
      >
        <label className="flex h-13 items-center gap-3 px-3.5 text-apagado focus-within:bg-superficie-2">
          <Search aria-hidden="true" className="size-5 shrink-0" />
          <span className="sr-only">{t('form.buscarGasto')}</span>
          <input
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            value={busqueda}
            placeholder={t('form.buscarGastoPlaceholder')}
            onChange={(e) => setBusqueda(e.target.value)}
            onKeyDown={(e) => {
              // Enter en el buscador no envía el formulario.
              if (e.key === 'Enter') e.preventDefault();
            }}
            className="min-w-0 flex-1 bg-transparent text-base text-texto placeholder:text-tenue focus:outline-none sm:text-[15px]"
          />
        </label>

        {sugerenciasQ.isError && !buscando && (
          <p role="note" className="px-3.5 py-2.5 text-xs text-apagado">
            {t('form.sugerenciasError')}
          </p>
        )}

        {estado !== null ? (
          <p role={listaQ.isError ? 'alert' : 'status'} className={cx('px-3.5 py-3 text-sm', listaQ.isError ? 'text-negativo' : 'text-apagado')}>
            {estado}
          </p>
        ) : (
          <div
            role={multiple ? 'group' : 'radiogroup'}
            aria-labelledby={idEtiqueta}
            aria-describedby={error ? idError : undefined}
            aria-invalid={error ? true : undefined}
            className="flex flex-col divide-y divide-borde"
          >
            {visibles.map((g, i) => {
              const activo = elegidos.includes(g.id);
              const categoria = categorias.find((c) => c.id === g.categoria_id);
              const queda = formatearEuros(g.pendiente, locale);
              return (
                <button
                  key={g.id}
                  ref={registrar(i)}
                  type="button"
                  role={multiple ? 'checkbox' : 'radio'}
                  aria-checked={activo}
                  tabIndex={multiple || g.id === tabulable ? 0 : -1}
                  aria-label={`${textoConcepto(g)}, ${datos(g)}, ${t('form.candidatoQueda', { pendiente: queda })}`}
                  onClick={() => marcar(g)}
                  onKeyDown={multiple ? undefined : (e) => mover(e, i)}
                  className={cx(
                    'flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors',
                    'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-acento',
                    activo ? 'bg-acento-suave' : 'hover:bg-superficie-2',
                  )}
                >
                  <IconoCategoria categoria={categoria} className="size-10 rounded-xl" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={cx('truncate text-[15px] text-texto', activo ? 'font-semibold' : 'font-medium')}>
                      {textoConcepto(g)}
                    </span>
                    <span className="truncate text-[13px] text-apagado">{datos(g)}</span>
                  </span>
                  <span className="shrink-0 text-[15px] font-semibold text-texto tabular-nums">{queda}</span>
                  <span
                    aria-hidden="true"
                    className={cx(
                      'flex size-6 shrink-0 items-center justify-center rounded-full border',
                      activo ? 'border-acento bg-acento text-sobre-acento' : 'border-borde-input',
                    )}
                  >
                    {activo && <Check className="size-4" strokeWidth={3} />}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {gastos.length > A_LA_VISTA && (
        <button
          type="button"
          aria-expanded={verMas}
          onClick={() => setVerMas((v) => !v)}
          className="flex items-center gap-1 self-start py-1 text-sm font-semibold text-acento hover:underline focus-visible:outline-2 focus-visible:outline-acento"
        >
          {t(verMas ? 'form.verMenosGastos' : 'form.verMasGastos')}
          <ChevronDown aria-hidden="true" className={cx('size-4 transition-transform', verMas && 'rotate-180')} />
        </button>
      )}

      {error && (
        <p id={idError} className="text-xs font-medium text-negativo">
          {error}
        </p>
      )}
    </section>
  );
}
