import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { Landmark, StickyNote } from 'lucide-react';
import type { Cuenta } from '@/shared/api/catalogos';
import { useNombreCuenta } from '@/shared/hooks/useNombreCuenta';
import { useIdioma, useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { formatearEuros } from '@/shared/lib/dinero';
import { Button, MoneyInput, SegmentedControl, importeParaEditar } from '@/shared/ui';
import { useMovimientosCalcularAjusteQuery, useMovimientosCrearAjusteMutation } from '../api/sqlApi';
import { type TipoSaldoPasivo, claveErrorAjuste, estadoPasivo, leerImportePasivo, leerSaldoReal } from '../lib/ajuste';
import { NOTAS_MAXIMO, cuentaUsable } from '../schemas/movimiento';
import { FilaFormulario, LogoCuenta, SelectFila, TarjetaFilas } from './SelectoresFormulario';

interface Props {
  cuentas: readonly Cuenta[];
  cuentaInicial: string;
  onGuardado: () => void;
  onCancelar: () => void;
  /** Avisa al cambiar de cuenta en el selector (la hoja de Configuración actualiza su título). */
  onCambioCuenta?: (id: string) => void;
  /** Sin selector de cuenta: se ajusta solo `cuentaInicial` (el efectivo desde Configuración). */
  cuentaFija?: boolean;
  /** Pregunta del saldo en vez de «¿Cuánto tienes ahora en {cuenta}?». */
  pregunta?: string;
  /** Ayuda bajo el saldo en vez de la general (que habla del banco). */
  ayuda?: string;
}

const ESPERA_CALCULO_MS = 350;

/** Cuentas que se cuadran con un ajuste: abiertas y que no son de inversión (esas usan valoraciones). */
export function cuentaAjustable(c: Cuenta | undefined): c is Cuenta {
  return cuentaUsable(c) && c.tipo !== 'inversion';
}

/**
 * Ajuste por saldo real (sección 9: «Ajuste por la diferencia, con nota»): el usuario escribe
 * cuánto tiene AHORA en la cuenta y la base calcula la diferencia con el saldo de la app
 * (`calcular_ajuste`) y crea el ajuste (`crear_ajuste`). La web no resta importes: solo muestra
 * lo que devuelve SQL antes de guardar. Si la diferencia es 0, no hay nada que guardar.
 */
export function AjusteSaldoReal({
  cuentas,
  cuentaInicial,
  onGuardado,
  onCancelar,
  onCambioCuenta,
  cuentaFija = false,
  pregunta,
  ayuda,
}: Props) {
  const t = useT('movimientos');
  const { locale } = useIdioma();
  const nombreCuenta = useNombreCuenta();
  const ajustables = cuentas.filter(cuentaAjustable);
  const [cuentaId, setCuentaId] = useState(
    ajustables.some((c) => c.id === cuentaInicial) ? cuentaInicial : (ajustables[0]?.id ?? ''),
  );
  const [texto, setTexto] = useState('');
  const [tipoSaldo, setTipoSaldo] = useState<TipoSaldoPasivo>('deuda');
  const [nota, setNota] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const [crear, { isLoading }] = useMovimientosCrearAjusteMutation();
  const refSaldo = useRef<HTMLInputElement>(null);
  const idNota = useId();
  // El saldo real recibe el foco al abrir (teclado decimal directamente en el móvil).
  useEffect(() => {
    refSaldo.current?.focus();
  }, []);

  const cuenta = ajustables.find((c) => c.id === cuentaId);
  // En un pasivo (tarjeta, préstamo) se declara un importe SIN signo y si es deuda o saldo a
  // favor (S3-01): el banco enseña la deuda en positivo y la app la guarda en negativo.
  const esPasivo = cuenta?.tipo === 'pasivo';
  const tipoPedido = esPasivo ? tipoSaldo : undefined;
  const leer = esPasivo ? leerImportePasivo : leerSaldoReal;
  const saldo = leer(texto, locale);
  // El cálculo se pide tras una pausa al escribir (no una consulta por tecla).
  const [saldoPedido, setSaldoPedido] = useState<string | null>(null);
  useEffect(() => {
    const id = window.setTimeout(() => setSaldoPedido(saldo), ESPERA_CALCULO_MS);
    return () => window.clearTimeout(id);
  }, [saldo]);

  const calculo = useMovimientosCalcularAjusteQuery(
    tipoPedido === undefined
      ? { cuenta: cuentaId, saldoReal: saldoPedido ?? '' }
      : { cuenta: cuentaId, saldoReal: saldoPedido ?? '', tipoSaldo: tipoPedido },
    { skip: saldoPedido === null || saldoPedido !== saldo || cuentaId === '' },
  );
  // Saldo en Kapital desde el principio, antes de escribir: el mismo cálculo de la base con un
  // saldo real de 0 devuelve `saldo_app` (la web sigue sin restar nada).
  const base = useMovimientosCalcularAjusteQuery({ cuenta: cuentaId, saldoReal: '0' }, { skip: cuentaId === '' });
  // currentData: el resultado de ESTOS argumentos (al cambiar deuda ↔ a favor no se enseña el anterior).
  const resultado = saldo !== null && saldoPedido === saldo ? calculo.currentData : undefined;
  const cuadra = resultado?.diferencia === '0.00';

  /** «debes 52,51 €» / «52,51 € a favor» / «no debes nada» para el valor de un pasivo. */
  const decirPasivo = (valor: string) => {
    const { estado, importe } = estadoPasivo(valor);
    if (estado === 'cero') return t('ajuste.pasivo.cero');
    const euros = formatearEuros(importe, locale);
    return estado === 'debes' ? t('ajuste.pasivo.debes', { importe: euros }) : t('ajuste.pasivo.aFavor', { importe: euros });
  };
  const efecto = (diferencia: string, sentido: string | null | undefined) =>
    formatearEuros(diferencia, locale, { signo: sentido === 'resta' ? 'negativo' : 'siempre' });

  const errorSaldo =
    texto.trim() !== '' && saldo === null
      ? t('ajuste.saldoInvalido')
      : enviado && saldo === null
        ? t('ajuste.saldoObligatorio')
        : undefined;
  const errorNota = enviado && nota.trim() === '' ? t('validacion.notaAjuste') : undefined;

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setEnviado(true);
    setErrorEnvio(null);
    if (saldo === null || nota.trim() === '' || cuenta === undefined || cuadra) return;
    try {
      const datos = { cuenta: cuenta.id, saldoReal: saldo, nota: nota.trim(), concepto: t('ajuste.concepto') };
      const r = await crear(tipoPedido === undefined ? datos : { ...datos, tipoSaldo: tipoPedido }).unwrap();
      if (r.id === null) {
        toast.success(t('ajuste.cuadra'));
      } else if (esPasivo && r.saldo_anterior !== undefined && r.saldo_final !== undefined) {
        // B-03: en un pasivo el mensaje dice qué ha pasado (p. ej. de deuda a saldo a favor) con las
        // cifras que devuelve la base, no «el saldo ya cuadra».
        toast.success(
          t('ajuste.creadoPasivo', {
            cuenta: nombreCuenta(cuenta),
            antes: decirPasivo(r.saldo_anterior),
            despues: decirPasivo(r.saldo_final),
            importe: efecto(r.diferencia, r.sentido),
          }),
        );
      } else {
        toast.success(t('ajuste.creado'));
      }
      onGuardado();
    } catch (err) {
      setErrorEnvio(t(claveErrorAjuste(err)));
    }
  };


  // Bloque con lo que devuelve la base: el saldo en Kapital siempre; el saldo real y la diferencia,
  // al escribir (no se resta aquí).
  const saldoApp = resultado?.saldo_app ?? base.currentData?.saldo_app;
  const filaKapital = (
    <div className="flex items-center justify-between gap-3 px-4 py-3 text-[15px]">
      <dt className="text-apagado">{t('ajuste.saldoKapital')}</dt>
      <dd className="text-right font-medium text-texto tabular-nums" aria-busy={saldoApp === undefined ? true : undefined}>
        {saldoApp === undefined ? '…' : esPasivo ? decirPasivo(saldoApp) : formatearEuros(saldoApp, locale)}
      </dd>
    </div>
  );
  let vistaPrevia;
  if (saldo === null) {
    vistaPrevia = null;
  } else if (resultado === undefined) {
    vistaPrevia = (
      <p className="px-4 py-3.5 text-sm text-apagado" aria-busy="true">
        {calculo.isError ? t(claveErrorAjuste(calculo.error)) : t('ajuste.calculando')}
      </p>
    );
  } else if (cuadra) {
    vistaPrevia = <p className="px-4 py-3.5 text-sm font-medium text-positivo">{t('ajuste.cuadra')}</p>;
  } else if (resultado !== null) {
    const importe = efecto(resultado.diferencia, resultado.sentido);
    const pasaAFavor =
      esPasivo && estadoPasivo(resultado.saldo_app).estado !== 'aFavor' && estadoPasivo(resultado.saldo_real).estado === 'aFavor';
    const valor = (v: string) => (esPasivo ? decirPasivo(v) : formatearEuros(v, locale));
    vistaPrevia = (
      <dl className="flex flex-col divide-y divide-borde">
        <div className="flex items-center justify-between gap-3 px-4 py-3 text-[15px]">
          <dt className="text-apagado">{t('ajuste.saldoReal')}</dt>
          <dd className="text-right font-medium text-texto tabular-nums">{valor(resultado.saldo_real)}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 bg-acento-suave px-4 py-3.5">
          <dt className="font-semibold text-texto">{t('ajuste.seCrearaAjuste')}</dt>
          <dd className="text-lg font-bold text-texto tabular-nums">{importe}</dd>
        </div>
        {pasaAFavor && <p className="px-4 py-2.5 text-xs font-medium text-aviso">{t('ajuste.pasivo.avisoAFavor')}</p>}
      </dl>
    );
  }

  return (
    <form onSubmit={(e) => void enviar(e)} noValidate className="flex min-h-full flex-1 flex-col gap-5 sm:gap-4">
      {esPasivo && (
        <SegmentedControl<TipoSaldoPasivo>
          etiqueta={t('ajuste.tipoSaldo')}
          opciones={[
            { valor: 'deuda', etiqueta: t('ajuste.tipoSaldo.deuda') },
            { valor: 'a_favor', etiqueta: t('ajuste.tipoSaldo.aFavor') },
          ]}
          valor={tipoSaldo}
          onChange={(v) => {
            setTipoSaldo(v);
            setErrorEnvio(null);
          }}
          anchoCompleto
        />
      )}

      <MoneyInput
        label={
          esPasivo
            ? t(tipoSaldo === 'deuda' ? 'ajuste.preguntaDeuda' : 'ajuste.preguntaAFavor', { cuenta: nombreCuenta(cuenta) })
            : (pregunta ?? t('ajuste.pregunta', { cuenta: cuenta ? nombreCuenta(cuenta) : '' }))
        }
        grande={{}}
        ayuda={ayuda ?? t('form.avisoAjuste')}
        value={texto}
        onChange={(v) => {
          setTexto(v);
          setErrorEnvio(null);
        }}
        normalizar={leer}
        error={errorSaldo}
        placeholder={importeParaEditar('0.00', locale)}
        ref={refSaldo}
        className="[&>p]:text-sm"
      />

      <TarjetaFilas className={cx(cuentaFija && 'hidden')}>
        <SelectFila
          icono={Landmark}
          etiqueta={t('form.cuentaAjuste')}
          adorno={<LogoCuenta cuenta={cuenta} />}
          value={cuentaId}
          onChange={(e) => {
            setCuentaId(e.target.value);
            setTipoSaldo('deuda');
            setErrorEnvio(null);
            onCambioCuenta?.(e.target.value);
          }}
        >
          {ajustables.map((c) => (
            <option key={c.id} value={c.id}>
              {nombreCuenta(c)}
            </option>
          ))}
        </SelectFila>
      </TarjetaFilas>

      <TarjetaFilas className="overflow-hidden">
        <div>
          <dl>{filaKapital}</dl>
          <div aria-live="polite" className={cx(vistaPrevia !== null && 'border-t border-borde')}>
            {vistaPrevia}
          </div>
        </div>
      </TarjetaFilas>

      <TarjetaFilas>
        <FilaFormulario icono={StickyNote} etiqueta={t('form.notaAjuste')} htmlFor={idNota} error={errorNota} idError={`${idNota}-error`}>
          <textarea
            id={idNota}
            rows={1}
            maxLength={NOTAS_MAXIMO}
            value={nota}
            placeholder={t('form.notaAjustePlaceholder')}
            aria-invalid={errorNota ? true : undefined}
            aria-describedby={errorNota ? `${idNota}-error` : undefined}
            onChange={(e) => {
              setNota(e.target.value);
              // Una línea que crece al escribir.
              e.currentTarget.style.height = 'auto';
              e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
            }}
            className="block w-full resize-none overflow-hidden bg-transparent py-4 text-base sm:py-3 text-texto placeholder:text-tenue focus:outline-none sm:text-[15px]"
          />
        </FilaFormulario>
      </TarjetaFilas>

      {errorEnvio !== null && (
        <p role="alert" className="rounded-xl bg-negativo-suave px-3 py-2.5 text-sm font-medium text-negativo">
          {errorEnvio}
        </p>
      )}

      <PieFormulario
        cancelar={t('form.cancelar')}
        guardar={t('form.guardar')}
        cargando={isLoading}
        deshabilitado={cuadra}
        onCancelar={onCancelar}
      />
    </form>
  );
}

interface PropsPie {
  cancelar: string;
  guardar: string;
  cargando: boolean;
  deshabilitado?: boolean;
  onCancelar: () => void;
}

/**
 * Botones del formulario, siempre a la vista abajo (también dentro de una ventana: el fondo y el
 * margen los ajustan `--pie-fondo` y `--pie-margen`). Guardar ocupa el ancho; Cancelar solo en
 * ordenador (en móvil está la flecha de volver de la cabecera).
 */
export function PieFormulario({ cancelar, guardar, cargando, deshabilitado = false, onCancelar }: PropsPie) {
  return (
    <div data-pie-formulario="" className="sticky bottom-0 z-10 mt-auto flex gap-2 border-t border-borde [margin-inline:calc(var(--pie-margen,1rem)*-1)] [background-color:var(--pie-fondo,var(--color-fondo))] [padding-inline:var(--pie-margen,1rem)] pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] lg:rounded-b-2xl lg:pb-3">
      <Button variante="secundario" tamano="lg" onClick={onCancelar} className="max-lg:hidden">
        {cancelar}
      </Button>
      <Button type="submit" tamano="lg" cargando={cargando} disabled={deshabilitado} className="flex-1">
        {guardar}
      </Button>
    </div>
  );
}
