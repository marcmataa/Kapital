import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Check, Minus, Plus, Sparkles } from 'lucide-react';
import { useEliminarObjetivoMutation, useListarCategoriasQuery, useListarObjetivosQuery, type Objetivo } from '@/shared/api/catalogos';
import { useNombreCategoriaCatalogo } from '@/shared/hooks/useNombreCategoria';
import { useT } from '@/shared/i18n';
import { nombreCategoria as nombreDeCategoria } from '@/shared/lib/categorias';
import { aCentimos, compararImportes, formatearEuros, parsearImporteLocal } from '@/shared/lib/dinero';
import { cx } from '@/shared/lib/cx';
import { sumarMeses } from '@/shared/lib/fechas';
import { Button, MoneyInput, SegmentedControl, Select, clasesBoton } from '@/shared/ui';
import { useAnalisisAceptarObjetivoMutation } from '../api/analisisApi';
import { useLocale } from '../hooks/useLocale';
import { ajustarImporte, itemsPlan, mesDelPlanActual, type ItemPlan } from '../lib/analisisMes';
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
 * duplicarlo; «Descartar» oculta la propuesta en este dispositivo. Los planes anteriores al del
 * mes en curso son de solo lectura.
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

  const deGasto = (categorias.data ?? []).filter((c) => c.tipo === 'gasto' && !c.archivada);
  const items = itemsPlan(
    propuestas,
    objetivos.data ?? [],
    mesPlan,
    (nombre) => deGasto.find((c) => c.nombre === nombre)?.id ?? null,
    (id) => (categorias.data ?? []).find((c) => c.id === id)?.nombre ?? null,
  ).filter((i) => i.aceptado || !descartados.includes(claveItem(i)));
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
        <ul className="flex flex-col gap-3">
          {items.map((item) => (
            <ObjetivoPlan
              key={claveItem(item)}
              item={item}
              mes={mes}
              mesPlan={mesPlan}
              categoriasMes={categoriasMes}
              balance={balance}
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
            categorias={deGasto}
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
  editable: boolean;
  onDescartar: () => void;
}

function ObjetivoPlan({ item, mes, mesPlan, categoriasMes, balance, editable, onDescartar }: PropsObjetivo) {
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
          {contexto !== null && <p className="text-sm text-apagado">{contexto}</p>}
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

      {item.aceptado && !editando && (
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-semibold text-acento">
            <Check aria-hidden="true" className="size-4" />
            {t('plan.enTuPlan')}
          </span>
          {editable && (
            <Button
              variante="fantasma"
              onClick={() => {
                setImporte(item.existente?.importe ?? importe);
                setEditando(true);
              }}
              aria-label={`${t('plan.editar')}: ${titulo}`}
              className="text-apagado"
            >
              {t('plan.editar')}
            </Button>
          )}
        </div>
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
  onHecho: () => void;
}

/**
 * Objetivo propio para el plan: límite de una categoría de gasto o ahorro mensual. Si ya hay uno
 * activo del mismo tipo (y categoría), se actualiza y entra en el plan; nunca se duplica.
 */
function FormPropio({ mesPlan, objetivos, categorias, onHecho }: PropsForm) {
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
