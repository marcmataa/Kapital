import { useId, useState, type FormEvent, type ReactNode } from 'react';
import toast from 'react-hot-toast';
import { ChevronRight, Plus, RotateCcw, Search } from 'lucide-react';
import {
  CamposOtroBanco,
  COLORES_BANCO,
  validarNombreBanco,
} from '@/features/onboarding/components/SelectorBanco';
import type { Cuenta } from '@/shared/api/catalogos';
import { useIdioma, useT } from '@/shared/i18n';
import { useHoyUsuario } from '@/shared/hooks/useHoyUsuario';
import { NOMBRE_ENTIDAD, esEntidad, type Entidad } from '@/shared/lib/bancos';
import { cx } from '@/shared/lib/cx';
import { IMPORTE_MAXIMO, compararImportes, parsearImporteLocal } from '@/shared/lib/dinero';
import { formatearFecha } from '@/shared/lib/fechas';
import { BankLogo, Button, Input, MoneyInput, Sheet, importeParaEditar } from '@/shared/ui';
import { useConfigCrearBancoMutation, useConfigReabrirBancoMutation } from '../api/configuracionApi';
import { claveError } from '../api/errores';
import { AlertaError } from './AlertaError';
import { buscarBancos, cerradasDelBanco, entidadesAZ, estadoEntidad, populares, yaLoTuviste } from './anadirBanco';
import { CLASE_BOTON, CLASE_BOTONES, CLASE_TIRADOR } from './hoja';

interface Props {
  onCerrar: () => void;
  /** Todas las cuentas (abiertas y cerradas). */
  cuentas: readonly Cuenta[];
}

/**
 * Saldo escrito por el usuario, leído con el idioma activo → '1258.50'. Como `leer_saldo` en la
 * base: admite 0, pero no signos ni textos vacíos, y debe caber en numeric(12,2).
 */
export function leerSaldo(texto: string, locale: string): string | null {
  if (texto.includes('-')) return null;
  const saldo = parsearImporteLocal(texto, locale);
  if (saldo === null || compararImportes(saldo, IMPORTE_MAXIMO) > 0) return null;
  return saldo;
}

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Fecha de partida opcional: '' = hoy (null). Como `crear_banco`, no puede ser futura; una
 * cuenta nueva no tiene datos, así que cualquier fecha pasada respeta `validar_cuenta`.
 * 'invalida' si no es una fecha o es posterior a hoy.
 */
export function leerFechaInicial(texto: string, hoy: string): string | null | 'invalida' {
  if (texto === '') return null;
  if (!FECHA_ISO.test(texto) || texto > hoy) return 'invalida';
  return texto;
}

/** Banco elegido en el paso 1: del catálogo o «Otro» (nombre y color se escriben en el paso 2). */
type Eleccion = { entidad: Entidad } | { entidad: null; nombre: string; color: string };

type Paso = { paso: 'elegir' } | { paso: 'yaTuviste'; cuenta: Cuenta } | { paso: 'datos'; eleccion: Eleccion };

const CLASE_FILA =
  'flex min-h-14 w-full items-center gap-3 px-3 py-2.5 text-left text-texto transition-colors hover:bg-superficie-2 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent';
const CLASE_LISTA = 'divide-y divide-borde overflow-hidden rounded-2xl border border-borde';
const CLASE_SECCION = 'mb-2 text-sm font-medium text-apagado';

/** Fila de banco (logo, nombre, detalle) que lleva al paso siguiente. */
function FilaBanco({
  logo,
  nombre,
  detalle,
  deshabilitada = false,
  onClick,
}: {
  logo: ReactNode;
  nombre: string;
  detalle?: string | undefined;
  deshabilitada?: boolean;
  onClick: () => void;
}) {
  return (
    <li>
      <button type="button" className={CLASE_FILA} disabled={deshabilitada} onClick={onClick}>
        <span aria-hidden="true" className="contents">
          {logo}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-medium">{nombre}</span>
          {detalle !== undefined && <span className="text-sm text-apagado">{detalle}</span>}
        </span>
        {!deshabilitada && <ChevronRight aria-hidden="true" className="size-4 text-apagado" />}
      </button>
    </li>
  );
}

/**
 * Alta de un banco en dos pasos: 1) elegir el banco («Ya lo tuviste», «Populares», «Todos»,
 * buscador y «Otro banco»); 2) fecha de inicio y saldo (`crear_banco`). Si el banco ya lo
 * tuviste, antes se elige entre empezar de cero (cuenta nueva) o reabrir la anterior.
 */
export function SheetAnadirBanco({ onCerrar, cuentas }: Props) {
  const t = useT('configuracion');
  const { locale } = useIdioma();
  const idForm = useId();
  const [estado, setEstado] = useState<Paso>({ paso: 'elegir' });
  const [busqueda, setBusqueda] = useState('');
  const [saldo, setSaldo] = useState('');
  const [fecha, setFecha] = useState('');
  const [modo, setModo] = useState<'cero' | 'reabrir'>('cero');
  /** Cuenta cerrada que se reabrirá (si hay varias del mismo banco, la elige el usuario). */
  const [aReabrirId, setAReabrirId] = useState<string | null>(null);
  const [tocadoNombre, setTocadoNombre] = useState(false);
  const [errorFecha, setErrorFecha] = useState<string | undefined>();
  const [errorSaldo, setErrorSaldo] = useState<string | undefined>();
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const { hoy } = useHoyUsuario();
  const [crear, { isLoading }] = useConfigCrearBancoMutation();
  const [reabrir, estadoReabrir] = useConfigReabrirBancoMutation();

  // Solo las cuentas abiertas ocupan un nombre (la base permite repetir el de una cerrada).
  const nombresOcupados = cuentas.filter((c) => c.fecha_cierre === null).map((c) => c.nombre);
  const fechaCorta = (f: string) => formatearFecha(f, locale, 'corta');
  const periodo = (c: Cuenta) =>
    t('bancos.periodo', { inicio: fechaCorta(c.fecha_inicial), cierre: fechaCorta(c.fecha_cierre ?? c.fecha_inicial) });

  const irA = (siguiente: Paso) => {
    setErrorEnvio(null);
    setEstado(siguiente);
  };

  /** Una entidad del catálogo: si la tuviste, primero «¿qué quieres hacer?». */
  const elegirEntidad = (entidad: Entidad) => {
    const e = estadoEntidad(entidad, cuentas);
    if (e.tipo === 'cerrada') {
      elegirCerrada(e.cuenta);
    } else if (e.tipo === 'libre') {
      irA({ paso: 'datos', eleccion: { entidad } });
    }
  };

  function elegirCerrada(cuenta: Cuenta) {
    setModo('cero');
    setAReabrirId(cuenta.id);
    irA({ paso: 'yaTuviste', cuenta });
  }

  const elegirOtro = () => irA({ paso: 'datos', eleccion: { entidad: null, nombre: '', color: COLORES_BANCO[0].valor } });

  const crearBanco = async (e: FormEvent) => {
    e.preventDefault();
    if (estado.paso !== 'datos') return;
    const { eleccion } = estado;
    setErrorEnvio(null);
    setTocadoNombre(true);
    const normalizado = leerSaldo(saldo, locale);
    setErrorSaldo(normalizado === null ? t('anadir.saldoInvalido') : undefined);
    const fechaInicial = leerFechaInicial(fecha, hoy);
    setErrorFecha(fechaInicial === 'invalida' ? t('anadir.fechaInvalida') : undefined);
    const nombreValido = eleccion.entidad !== null || validarNombreBanco(eleccion.nombre, nombresOcupados) === null;
    if (normalizado === null || fechaInicial === 'invalida' || !nombreValido) return;
    const nombre = eleccion.entidad !== null ? NOMBRE_ENTIDAD[eleccion.entidad] : eleccion.nombre.trim();
    try {
      await crear({
        entidad: eleccion.entidad,
        nombre,
        color: eleccion.entidad !== null ? null : eleccion.color,
        saldo: normalizado,
        fechaInicial,
      }).unwrap();
      toast.success(t('anadir.hecho', { nombre }));
      onCerrar();
    } catch (error) {
      setErrorEnvio(
        t(
          claveError(error, {
            '23514': 'anadir.errorLimite',
            '23505': 'anadir.errorDuplicado',
            '22023': 'anadir.errorSaldo',
            '22007': 'anadir.fechaInvalida',
          }),
        ),
      );
    }
  };

  /** Paso «Ya tuviste»: empezar de cero lleva al paso 2; reabrir recupera la misma cuenta. */
  const continuarYaTuviste = async (cuenta: Cuenta) => {
    if (modo === 'cero') {
      irA({
        paso: 'datos',
        eleccion: esEntidad(cuenta.entidad)
          ? { entidad: cuenta.entidad }
          : { entidad: null, nombre: cuenta.nombre, color: cuenta.color ?? COLORES_BANCO[0].valor },
      });
      return;
    }
    setErrorEnvio(null);
    const elegida = cuentas.find((c) => c.id === aReabrirId) ?? cuenta;
    try {
      await reabrir(elegida.id).unwrap();
      toast.success(t('bancos.reabiertoHecho', { nombre: elegida.nombre }));
      onCerrar();
    } catch (error) {
      setErrorEnvio(t(claveError(error, { '23514': 'bancos.reabrirLimite', '23505': 'bancos.reabrirDuplicado' })));
    }
  };

  const subtitulo = (texto: string) => <span className="mt-0.5 block text-sm font-normal text-apagado">{texto}</span>;

  // ---------------------------------------------------------------- 1C · Ya tuviste este banco
  if (estado.paso === 'yaTuviste') {
    const { cuenta } = estado;
    const anteriores = cerradasDelBanco(cuenta, cuentas);
    const opciones = [
      { id: 'cero', icono: Plus, titulo: t('yaTuviste.cero'), texto: t('yaTuviste.ceroTexto', { nombre: cuenta.nombre }) },
      { id: 'reabrir', icono: RotateCcw, titulo: t('yaTuviste.reabrir'), texto: t('yaTuviste.reabrirTexto') },
    ] as const;
    return (
      <Sheet
        abierto
        onCerrar={onCerrar}
        className={CLASE_TIRADOR}
        titulo={
          <>
            {t('yaTuviste.titulo', { nombre: cuenta.nombre })}
            {subtitulo(t('yaTuviste.subtitulo', { fecha: fechaCorta(cuenta.fecha_cierre ?? cuenta.fecha_inicial) }))}
          </>
        }
        pie={
          <div className={CLASE_BOTONES}>
            <Button key="atras-ya" variante="secundario" className={CLASE_BOTON} onClick={() => irA({ paso: 'elegir' })}>
              {t('anadir.atras')}
            </Button>
            {/* Keys distintas a las del paso 2: si React reutilizara este botón, pasaría a
                type=submit en el mismo clic y el paso 2 se enviaría vacío. */}
            <Button
              key="continuar-ya"
              className={CLASE_BOTON}
              cargando={estadoReabrir.isLoading}
              onClick={() => void continuarYaTuviste(cuenta)}
            >
              {t('yaTuviste.continuar')}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <div role="radiogroup" aria-label={t('yaTuviste.titulo', { nombre: cuenta.nombre })} className="flex flex-col gap-3">
            {opciones.map(({ id, icono: Icono, titulo, texto }) => {
              const activa = modo === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={activa}
                  onClick={() => setModo(id)}
                  className={cx(
                    'flex min-h-11 items-start gap-3 rounded-2xl border-2 p-4 text-left transition-colors',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento',
                    activa ? 'border-acento bg-acento-suave' : 'border-borde hover:border-borde-fuerte',
                  )}
                >
                  <Icono aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-acento" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold text-texto">{titulo}</span>
                    <span className="text-sm text-apagado">{texto}</span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={cx(
                      'mt-0.5 size-5 shrink-0 rounded-full border-2',
                      activa ? 'border-acento bg-acento shadow-[inset_0_0_0_3px_var(--color-superficie)]' : 'border-borde-fuerte',
                    )}
                  />
                </button>
              );
            })}
          </div>
          {modo === 'reabrir' && anteriores.length > 1 && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium text-apagado">{t('yaTuviste.cual')}</legend>
              {anteriores.map((c) => (
                <label
                  key={c.id}
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-borde px-3 py-2 text-sm text-texto has-checked:border-acento has-checked:bg-acento-suave"
                >
                  <input
                    type="radio"
                    name={`${idForm}-reabrir`}
                    value={c.id}
                    checked={aReabrirId === c.id}
                    onChange={() => setAReabrirId(c.id)}
                    className="size-4 accent-(--color-acento)"
                  />
                  {periodo(c)}
                </label>
              ))}
            </fieldset>
          )}
          <AlertaError mensaje={errorEnvio} />
        </div>
      </Sheet>
    );
  }

  // ---------------------------------------------------------------- Paso 2 · Fecha y saldo
  if (estado.paso === 'datos') {
    const { eleccion } = estado;
    const errorNombre =
      eleccion.entidad === null ? validarNombreBanco(eleccion.nombre, nombresOcupados) : null;
    const mensajeNombre =
      errorNombre === 'ocupado'
        ? t('anadir.errorDuplicado')
        : errorNombre === 'vacio' && tocadoNombre
          ? t('anadir.nombreVacio')
          : undefined;
    const cambiarOtro = (cambios: Partial<{ nombre: string; color: string }>) => {
      if (eleccion.entidad !== null) return;
      setEstado({ paso: 'datos', eleccion: { ...eleccion, ...cambios } });
    };
    return (
      <Sheet
        abierto
        onCerrar={onCerrar}
        className={CLASE_TIRADOR}
        titulo={
          <>
            {t('anadir.titulo')}
            {subtitulo(t('anadir.paso2'))}
          </>
        }
        pie={
          <div className={CLASE_BOTONES}>
            <Button key="atras-datos" variante="secundario" className={CLASE_BOTON} onClick={() => irA({ paso: 'elegir' })}>
              {t('anadir.atras')}
            </Button>
            <Button key="guardar-datos" type="submit" form={idForm} className={CLASE_BOTON} cargando={isLoading}>
              {t('anadir.guardar')}
            </Button>
          </div>
        }
      >
        <form id={idForm} onSubmit={(e) => void crearBanco(e)} noValidate className="flex flex-col gap-5">
          {eleccion.entidad !== null ? (
            <div className="flex items-center gap-3">
              <BankLogo entidad={eleccion.entidad} nombre={NOMBRE_ENTIDAD[eleccion.entidad]} />
              <span className="flex-1 font-semibold text-texto">{NOMBRE_ENTIDAD[eleccion.entidad]}</span>
            </div>
          ) : (
            <CamposOtroBanco
              nombre={eleccion.nombre}
              color={eleccion.color}
              error={mensajeNombre}
              onNombre={(nombre) => cambiarOtro({ nombre })}
              onColor={(color) => cambiarOtro({ color })}
              onBlurNombre={() => setTocadoNombre(true)}
            />
          )}
          <Input
            type="date"
            label={t('anadir.fecha')}
            ayuda={t('anadir.fechaAyuda')}
            opcional
            value={fecha}
            max={hoy}
            error={errorFecha}
            className="min-w-0 [&_input]:w-full [&_input]:max-w-full [&_input]:min-w-0 [&_input]:appearance-none"
            onChange={(e) => {
              setFecha(e.target.value);
              setErrorFecha(undefined);
            }}
          />
          <MoneyInput
            label={
              fecha !== '' && leerFechaInicial(fecha, hoy) !== 'invalida' && fecha !== hoy
                ? t('anadir.saldoEn', { fecha: fechaCorta(fecha) })
                : t('anadir.saldo')
            }
            ayuda={fecha === '' ? t('anadir.saldoAyuda') : t('anadir.saldoEnAyuda')}
            value={saldo}
            onChange={setSaldo}
            normalizar={leerSaldo}
            error={errorSaldo}
            placeholder={importeParaEditar('0.00', locale)}
          />
          <AlertaError mensaje={errorEnvio} />
        </form>
      </Sheet>
    );
  }

  // ---------------------------------------------------------------- Paso 1 · Elegir banco
  const buscando = busqueda.trim() !== '';
  const resultados = buscarBancos(busqueda, cuentas, locale);
  const tuviste = yaLoTuviste(cuentas);
  const destacados = populares(cuentas);

  /** Fila de una entidad del catálogo según su estado (abierta = desactivada «Ya añadido»). */
  const filaEntidad = (entidad: Entidad) => {
    const e = estadoEntidad(entidad, cuentas);
    return (
      <FilaBanco
        key={entidad}
        logo={<BankLogo entidad={entidad} nombre={NOMBRE_ENTIDAD[entidad]} tamano="sm" />}
        nombre={NOMBRE_ENTIDAD[entidad]}
        detalle={
          e.tipo === 'abierta'
            ? t('anadir.yaAnadido')
            : e.tipo === 'cerrada'
              ? t('bancos.cerradoEl', { fecha: fechaCorta(e.cuenta.fecha_cierre ?? e.cuenta.fecha_inicial) })
              : undefined
        }
        deshabilitada={e.tipo === 'abierta'}
        onClick={() => elegirEntidad(entidad)}
      />
    );
  };

  /** Fila de un banco propio sin entidad («Otro»), abierto o cerrado. */
  const filaPropia = (c: Cuenta) => (
    <FilaBanco
      key={c.id}
      logo={<BankLogo entidad={null} nombre={c.nombre} color={c.color} tamano="sm" />}
      nombre={c.nombre}
      detalle={
        c.fecha_cierre === null
          ? t('anadir.yaAnadido')
          : t('bancos.cerradoEl', { fecha: fechaCorta(c.fecha_cierre) })
      }
      deshabilitada={c.fecha_cierre === null}
      onClick={() => elegirCerrada(c)}
    />
  );

  const filaOtro = (
    <FilaBanco
      logo={
        <span aria-hidden="true" className="inline-flex size-8 items-center justify-center rounded-lg bg-superficie-3 text-texto">
          <Plus className="size-4" />
        </span>
      }
      nombre={t('anadir.otro')}
      onClick={elegirOtro}
    />
  );

  return (
    <Sheet
      abierto
      onCerrar={onCerrar}
      className={CLASE_TIRADOR}
      titulo={
        <>
          {t('anadir.titulo')}
          {subtitulo(t('anadir.paso1'))}
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Input
          type="search"
          label={t('anadir.buscar')}
          etiquetaOculta
          placeholder={t('anadir.buscar')}
          value={busqueda}
          autoComplete="off"
          sufijo={<Search aria-hidden="true" className="size-4" />}
          onChange={(e) => setBusqueda(e.target.value)}
        />

        {buscando ? (
          <section aria-label={t('anadir.resultados')}>
            {resultados.entidades.length + resultados.propias.length === 0 && (
              <p role="status" className="mb-2 text-sm text-apagado">
                {t('anadir.sinResultados')}
              </p>
            )}
            <ul className={CLASE_LISTA}>
              {resultados.propias.map(filaPropia)}
              {resultados.entidades.map(filaEntidad)}
              {filaOtro}
            </ul>
          </section>
        ) : (
          <>
            {tuviste.length > 0 && (
              <section aria-labelledby={`${idForm}-tuviste`}>
                <h3 id={`${idForm}-tuviste`} className={CLASE_SECCION}>
                  {t('anadir.yaLoTuviste')}
                </h3>
                <ul className={CLASE_LISTA}>
                  {tuviste.map((c) => (
                    <FilaBanco
                      key={c.id}
                      logo={<BankLogo entidad={c.entidad} nombre={c.nombre} color={c.color} tamano="sm" />}
                      nombre={c.nombre}
                      detalle={t('bancos.cerradoEl', { fecha: fechaCorta(c.fecha_cierre ?? c.fecha_inicial) })}
                      onClick={() => elegirCerrada(c)}
                    />
                  ))}
                </ul>
              </section>
            )}

            <section aria-labelledby={`${idForm}-populares`}>
              <h3 id={`${idForm}-populares`} className={CLASE_SECCION}>
                {t('anadir.populares')}
              </h3>
              <div className="grid grid-cols-3 gap-2.5">
                {destacados.map((entidad) => (
                  <button
                    key={entidad}
                    type="button"
                    onClick={() => elegirEntidad(entidad)}
                    className="flex min-h-23 flex-col items-center justify-center gap-2 rounded-2xl border border-borde px-1.5 py-2.5 text-center text-xs leading-tight text-texto transition-colors hover:border-borde-fuerte focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
                  >
                    <span aria-hidden="true" className="contents">
                      <BankLogo entidad={entidad} nombre={NOMBRE_ENTIDAD[entidad]} className="pointer-events-none" />
                    </span>
                    <span>{NOMBRE_ENTIDAD[entidad]}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={elegirOtro}
                  className="flex min-h-23 flex-col items-center justify-center gap-2 rounded-2xl border border-borde px-1.5 py-2.5 text-center text-xs leading-tight text-texto transition-colors hover:border-borde-fuerte focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
                >
                  <span aria-hidden="true" className="inline-flex size-10 items-center justify-center rounded-xl bg-superficie-3 text-texto">
                    <Plus className="size-5" />
                  </span>
                  <span>{t('anadir.otro')}</span>
                </button>
              </div>
            </section>

            <section aria-labelledby={`${idForm}-todos`}>
              <h3 id={`${idForm}-todos`} className={CLASE_SECCION}>
                {t('anadir.todos')}
              </h3>
              <ul className={CLASE_LISTA}>{entidadesAZ(locale).map(filaEntidad)}</ul>
            </section>
          </>
        )}
      </div>
    </Sheet>
  );
}
