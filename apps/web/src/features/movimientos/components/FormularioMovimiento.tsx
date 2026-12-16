import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm, useWatch, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import toast from 'react-hot-toast';
import { ArrowDownUp, CalendarDays, ChevronDown, Landmark, StickyNote, TriangleAlert } from 'lucide-react';
import type { Categoria, Cuenta } from '@/shared/api/catalogos';
import { useNombreCuenta } from '@/shared/hooks/useNombreCuenta';
import { useIdioma, useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { aCentimos, desdeCentimos, importePositivo } from '@/shared/lib/dinero';
import { sumarDias } from '@/shared/lib/fechas';
import { Input, MoneyInput, SegmentedControl, importeParaEditar } from '@/shared/ui';
import {
  useMovimientosActualizarMutation,
  useMovimientosCrearMutation,
  useMovimientosDevolucionesDeQuery,
  useMovimientosObtenerQuery,
} from '../api/movimientosApi';
import {
  useMovimientosRegistrarDevolucionesMutation,
  useMovimientosSugerirCategoriaQuery,
  type GastoDevolvible,
} from '../api/sqlApi';
import { claveErrorMovimiento } from '../api/errores';
import { repartirDevolucion, repartoValido } from '../lib/reparto';
import type { Movimiento, TipoMovimiento } from '../lib/tipos';
import {
  CONCEPTO_MAXIMO,
  NOTAS_MAXIMO,
  crearEsquemaMovimiento,
  cuentaUsable,
  eligeCategoria,
  metodoAutomatico,
  metodosElegibles,
  tipoCategoria,
  type PayloadMovimiento,
  type ValoresMovimiento,
} from '../schemas/movimiento';
import { AjusteSaldoReal, PieFormulario } from './AjusteSaldoReal';
import { SelectorFecha } from './Calendario';
import {
  FilaFormulario,
  LogoCuenta,
  SelectFila,
  SelectorCategoria,
  SelectorMetodo,
  SelectorTipo,
  TarjetaFilas,
} from './SelectoresFormulario';
import { RepartoDevolucion } from './RepartoDevolucion';
import { SelectorGastoOriginal } from './SelectorGastoOriginal';

interface Props {
  inicial: ValoresMovimiento;
  cuentas: readonly Cuenta[];
  categorias: readonly Categoria[];
  hoy: string;
  /** Al editar: el movimiento tal como está guardado. */
  original?: Movimiento | undefined;
  /** Al editar un gasto: lo ya devuelto ('0.00' si nada). */
  devueltoOriginal?: string | null | undefined;
  onGuardado: () => void;
  onCancelar: () => void;
}

/** Nota en gris bajo el importe, según el tipo. */
const MENSAJE_TIPO: Partial<Record<TipoMovimiento, 'form.avisoTraspaso' | 'form.avisoDevolucion' | 'form.avisoAjuste'>> = {
  traspaso: 'form.avisoTraspaso',
  devolucion: 'form.avisoDevolucion',
  ajuste: 'form.avisoAjuste',
};

/** Signo visual del importe (el importe siempre es positivo; el tipo decide el signo). */
const SIGNO: Record<TipoMovimiento, '-' | '+' | null> = {
  gasto: '-',
  ingreso: '+',
  devolucion: '+',
  traspaso: null,
  ajuste: null,
};

/** Pausa tras escribir el concepto antes de pedir la sugerencia de categoría. */
const ESPERA_SUGERENCIA_MS = 400;

/**
 * Gasto vinculado a la devolución que se edita, con lo pendiente SIN contar esa devolución
 * (pendiente = importe − devuelto + importe actual de la devolución). Céntimos enteros.
 */
function gastoDeLaDevolucion(
  gasto: Movimiento | null | undefined,
  devuelto: string | undefined,
  original: Movimiento | undefined,
): GastoDevolvible | null {
  if (gasto == null || devuelto === undefined || original === undefined || gasto.tipo !== 'gasto') return null;
  const propio = original.devolucion_de === gasto.id ? aCentimos(original.importe) : 0n;
  return {
    id: gasto.id,
    fecha: gasto.fecha,
    concepto: gasto.concepto,
    comercio: gasto.comercio,
    importe: gasto.importe,
    pendiente: desdeCentimos(aCentimos(gasto.importe) - aCentimos(devuelto) + propio),
    categoria_id: gasto.categoria_id ?? '',
    cuenta_id: gasto.cuenta_id,
    puntuacion: 0,
    motivo: 'reciente',
  };
}

/**
 * Formulario de movimiento. Orden: Importe → Concepto → Categoría → Cuenta → Método → Fecha →
 * Notas. El método lo pone la cuenta y solo se pregunta si hay varios posibles (`metodosElegibles`).
 * En una devolución, el «Gasto original» (obligatorio) va justo después del concepto y no hay
 * selector de categoría: se hereda del gasto. Los errores salen al guardar o al salir de un
 * importe mal escrito (nunca por dejar un campo vacío). Un ajuste NUEVO se hace por saldo real (AjusteSaldoReal); al editar
 * un ajuste existente se corrige su importe y sentido.
 */
export function FormularioMovimiento({
  inicial,
  cuentas,
  categorias,
  hoy,
  original,
  devueltoOriginal = null,
  onGuardado,
  onCancelar,
}: Props) {
  const t = useT('movimientos');
  const nombreCuenta = useNombreCuenta();
  const { locale } = useIdioma();
  const [crear] = useMovimientosCrearMutation();
  const [actualizar] = useMovimientosActualizarMutation();
  const [registrarDevoluciones] = useMovimientosRegistrarDevolucionesMutation();
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  // Si el usuario elige el método (o la categoría) a mano, nada lo cambia por él mientras siga valiendo.
  const [metodoTocado, setMetodoTocado] = useState(original !== undefined);
  const [categoriaTocada, setCategoriaTocada] = useState(original !== undefined);

  // El esquema depende de datos que cambian (gasto elegido, catálogos): el resolver usa siempre el último.
  const esquemaRef = useRef<ReturnType<typeof crearEsquemaMovimiento> | null>(null);
  const resolver = useMemo<Resolver<ValoresMovimiento, unknown, PayloadMovimiento>>(
    () => (valores, contexto, opciones) => {
      if (esquemaRef.current === null) return { values: {}, errors: {} };
      return zodResolver(esquemaRef.current)(valores, contexto, opciones);
    },
    [],
  );

  const {
    control,
    register,
    handleSubmit,
    setValue,
    getValues,
    setFocus,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<ValoresMovimiento, unknown, PayloadMovimiento>({
    defaultValues: inicial,
    resolver,
    // Errores al guardar (salir de un campo vacío no es un error); después se corrigen al escribir.
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  // Al crear, el importe recibe el foco (el teclado decimal sale directamente en el móvil).
  useEffect(() => {
    if (original === undefined && inicial.tipo !== 'ajuste') setFocus('importe');
  }, [original, inicial.tipo, setFocus]);

  const [tipo, categoriaId, cuentaId, destinoId, devolucionDe, concepto, fecha, importeTexto, metodo] = useWatch({
    control,
    name: ['tipo', 'categoria_id', 'cuenta_id', 'cuenta_destino_id', 'devolucion_de', 'concepto', 'fecha', 'importe', 'metodo'],
  });

  // Método de pago: lo decide la cuenta (efectivo → efectivo; banco → tarjeta o transferencia) y
  // solo se cambia entre los que tienen sentido. Si el usuario eligió uno que sigue valiendo, se respeta.
  const tipoCuenta = cuentas.find((c) => c.id === cuentaId)?.tipo;
  const claveCategoria = categorias.find((c) => c.id === categoriaId)?.clave ?? null;
  const contextoMetodo = useMemo(
    () => ({ tipo, cuenta: tipoCuenta === undefined ? undefined : { tipo: tipoCuenta }, claveCategoria }),
    [tipo, tipoCuenta, claveCategoria],
  );
  const metodos = metodosElegibles(contextoMetodo);
  const contextoInicial = useRef(contextoMetodo);
  useEffect(() => {
    // Al editar, el método guardado se respeta hasta que cambie la cuenta, el tipo o la categoría.
    if (original !== undefined && contextoMetodo === contextoInicial.current) return;
    const actual = getValues('metodo');
    if (!metodoTocado || !metodosElegibles(contextoMetodo).some((m) => m === actual)) {
      const auto = metodoAutomatico(contextoMetodo);
      if (actual !== auto) setValue('metodo', auto);
    }
  }, [contextoMetodo, metodoTocado, original, getValues, setValue]);
  // Un método antiguo que ya no está entre los posibles (al editar) se sigue viendo elegido.
  const opcionesMetodo =
    metodos.length > 0 && metodo !== '' && !metodos.includes(metodo) ? [metodo, ...metodos] : metodos;

  // Devolución: gasto elegido. Al editar una vinculada, se parte de su gasto actual.
  const vinculadoAntes = original?.tipo === 'devolucion' ? original.devolucion_de : null;
  const gastoActualQ = useMovimientosObtenerQuery(vinculadoAntes ?? '', { skip: vinculadoAntes === null });
  const devueltoActualQ = useMovimientosDevolucionesDeQuery(vinculadoAntes ?? '', { skip: vinculadoAntes === null });
  const [gastoEscogido, setGastoEscogido] = useState<GastoDevolvible | null>(null);
  const gastoInicial = useMemo(
    () => gastoDeLaDevolucion(gastoActualQ.data, devueltoActualQ.data?.total, original),
    [gastoActualQ.data, devueltoActualQ.data?.total, original],
  );
  const gastoElegido = gastoEscogido ?? (gastoInicial?.id === devolucionDe ? gastoInicial : null);
  const vinculado = tipo === 'devolucion' && gastoElegido?.id === devolucionDe ? gastoElegido : null;

  // Devolución NUEVA: uno o varios gastos (una devolución por gasto) y, si sobra, un ingreso
  // (reglas, sección 3, cambio del 02/11/2026). Al editar se edita solo esa fila, como siempre.
  const varios = tipo === 'devolucion' && original === undefined;
  const [seleccion, setSeleccion] = useState<GastoDevolvible[]>([]);
  const [manuales, setManuales] = useState<Record<string, string>>({});
  const [importeAuto, setImporteAuto] = useState(false);
  // Se intentó guardar con un reparto que no cuadra: el aviso se queda hasta que cuadre.
  const [repartoIntentado, setRepartoIntentado] = useState(false);
  const categoriasIngreso = categorias.filter((c) => c.tipo === 'ingreso' && !c.archivada);
  const otrosIngresos = categoriasIngreso.find((c) => c.clave === 'otros_ingresos')?.id ?? '';
  const [categoriaSobranteElegida, setCategoriaSobrante] = useState<string | null>(null);
  const categoriaSobrante = categoriaSobranteElegida ?? otrosIngresos;
  const total = importePositivo(importeTexto, locale);
  const reparto = varios
    ? repartirDevolucion(
        total,
        seleccion,
        Object.fromEntries(Object.entries(manuales).map(([id, texto]) => [id, importePositivo(texto, locale)])),
      )
    : null;

  const pendiente = varios ? null : (vinculado?.pendiente ?? null);
  const fechaGasto = varios
    ? (seleccion.map((g) => g.fecha).sort().at(-1) ?? null)
    : (vinculado?.fecha ?? null);

  const esquema = useMemo(
    () =>
      crearEsquemaMovimiento({
        t,
        locale,
        hoy,
        cuentas,
        categorias,
        nombreCuenta,
        devueltoOriginal,
        tipoOriginal: original?.tipo ?? null,
        pendienteGastoOriginal: pendiente,
        fechaGastoOriginal: fechaGasto,
      }),
    [t, locale, hoy, cuentas, categorias, nombreCuenta, devueltoOriginal, original?.tipo, pendiente, fechaGasto],
  );
  useLayoutEffect(() => {
    esquemaRef.current = esquema;
  }, [esquema]);

  // Categorías en el orden de Configuración (listarCategorias ya viene por `orden`).
  const tipoCat = tipoCategoria(tipo);
  const categoriasTipo = categorias.filter((c) => c.tipo === tipoCat && (!c.archivada || c.id === inicial.categoria_id));

  // Sugerencia de categoría por el concepto (sugerir_categoria), tras una pausa al escribir.
  const [conceptoPedido, setConceptoPedido] = useState('');
  useEffect(() => {
    const id = window.setTimeout(() => setConceptoPedido(concepto.trim()), ESPERA_SUGERENCIA_MS);
    return () => window.clearTimeout(id);
  }, [concepto]);
  const sugerenciaQ = useMovimientosSugerirCategoriaQuery(
    { concepto: conceptoPedido, tipo: tipoCat },
    { skip: !eligeCategoria(tipo) || categoriaTocada || conceptoPedido.length < 3 },
  );
  const sugerida =
    eligeCategoria(tipo) &&
    !categoriaTocada &&
    sugerenciaQ.data != null &&
    categoriasTipo.some((c) => c.id === sugerenciaQ.data)
      ? sugerenciaQ.data
      : null;
  useEffect(() => {
    if (sugerida !== null && getValues('categoria_id') !== sugerida) {
      setValue('categoria_id', sugerida, { shouldValidate: false });
    }
  }, [sugerida, getValues, setValue]);

  const abiertas = cuentas.filter(cuentaUsable);
  const tipoBloqueado = original?.tipo === 'gasto' && devueltoOriginal !== null && devueltoOriginal !== '0.00';
  // Devolución antigua sin vínculo: solo se puede guardar vinculándola (validar_devolucion).
  const sinVincular = tipo === 'devolucion' && original?.tipo === 'devolucion' && original.devolucion_de === null && devolucionDe === '';
  const fechasInicio = [cuentaId, tipo === 'traspaso' ? destinoId : '']
    .map((id) => cuentas.find((c) => c.id === id)?.fecha_inicial)
    .filter((f): f is string => f !== undefined)
    .sort();
  const fechaMinima = fechasInicio[fechasInicio.length - 1];
  const ayer = sumarDias(hoy, -1);

  const cambiarTipo = (nuevo: TipoMovimiento) => {
    setValue('tipo', nuevo);
    const cat = categorias.find((c) => c.id === categoriaId);
    if (eligeCategoria(nuevo) && cat !== undefined && cat.tipo !== tipoCategoria(nuevo)) {
      setValue('categoria_id', '');
      setCategoriaTocada(false);
    }
    if (nuevo !== 'devolucion') {
      setValue('devolucion_de', '');
      setGastoEscogido(null);
      setSeleccion([]);
      setManuales({});
    }
    if (nuevo === 'traspaso' && destinoId === cuentaId) setValue('cuenta_destino_id', '');
  };

  /**
   * Devolución: el usuario elige (o confirma una sugerencia de) su gasto original. Nunca se elige
   * solo. Se rellena la cuenta (sigue siendo editable) y, si el importe está vacío, lo pendiente.
   * La categoría la pone la base (la del gasto); aquí solo se muestra.
   */
  const elegirGastoOriginal = (g: GastoDevolvible) => {
    setGastoEscogido(g);
    setValue('devolucion_de', g.id, { shouldValidate: true });
    setValue('categoria_id', g.categoria_id);
    if (cuentaUsable(cuentas.find((c) => c.id === g.cuenta_id))) {
      setValue('cuenta_id', g.cuenta_id);
    }
    if (getValues('importe').trim() === '') setValue('importe', importeParaEditar(g.pendiente, locale));
  };

  /**
   * Devolución nueva: marca o desmarca un gasto (en el orden en que se marcan). Nunca se marca
   * solo. El primero rellena la cuenta (editable). Si el importe está vacío (o lo rellenamos
   * nosotros), pasa a ser lo pendiente de todos los marcados; si lo escribió el usuario, se reparte.
   */
  const alternarGasto = (g: GastoDevolvible) => {
    const marcado = seleccion.some((x) => x.id === g.id);
    const nueva = marcado ? seleccion.filter((x) => x.id !== g.id) : [...seleccion, g];
    setSeleccion(nueva);
    if (marcado) {
      setManuales((m) => Object.fromEntries(Object.entries(m).filter(([id]) => id !== g.id)));
    }
    setValue('devolucion_de', nueva[0]?.id ?? '', { shouldValidate: nueva.length > 0 });
    const primero = nueva[0];
    if (!marcado && nueva.length === 1 && primero && cuentaUsable(cuentas.find((c) => c.id === primero.cuenta_id))) {
      setValue('cuenta_id', primero.cuenta_id);
    }
    if (getValues('importe').trim() === '' || importeAuto) {
      const suma = nueva.reduce((s, x) => s + aCentimos(x.pendiente), 0n);
      setValue('importe', suma > 0n ? importeParaEditar(desdeCentimos(suma), locale) : '');
      setImporteAuto(suma > 0n);
    }
  };

  const enviar = handleSubmit(async (payload) => {
    setErrorEnvio(null);
    if (varios) {
      if (!repartoValido(reparto)) {
        setRepartoIntentado(true);
        return;
      }
      const r = await registrarDevoluciones({
        fecha: payload.fecha,
        cuenta: payload.cuenta_id,
        concepto: payload.concepto,
        metodo: payload.metodo,
        notas: payload.notas,
        repartos: reparto.lineas.map((l) => ({ gasto: l.id, importe: l.importe ?? '' })),
        sobrante: reparto.sobrante,
        categoriaSobrante: reparto.sobrante === null || categoriaSobrante === '' ? null : categoriaSobrante,
      });
      if ('error' in r) {
        setErrorEnvio(t(claveErrorMovimiento(r.error)));
        return;
      }
      toast.success(t('form.creado'));
      onGuardado();
      return;
    }
    const r = original === undefined ? await crear(payload) : await actualizar({ id: original.id, payload });
    if ('error' in r) {
      setErrorEnvio(t(claveErrorMovimiento(r.error)));
      return;
    }
    toast.success(t(original === undefined ? 'form.creado' : 'form.actualizado'));
    onGuardado();
  });

  const selectorTipo = (
    <div className="flex flex-col gap-1.5">
      <SelectorTipo
        valor={tipo}
        deshabilitado={tipoBloqueado}
        onChange={(v) => {
          if (v !== tipo) cambiarTipo(v);
        }}
      />
      {tipoBloqueado && <p className="text-xs text-apagado">{t('form.tipoBloqueado')}</p>}
      {errors.tipo?.message !== undefined && <p className="text-xs font-medium text-negativo">{errors.tipo.message}</p>}
    </div>
  );

  // Ajuste nuevo: por saldo real (la diferencia la calcula la base).
  if (tipo === 'ajuste' && original === undefined) {
    return (
      <div className="flex min-h-full flex-1 flex-col gap-5 sm:gap-4">
        {selectorTipo}
        <AjusteSaldoReal cuentas={cuentas} cuentaInicial={cuentaId} onGuardado={onGuardado} onCancelar={onCancelar} />
      </div>
    );
  }

  const etiquetaCuenta = {
    gasto: t('form.saleDe'),
    ingreso: t('form.entraEn'),
    devolucion: t('form.entraEn'),
    traspaso: t('form.desde'),
    ajuste: t('form.cuentaAjuste'),
  }[tipo];
  const aviso = MENSAJE_TIPO[tipo];
  const cuentaElegida = cuentas.find((c) => c.id === cuentaId);
  const cuentaDestino = cuentas.find((c) => c.id === destinoId);

  const opcionesCuenta = (excluir: string | null) => (
    <>
      <option value="">{t('form.elegirCuenta')}</option>
      {abiertas.map((c) => (
        <option key={c.id} value={c.id} disabled={c.id === excluir}>
          {nombreCuenta(c)}
        </option>
      ))}
    </>
  );

  // Traspaso: «Desde» y «Hacia» juntas, con sus logos y un botón para intercambiarlas.
  const filasTraspaso = [
    { campo: 'cuenta_id' as const, etiqueta: t('form.desde'), cuenta: cuentaElegida, error: errors.cuenta_id?.message, excluir: null },
    {
      campo: 'cuenta_destino_id' as const,
      etiqueta: t('form.hacia'),
      cuenta: cuentaDestino,
      error: errors.cuenta_destino_id?.message,
      excluir: cuentaId,
    },
  ];
  const tarjetaTraspaso = (
    <TarjetaFilas className="relative">
      {filasTraspaso.map((f) => (
        <div key={f.campo} className="flex flex-col px-3.5 py-3 pr-16">
          <div className="flex items-center gap-3">
            <LogoCuenta cuenta={f.cuenta} />
            <div className="flex min-w-0 flex-1 flex-col">
              <label htmlFor={`${f.campo}-traspaso`} className="text-[13px] text-apagado">
                {f.etiqueta}
              </label>
              <div className="relative min-w-0">
                <select
                  id={`${f.campo}-traspaso`}
                  aria-invalid={f.error ? true : undefined}
                  className="w-full min-w-0 appearance-none truncate bg-transparent pr-6 text-base font-semibold text-texto focus:outline-none focus-visible:underline [&>option]:bg-superficie"
                  {...register(f.campo)}
                >
                  {opcionesCuenta(f.excluir)}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 right-0 size-4 -translate-y-1/2 text-apagado"
                />
              </div>
            </div>
          </div>
          {f.error && <p className="pt-1.5 text-xs font-medium text-negativo">{f.error}</p>}
        </div>
      ))}
      <button
        type="button"
        aria-label={t('form.intercambiar')}
        onClick={() => {
          const [origen, destino] = getValues(['cuenta_id', 'cuenta_destino_id']);
          setValue('cuenta_id', destino);
          setValue('cuenta_destino_id', origen);
        }}
        className="absolute top-1/2 right-3.5 flex size-11 -translate-y-1/2 items-center justify-center rounded-full border border-acento-borde bg-acento-suave text-acento transition-colors hover:bg-superficie-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
      >
        <ArrowDownUp aria-hidden="true" className="size-5" />
      </button>
    </TarjetaFilas>
  );

  return (
    <form onSubmit={(e) => void enviar(e)} noValidate className="flex min-h-full flex-1 flex-col gap-5 sm:gap-4">
      {selectorTipo}

      {sinVincular && (
        <p
          role="note"
          className="flex gap-2 rounded-xl border border-aviso-borde bg-aviso-suave px-3 py-2.5 text-sm text-aviso"
        >
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {t('form.devolucionSinVincular')}
        </p>
      )}

      <Controller
        name="importe"
        control={control}
        render={({ field, fieldState }) => (
          <MoneyInput
            label={t('form.importe')}
            grande={{ signo: SIGNO[tipo], positivo: tipo === 'ingreso' || tipo === 'devolucion' }}
            value={field.value}
            onChange={(texto) => {
              // Normalizar al salir no cuenta como escribirlo el usuario.
              if (importePositivo(texto, locale) !== importePositivo(field.value, locale)) setImporteAuto(false);
              field.onChange(texto);
              if (fieldState.error) void trigger('importe');
            }}
            onBlur={() => {
              field.onBlur();
              // Solo si se ha escrito algo: salir de un importe vacío no es un error.
              if (getValues('importe').trim() !== '') void trigger('importe');
            }}
            name={field.name}
            ref={field.ref}
            error={fieldState.error?.message}
            ayuda={aviso !== undefined ? t(aviso) : undefined}
            className="[&>p]:text-sm"
          />
        )}
      />

      {tipo === 'ajuste' && (
        <Controller
          name="sentido"
          control={control}
          render={({ field }) => (
            <SegmentedControl
              etiqueta={t('form.sentido')}
              anchoCompleto
              valor={field.value}
              onChange={field.onChange}
              opciones={[
                { valor: 'suma', etiqueta: t('sentido.suma') },
                { valor: 'resta', etiqueta: t('sentido.resta') },
              ]}
            />
          )}
        />
      )}

      {tipo === 'traspaso' && tarjetaTraspaso}

      <Input
        label={t('form.concepto')}
        maxLength={CONCEPTO_MAXIMO}
        autoComplete="off"
        error={errors.concepto?.message}
        {...register('concepto')}
      />

      {varios && (
        <>
          <SelectorGastoOriginal
            multiple
            seleccion={seleccion}
            onAlternar={alternarGasto}
            concepto={concepto}
            importe={importeTexto}
            fecha={fecha}
            excluir={null}
            categorias={categorias}
            error={errors.devolucion_de?.message}
          />
          {seleccion.length > 0 && (
            <RepartoDevolucion
              seleccion={seleccion}
              reparto={reparto}
              total={total}
              manuales={manuales}
              onImporte={(id, texto) => setManuales((m) => ({ ...m, [id]: texto }))}
              onRepartir={() => setManuales({})}
              onQuitar={alternarGasto}
              categoriasIngreso={categoriasIngreso}
              categoriaSobrante={categoriaSobrante}
              onCategoriaSobrante={setCategoriaSobrante}
            />
          )}
        </>
      )}

      {tipo === 'devolucion' && !varios && (
        <SelectorGastoOriginal
          valor={devolucionDe}
          elegido={vinculado}
          concepto={concepto}
          importe={importeTexto}
          fecha={fecha}
          excluir={original?.id ?? null}
          categorias={categorias}
          error={errors.devolucion_de?.message}
          onElegir={elegirGastoOriginal}
        />
      )}

      {eligeCategoria(tipo) && (
        <Controller
          name="categoria_id"
          control={control}
          render={({ field, fieldState }) => (
            <SelectorCategoria
              etiqueta={t('form.categoria')}
              categorias={categoriasTipo}
              valor={field.value}
              sugerida={sugerida}
              error={fieldState.error?.message}
              onChange={(id) => {
                setCategoriaTocada(true);
                field.onChange(id);
              }}
            />
          )}
        />
      )}

      <TarjetaFilas>
        {tipo !== 'traspaso' && (
          <SelectFila
            icono={Landmark}
            etiqueta={etiquetaCuenta}
            adorno={<LogoCuenta cuenta={cuentaElegida} />}
            error={errors.cuenta_id?.message}
            {...register('cuenta_id')}
          >
            {opcionesCuenta(null)}
          </SelectFila>
        )}

        {opcionesMetodo.length > 0 && (
          <SelectorMetodo
            etiqueta={t('form.metodo')}
            metodos={opcionesMetodo}
            valor={metodo}
            error={errors.metodo?.message}
            onChange={(m) => {
              setMetodoTocado(true);
              setValue('metodo', m, { shouldValidate: true });
            }}
          />
        )}

        <FilaFormulario icono={CalendarDays} etiqueta={t('form.fecha')} error={errors.fecha?.message}>
          <SelectorFecha
            etiqueta={t('form.fecha')}
            valor={fecha}
            hoy={hoy}
            min={fechaMinima}
            max={hoy}
            onCambiar={(f) => setValue('fecha', f, { shouldValidate: true })}
          />
          <div
            role="group"
            aria-label={t('form.atajosFecha')}
            // Móvil: si no caben junto a la fecha (medido por idioma) o la fecha lleva el año, se ocultan los dos;
            // la fecha se cambia en el calendario. En ordenador se ven siempre.
            className={cx(
              'ml-auto flex shrink-0 gap-1.5 max-[410px]:hidden [:lang(ca)_&]:max-[420px]:hidden [:lang(en)_&]:max-[450px]:hidden',
              fecha.slice(0, 4) !== hoy.slice(0, 4) && 'max-sm:hidden',
            )}
          >
            {[
              { valor: hoy, etiqueta: t('form.hoy') },
              { valor: ayer, etiqueta: t('form.ayer') },
            ].map((o) => (
              <button
                key={o.valor}
                type="button"
                aria-pressed={fecha === o.valor}
                onClick={() => setValue('fecha', o.valor, { shouldValidate: true })}
                className={cx(
                  'area-tactil rounded-full border px-2.5 py-1 text-sm transition-colors',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento',
                  fecha === o.valor
                    ? 'border-acento bg-acento-suave font-semibold text-texto'
                    : 'border-borde-input text-texto hover:bg-superficie-2',
                )}
              >
                {o.etiqueta}
              </button>
            ))}
          </div>
        </FilaFormulario>

        <FilaFormulario
          icono={StickyNote}
          etiqueta={tipo === 'ajuste' ? t('form.notaAjuste') : t('form.notas')}
          htmlFor="notas-movimiento"
          error={errors.notas?.message}
          idError="notas-movimiento-error"
        >
          {/* Una línea que crece al escribir. */}
          <textarea
            id="notas-movimiento"
            rows={1}
            maxLength={NOTAS_MAXIMO}
            placeholder={tipo === 'ajuste' ? t('form.notaAjustePlaceholder') : t('form.notasPlaceholder')}
            aria-invalid={errors.notas ? true : undefined}
            aria-describedby={errors.notas ? 'notas-movimiento-error' : undefined}
            onInput={(e) => {
              const el = e.currentTarget;
              el.style.height = 'auto';
              el.style.height = `${el.scrollHeight}px`;
            }}
            className="block w-full resize-none overflow-hidden bg-transparent py-4 text-base sm:py-3 text-texto placeholder:text-tenue focus:outline-none sm:text-[15px]"
            {...register('notas')}
          />
        </FilaFormulario>
      </TarjetaFilas>

      {varios && repartoIntentado && !repartoValido(reparto) && (
        <p role="alert" className="rounded-xl bg-negativo-suave px-3 py-2.5 text-sm font-medium text-negativo">
          {t('form.repartoRevisa')}
        </p>
      )}

      {errorEnvio !== null && (
        <p role="alert" className="rounded-xl bg-negativo-suave px-3 py-2.5 text-sm font-medium text-negativo">
          {errorEnvio}
        </p>
      )}

      <PieFormulario
        cancelar={t('form.cancelar')}
        guardar={t('form.guardar')}
        cargando={isSubmitting}
        onCancelar={onCancelar}
      />
    </form>
  );
}
