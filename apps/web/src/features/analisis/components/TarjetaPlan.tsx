import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, Check, Minus, Plus, Sparkles } from 'lucide-react';
import { useEliminarObjetivoMutation, useListarCategoriasQuery, useListarObjetivosQuery, type Objetivo } from '@/shared/api/catalogos';
import { useNombreCategoriaCatalogo } from '@/shared/hooks/useNombreCategoria';
import { useT } from '@/shared/i18n';
import { nombreCategoria as nombreDeCategoria } from '@/shared/lib/categorias';
import { aCentimos, compararImportes, formatearEuros, parsearImporteLocal } from '@/shared/lib/dinero';
import { cx } from '@/shared/lib/cx';
import { finDeMes, sumarMeses } from '@/shared/lib/fechas';
import { Button, MoneyInput, SegmentedControl, Select, clasesBoton } from '@/shared/ui';
import { useEstadisticasGastoPorCategoriaQuery } from '@/features/estadisticas/api/estadisticasApi';
import { useInicioResumenQuery } from '@/features/inicio/api/inicioApi';
import { useAnalisisAceptarObjetivoMutation } from '../api/analisisApi';
import { useLocale } from '../hooks/useLocale';
import { ajustarImporte, estadoObjetivoMes, itemsPlan, mesDelPlanActual, type ItemPlan } from '../lib/analisisMes';
import { mesEnFrase } from '../lib/formato';
import { rutaDeMes } from '../lib/meses';
import type { PropuestaPlan } from '../schemas/esquemas';

type TipoObjetivo = ItemPlan['tipo'];

interface Props {
  /** Mes analizado: el plan es para el mes siguiente. */
  mes: string;
  propuestas: PropuestaPlan[];
  /** Gasto neto por categoría del mes analizado (contexto); vacío si no hay análisis. */
  categoriasMes: readonly { nombre: string; gasto: string }[];
  /** Balance del mes analizado (contexto del ahorro); null si no hay análisis. */
  balance: string | null;
  /** Solo el plan del mes en curso se edita; los anteriores ya terminaron (solo lectura). */
  estado: 'editable' | 'terminado';
  hoy: string;
  className?: string;
}

const claveItem = (i: { tipo: string; categoria: string | null }) => `${i.tipo}-${i.categoria ?? ''}`;
const claveDescartes = (mesPlan: string) => `kapital:plan-descartados:${mesPlan}`;

function leerDescartes(mesPlan: string): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(claveDescartes(mesPlan)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Plan del mes siguiente al analizado: los objetivos que propone la IA (validados en la Edge
 * Function) y los que añade el usuario. Aceptar crea o actualiza el límite o el ahorro activo sin
 * duplicarlo; «Descartar» oculta la propuesta en este dispositivo. En el plan del mes en curso
 * cada límite muestra lo que ya se lleva gastado (y «Ya superado» si se pasó) y entra el objetivo de
 * ahorro activo. Los planes anteriores son de solo lectura: el gasto (o el ahorro) final con
 * «Cumplido» o «Superado», y las propuestas que no se aceptaron, como «No aceptado».
 */
export function TarjetaPlan({ mes, propuestas, categoriasMes, balance, estado, hoy, className }: Props) {
  const t = useT('analisis');
  const locale = useLocale();
  const objetivos = useListarObjetivosQuery();
  const categorias = useListarCategoriasQuery();
  const [descartados, setDescartados] = useState(() => leerDescartes(sumarMeses(mes, 1)));
  const [anadiendo, setAnadiendo] = useState(false);
  const mesPlan = sumarMeses(mes, 1);
  const editable = estado === 'editable';
  const cargando = objetivos.isLoading || categorias.isLoading;
  // Gasto por categoría del mes del plan: hasta hoy si está en curso; el mes entero si terminó.
  const gastoPlan = useEstadisticasGastoPorCategoriaQuery({ desde: mesPlan, hasta: editable ? hoy : finDeMes(mesPlan) });
  // Balance del mes del plan: hasta hoy (el «Llevas» del ahorro) o el final si terminó.
  const resumenPlan = useInicioResumenQuery({ desde: mesPlan, hasta: editable ? hoy : finDeMes(mesPlan) });
  const gastadoEnPlan = (categoriaId: string | null) =>
    categoriaId === null ? null : (gastoPlan.data?.find((g) => g.categoria_id === categoriaId)?.gasto ?? (gastoPlan.data ? '0.00' : null));

  const deGasto = (categorias.data ?? []).filter((c) => c.tipo === 'gasto' && !c.archivada);
  const items = itemsPlan(
    propuestas,
    objetivos.data ?? [],
    mesPlan,
    (nombre) => deGasto.find((c) => c.nombre === nombre)?.id ?? null,
    (id) => (categorias.data ?? []).find((c) => c.id === id)?.nombre ?? null,
    { conAhorroActivo: editable },
  ).filter((i) => !editable || i.aceptado || !descartados.includes(claveItem(i)));
  if (!editable && items.length === 0) return null;

  const descartar = (item: ItemPlan) => {
    const nuevos = [...descartados, claveItem(item)];
    setDescartados(nuevos);
    try {
      localStorage.setItem(claveDescartes(mesPlan), JSON.stringify(nuevos));
    } catch {
      // Sin almacenamiento: se oculta solo en esta visita.
    }
  };

  return (
    <section
      aria-labelledby="plan-titulo"
      data-testid="plan-mes"
      className={cx(
        'flex flex-col gap-4 rounded-2xl border border-acento-borde bg-gradient-to-b from-acento-suave to-superficie p-4 shadow-tarjeta sm:p-5',
        className,
      )}
    >
      <header className="flex items-start gap-3">
        <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-acento text-sobre-acento">
          <Sparkles className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 id="plan-titulo" className="text-lg font-semibold text-texto">
            {t('plan.titulo', { mes: mesEnFrase(mesPlan, locale) })}
          </h2>
          <p className="text-sm text-apagado">
            {!editable ? t('plan.terminado') : propuestas.length > 0 ? t('plan.subtitulo') : t('plan.subtituloPropio')}
          </p>
        </div>
      </header>

      {items.length > 0 && (
        // Crece con la tarjeta: el espacio sobrante se reparte entre la cabecera y los objetivos (el
        // ::before vacío es la primera fila), nunca antes de «Añadir objetivo propio».
        <ul className="flex flex-1 flex-col justify-between gap-3 before:-mb-3 before:content-['']">
          {items.map((item) => (
            <ObjetivoPlan
              key={claveItem(item)}
              item={item}
              mes={mes}
              mesPlan={mesPlan}
              categoriasMes={categoriasMes}
              balance={balance}
              gastadoPlan={gastadoEnPlan(item.categoriaId)}
              balancePlan={resumenPlan.data?.balance ?? null}
              terminado={!editable}
              editable={editable && !cargando}
              onDescartar={() => descartar(item)}
            />
          ))}
        </ul>
      )}

      {editable &&
        (anadiendo ? (
          <FormPropio
            mesPlan={mesPlan}
            objetivos={objetivos.data ?? []}
            // Sin las categorías que ya están en el plan, ni el ahorro si ya hay uno.
            categorias={deGasto.filter((c) => !items.some((i) => i.categoriaId === c.id))}
            conAhorro={!items.some((i) => i.tipo === 'ahorro_mensual') && !(objetivos.data ?? []).some((o) => o.tipo === 'ahorro_mensual')}
            onHecho={() => setAnadiendo(false)}
          />
        ) : (
          <button
            type="button"
            onClick={() => setAnadiendo(true)}
            disabled={cargando}
            className="mt-auto flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-acento-borde font-semibold text-acento transition-colors hover:bg-acento-suave disabled:opacity-60"
          >
            <Plus aria-hidden="true" className="size-4" />
            {t('plan.anadir')}
          </button>
        ))}

      {!editable && (
        <Link to={rutaDeMes(mesDelPlanActual(hoy))} className={cx(clasesBoton('secundario'), 'mt-auto w-full')}>
          {t('plan.irActual')}
        </Link>
      )}
    </section>
  );
}

function Stepper({ titulo, importe, onCambiar }: { titulo: string; importe: string; onCambiar: (v: string) => void }) {
  const t = useT('analisis');
  const locale = useLocale();
  return (
    <div className="flex shrink-0 items-center rounded-xl border border-borde bg-superficie" role="group" aria-label={titulo}>
      <Button
        variante="fantasma"
        aria-label={t('plan.bajar', { objetivo: titulo })}
        icono={<Minus aria-hidden="true" className="size-4 text-acento" />}
        onClick={() => onCambiar(ajustarImporte(importe, -1))}
        className="w-11 px-0"
      />
      <span className="cifras min-w-16 text-center font-semibold text-texto" aria-live="polite">
        {formatearEuros(importe, locale, { sinCentimosSiRedondo: true })}
      </span>
      <Button
        variante="fantasma"
        aria-label={t('plan.subir', { objetivo: titulo })}
        icono={<Plus aria-hidden="true" className="size-4 text-acento" />}
        onClick={() => onCambiar(ajustarImporte(importe, 1))}
        className="w-11 px-0"
      />
    </div>
  );
}

interface PropsObjetivo {
  item: ItemPlan;
  mes: string;
  mesPlan: string;
  categoriasMes: readonly { nombre: string; gasto: string }[];
  balance: string | null;
  /** Límites: gasto de la categoría en el mes del plan (hasta hoy, o final si terminó). */
  gastadoPlan: string | null;
  /** Plan terminado: balance final de su mes (para el ahorro). */
  balancePlan: string | null;
  terminado: boolean;
  editable: boolean;
  onDescartar: () => void;
}

function ObjetivoPlan({ item, mes, mesPlan, categoriasMes, balance, gastadoPlan, balancePlan, terminado, editable, onDescartar }: PropsObjetivo) {
  const t = useT('analisis');
  const locale = useLocale();
  const nombreCategoria = useNombreCategoriaCatalogo();
  const [importe, setImporte] = useState(item.propuesto);
  const [editando, setEditando] = useState(false);
  const [aceptar, estadoAceptar] = useAnalisisAceptarObjetivoMutation();
  const [eliminar, estadoEliminar] = useEliminarObjetivoMutation();
  const mesTexto = mesEnFrase(mes, locale);
  const euros = (v: string) => formatearEuros(v, locale);

  const limite = item.tipo === 'limite_categoria';
  const nombre = item.categoria === null ? '' : nombreCategoria({ nombre: item.categoria });
  const titulo = limite ? t('plan.limite', { categoria: nombre }) : t('plan.ahorro');
  const gastado = limite ? (categoriasMes.find((c) => c.nombre === item.categoria)?.gasto ?? null) : null;
  let contexto: string | null = null;
  if (item.origen === 'propio') contexto = t('plan.creadoPorTi');
  else if (limite && gastado !== null) contexto = t('plan.gastaste', { mes: mesTexto, importe: euros(gastado) });
  else if (!limite && balance !== null)
    contexto = t(aCentimos(balance) < 0n ? 'plan.balanceNegativo' : 'plan.ahorraste', { mes: mesTexto, importe: euros(balance) });
  const sinCategoria = limite && item.categoriaId === null;
  const pendiente = editable && !sinCategoria && !item.aceptado;
  const conStepper = pendiente || (editable && editando);
  const vigente = item.aceptado ? (item.existente?.importe ?? importe) : importe;
  // Mes en curso: lo que ya se lleva gastado; «Ya superado» si pasa del límite.
  const superado = editable && limite && gastadoPlan !== null && compararImportes(gastadoPlan, vigente) > 0;
  // Plan terminado: resultado final de lo aceptado.
  const final = terminado && item.aceptado ? (limite ? gastadoPlan : balancePlan) : null;
  const estadoFinal = final === null ? null : estadoObjetivoMes({ tipo: item.tipo, importe: vigente, actual: final });

  const guardar = async () => {
    if (sinCategoria) return;
    const r = await aceptar({
      existenteId: item.existente?.id ?? null,
      tipo: item.tipo,
      categoria_id: limite ? item.categoriaId : null,
      importe,
      mes_plan: mesPlan,
    });
    if (!('error' in r)) setEditando(false);
  };
  const quitar = async () => {
    if (item.existente === null) return;
    await eliminar(item.existente.id);
  };
  const error = estadoAceptar.isError || estadoEliminar.isError;

  // Aceptado en el plan en curso: dos líneas (~90 px). Nombre e importe; «Llevas», «En tu plan» y Editar.
  const compacto = !terminado && item.aceptado && !editando;
  // «Llevas»: el gasto de la categoría o, en el ahorro, el balance del mes en curso (negativo en rojo).
  const llevado = !editable ? null : limite ? gastadoPlan : balancePlan;
  const enRojo = superado || (!limite && llevado !== null && aCentimos(llevado) < 0n);
  const llevas =
    llevado !== null ? (
      <p data-testid="llevas-plan" className={cx('cifras text-sm font-medium', enRojo ? 'text-negativo' : 'text-texto')}>
        {t('plan.llevas', { importe: euros(llevado) })}
      </p>
    ) : null;

  if (compacto) {
    return (
      <li data-testid="objetivo-plan" className="flex flex-col gap-1 rounded-2xl border border-acento bg-superficie px-4 pt-2.5 pb-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="min-w-0 truncate font-semibold text-texto">{titulo}</p>
          <span className="cifras shrink-0 text-lg font-semibold text-texto">
            {formatearEuros(item.existente?.importe ?? importe, locale, { sinCentimosSiRedondo: true })}
          </span>
        </div>
        <div className="flex min-h-11 items-center gap-3">
          <div className="min-w-0 flex-1">{llevas}</div>
          <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-acento">
            <Check aria-hidden="true" className="size-4" />
            {t(item.origen === 'propio' ? 'plan.creadoPorTi' : 'plan.enTuPlan')}
          </span>
          {editable && (
            <Button
              variante="fantasma"
              tamano="sm"
              onClick={() => {
                setImporte(item.existente?.importe ?? importe);
                setEditando(true);
              }}
              aria-label={`${t('plan.editar')}: ${titulo}`}
              className="-mr-2 min-h-11 shrink-0 px-2 text-apagado"
            >
              {t('plan.editar')}
            </Button>
          )}
        </div>
        {superado && (
          <p data-testid="ya-superado" className="flex items-start gap-1.5 pb-2 text-sm text-negativo">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              <span className="font-semibold">{t('plan.yaSuperado')}</span> {t('plan.sugerirAjuste')}
            </span>
          </p>
        )}
        {error && (
          <p role="alert" className="pb-2 text-sm text-negativo">
            {t('plan.error')}
          </p>
        )}
      </li>
    );
  }

  return (
    <li
      data-testid="objetivo-plan"
      className={cx(
        'flex flex-col gap-3 rounded-2xl border bg-superficie p-4',
        item.aceptado && !editando ? 'border-acento' : 'border-borde',
      )}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-texto">{titulo}</p>
          {contexto !== null && !terminado && <p className="text-sm text-apagado">{contexto}</p>}
          {llevas}
          {final !== null && (
            <p className="cifras text-sm text-apagado">
              {t(limite ? 'plan.gastoFinal' : 'plan.ahorroFinal', { importe: euros(final) })}
            </p>
          )}
          {sinCategoria && <p className="text-sm text-negativo">{t('plan.sinCategoria')}</p>}
        </div>
        {conStepper ? (
          <Stepper titulo={titulo} importe={importe} onCambiar={setImporte} />
        ) : (
          <span className="cifras shrink-0 text-xl font-semibold text-texto">
            {formatearEuros(item.aceptado ? (item.existente?.importe ?? importe) : importe, locale, { sinCentimosSiRedondo: true })}
          </span>
        )}
      </div>

      {superado && (
        <p data-testid="ya-superado" className="flex items-start gap-1.5 text-sm text-negativo">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            <span className="font-semibold">{t('plan.yaSuperado')}</span> {t('plan.sugerirAjuste')}
          </span>
        </p>
      )}

      {pendiente && (
        <div className="flex gap-2">
          <Button cargando={estadoAceptar.isLoading} onClick={() => void guardar()} className="flex-1">
            {t('plan.aceptar')}
          </Button>
          <Button variante="secundario" onClick={onDescartar}>
            {t('plan.descartar')}
          </Button>
        </div>
      )}

      {terminado && (
        <p
          data-testid="estado-plan-final"
          className={cx(
            'text-sm font-semibold',
            !item.aceptado ? 'text-apagado' : estadoFinal === 'cumplido' ? 'text-positivo' : estadoFinal === null ? 'text-apagado' : 'text-negativo',
          )}
        >
          {!item.aceptado
            ? t('plan.noAceptado')
            : estadoFinal === 'cumplido'
              ? t('plan.cumplido')
              : estadoFinal === 'superado'
                ? t('plan.superado')
                : estadoFinal === 'no_alcanzado'
                  ? t('plan.noAlcanzado')
                  : t('plan.enTuPlan')}
        </p>
      )}

      {editable && editando && (
        <div className="flex flex-wrap gap-2">
          <Button
            cargando={estadoAceptar.isLoading}
            disabled={item.existente !== null && compararImportes(item.existente.importe, importe) === 0}
            onClick={() => void guardar()}
            className="flex-1"
          >
            {t('plan.guardar')}
          </Button>
          <Button variante="secundario" cargando={estadoEliminar.isLoading} onClick={() => void quitar()}>
            {t('plan.quitar')}
          </Button>
          <Button variante="fantasma" onClick={() => setEditando(false)}>
            {t('plan.cancelar')}
          </Button>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-negativo">
          {t('plan.error')}
        </p>
      )}
    </li>
  );
}

interface PropsForm {
  mesPlan: string;
  objetivos: readonly Objetivo[];
  categorias: readonly { id: string; nombre: string; clave: string | null }[];
  /** false si ya hay un objetivo de ahorro: solo se pueden añadir límites. */
  conAhorro: boolean;
  onHecho: () => void;
}

/**
 * Objetivo propio para el plan: límite de una categoría de gasto o ahorro mensual. Si ya hay uno
 * activo del mismo tipo (y categoría), se actualiza y entra en el plan; nunca se duplica.
 */
function FormPropio({ mesPlan, objetivos, categorias, conAhorro, onHecho }: PropsForm) {
  const t = useT('analisis');
  const ti = useT('inicio');
  const tc = useT('common');
  const locale = useLocale();
  const [tipo, setTipo] = useState<TipoObjetivo>('limite_categoria');
  const [categoriaId, setCategoriaId] = useState('');
  const [texto, setTexto] = useState('');
  const [errores, setErrores] = useState<{ categoria?: string; importe?: string }>({});
  const [aceptar, estado] = useAnalisisAceptarObjetivoMutation();

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const importe = parsearImporteLocal(texto, locale);
    const nuevos: typeof errores = {};
    if (tipo === 'limite_categoria' && categoriaId === '') nuevos.categoria = ti('form.categoriaObligatoria');
    if (importe === null || aCentimos(importe) <= 0n) nuevos.importe = tc('campo.importeInvalido');
    setErrores(nuevos);
    if (importe === null || Object.keys(nuevos).length > 0) return;
    const categoria_id = tipo === 'limite_categoria' ? categoriaId : null;
    const existente = objetivos.find((o) => o.tipo === tipo && (tipo === 'ahorro_mensual' || o.categoria_id === categoria_id));
    const r = await aceptar({ existenteId: existente?.id ?? null, tipo, categoria_id, importe, mes_plan: mesPlan });
    if (!('error' in r)) onHecho();
  };

  return (
    <form
      noValidate
      aria-label={t('plan.formTitulo', { mes: mesEnFrase(mesPlan, locale) })}
      onSubmit={(e) => void enviar(e)}
      className="flex flex-col gap-3 rounded-2xl border border-borde bg-superficie p-4"
    >
      {conAhorro && (
        <SegmentedControl<TipoObjetivo>
          etiqueta={ti('form.tipo')}
          opciones={[
            { valor: 'limite_categoria', etiqueta: ti('form.tipo.limite') },
            { valor: 'ahorro_mensual', etiqueta: ti('form.tipo.ahorro') },
          ]}
          valor={tipo}
          onChange={setTipo}
          anchoCompleto
          tamano="sm"
        />
      )}
      {tipo === 'limite_categoria' && (
        <Select label={ti('form.categoria')} value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} error={errores.categoria}>
          <option value="">{ti('form.categoriaElegir')}</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {nombreDeCategoria(c, tc)}
            </option>
          ))}
        </Select>
      )}
      <MoneyInput
        label={tipo === 'limite_categoria' ? ti('form.importeLimite') : ti('form.importeAhorro')}
        value={texto}
        onChange={setTexto}
        error={errores.importe}
      />
      {estado.isError && (
        <p role="alert" className="text-sm text-negativo">
          {t('plan.error')}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" cargando={estado.isLoading} className="flex-1">
          {t('plan.guardar')}
        </Button>
        <Button variante="secundario" onClick={onHecho}>
          {t('plan.cancelar')}
        </Button>
      </div>
    </form>
  );
}
