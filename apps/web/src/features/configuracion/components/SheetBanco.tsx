import { useState, type ReactNode } from 'react';
import toast from 'react-hot-toast';
import { ChevronRight, Lock, Pencil, Star } from 'lucide-react';
import type { Cuenta } from '@/shared/api/catalogos';
import { useNombreCuenta } from '@/shared/hooks/useNombreCuenta';
import { useIdioma, useT } from '@/shared/i18n';
import { compararImportes, formatearEuros } from '@/shared/lib/dinero';
import { cx } from '@/shared/lib/cx';
import { formatearFecha } from '@/shared/lib/fechas';
import { BankLogo, Button, Select, Sheet } from '@/shared/ui';
import {
  useConfigCerrarBancoConTraspasoMutation,
  useConfigCerrarBancoMutation,
  useConfigHacerPrincipalMutation,
} from '../api/configuracionApi';
import { claveError } from '../api/errores';
import { useHoyUsuario } from '@/shared/hooks/useHoyUsuario';
import { AlertaError } from './AlertaError';
import { CLASE_TIRADOR } from './hoja';

interface Props {
  cuenta: Cuenta;
  /** Número de bancos abiertos (incluido este). */
  abiertos: number;
  /** Todas las cuentas: las abiertas (salvo esta) pueden recibir el saldo al cerrar. */
  cuentas: readonly Cuenta[];
  /** Abre el ajuste por saldo real de esta cuenta. */
  onAjustar: () => void;
  onCerrar: () => void;
}

/** true solo si el valor de hoy es exactamente 0 (comparando strings, sin float). */
export function valeCero(valor: string | null): boolean {
  return valor !== null && compararImportes(valor, '0') === 0;
}

/** Valor absoluto de un importe en texto ('-20.00' → '20.00'), sin pasar por float. */
const sinSigno = (importe: string) => importe.replace(/^-/, '');

function Accion({
  icono,
  titulo,
  texto,
  peligro = false,
  deshabilitada = false,
  describedBy,
  onClick,
}: {
  icono: ReactNode;
  titulo: string;
  texto: string;
  peligro?: boolean;
  deshabilitada?: boolean;
  describedBy?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={deshabilitada}
      aria-describedby={describedBy}
      className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-superficie-2 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent"
    >
      <span aria-hidden="true" className={cx('size-5 shrink-0', peligro ? 'text-negativo' : 'text-texto')}>
        {icono}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cx('font-semibold', peligro ? 'text-negativo' : 'text-texto')}>{titulo}</span>
        <span id={describedBy} className="text-sm text-apagado">
          {texto}
        </span>
      </span>
      {!deshabilitada && <ChevronRight aria-hidden="true" className="size-4 text-apagado" />}
    </button>
  );
}

/**
 * Detalle de un banco abierto: ajustar saldo, hacerlo principal y cerrarlo. Con saldo, el cierre
 * traspasa lo que queda a otra cuenta y cierra en una sola operación (`cerrar_banco`).
 */
export function SheetBanco({ cuenta, abiertos, cuentas, onAjustar, onCerrar }: Props) {
  const t = useT('configuracion');
  const { locale } = useIdioma();
  const nombreDe = useNombreCuenta();
  const { hoy } = useHoyUsuario();
  const [cerrando, setCerrando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hacerPrincipal, estadoPrincipal] = useConfigHacerPrincipalMutation();
  const [cerrar, estadoCierre] = useConfigCerrarBancoMutation();
  const [cerrarConTraspaso, estadoTraspaso] = useConfigCerrarBancoConTraspasoMutation();

  const destinos = cuentas.filter((c) => c.fecha_cierre === null && c.id !== cuenta.id && c.tipo !== 'pasivo');
  const [destino, setDestino] = useState(destinos[0]?.id ?? '');

  const esPrincipal = cuenta.es_principal;
  const cero = valeCero(cuenta.valor);
  // El principal solo se cierra si es el único banco abierto (si no, el atajo se queda sin principal).
  const bloqueadoPorPrincipal = esPrincipal && abiertos > 1;
  const sinDestino = !cero && destinos.length === 0;
  const importe = cuenta.valor === null ? '' : formatearEuros(sinSigno(cuenta.valor), locale);
  const idCierre = `cierre-${cuenta.id}`;

  const marcarPrincipal = async () => {
    setError(null);
    try {
      await hacerPrincipal(cuenta.id).unwrap();
      toast.success(t('bancos.principalHecho', { nombre: cuenta.nombre }));
      onCerrar();
    } catch (e) {
      setError(t(claveError(e, {}) === 'error.red' ? 'error.red' : 'bancos.principalError'));
    }
  };

  const confirmarCierre = async () => {
    setError(null);
    try {
      if (cero) {
        await cerrar({ id: cuenta.id, fecha: hoy }).unwrap();
      } else {
        await cerrarConTraspaso({
          id: cuenta.id,
          destino,
          concepto: t('bancos.conceptoCierre', { nombre: cuenta.nombre }),
        }).unwrap();
      }
      toast.success(t('bancos.cerradoHecho', { nombre: cuenta.nombre }));
      onCerrar();
    } catch (e) {
      setError(t(claveError(e, { '23514': 'bancos.cerrarError', '22023': 'bancos.cerrarError' })));
    }
  };

  const textoCierre = bloqueadoPorPrincipal
    ? t('bancos.cerrarPrincipal')
    : cero
      ? t('bancos.cerrarAyuda')
      : sinDestino
        ? t('bancos.cerrarSinDestino')
        : t('bancos.cerrarQuedan', { importe });

  return (
    <Sheet abierto onCerrar={onCerrar} titulo={cuenta.nombre} className={CLASE_TIRADOR}>
      <div className="flex flex-col gap-5">
        <div className="flex flex-col items-center gap-1 text-center">
          <BankLogo entidad={cuenta.entidad} nombre={cuenta.nombre} color={cuenta.color} tamano="lg" />
          <p className="sr-only">{t('bancos.valorHoy')}</p>
          <p className="mt-2 text-3xl font-bold text-texto tabular-nums">
            {cuenta.valor === null ? t('bancos.sinValor') : formatearEuros(cuenta.valor, locale)}
          </p>
          <p className="text-sm text-apagado">
            {t('bancos.desdeEl', { fecha: formatearFecha(cuenta.fecha_inicial, locale, 'corta') })}
          </p>
        </div>

        {cerrando ? (
          <section aria-label={t('bancos.cerrar')} className="flex flex-col gap-3">
            {cero ? (
              <p className="text-sm text-texto">{t('bancos.cerrarConfirmar', { nombre: cuenta.nombre })}</p>
            ) : (
              <>
                <Select label={t('bancos.cerrarDestino')} value={destino} onChange={(e) => setDestino(e.target.value)}>
                  {destinos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {nombreDe(c)}
                    </option>
                  ))}
                </Select>
                <p className="text-sm text-texto">
                  {t('bancos.cerrarTraspasoConfirmar', {
                    importe,
                    destino: nombreDe(destinos.find((c) => c.id === destino) ?? { nombre: '' }),
                    nombre: cuenta.nombre,
                  })}
                </p>
              </>
            )}
            <div className="flex flex-col gap-2">
              <Button
                variante="peligro"
                className="w-full"
                onClick={() => void confirmarCierre()}
                cargando={estadoCierre.isLoading || estadoTraspaso.isLoading}
                disabled={!cero && destino === ''}
              >
                {cero ? t('bancos.cerrarSi') : t('bancos.cerrarTraspasoSi')}
              </Button>
              <Button variante="secundario" className="w-full" onClick={() => setCerrando(false)}>
                {t('accion.cancelar')}
              </Button>
            </div>
          </section>
        ) : (
          <>
            <div className="divide-y divide-borde overflow-hidden rounded-2xl border border-borde">
              <Accion
                icono={<Pencil className="size-5" />}
                titulo={t('bancos.ajustarSaldo')}
                texto={t('bancos.ajustarSaldoAyuda')}
                onClick={onAjustar}
              />
              {esPrincipal ? (
                <div className="flex min-h-14 items-center gap-3 px-4 py-3">
                  <Star aria-hidden="true" className="size-5 shrink-0 text-acento" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold text-texto">{t('bancos.principal')}</span>
                    <span className="text-sm text-apagado">{t('bancos.esPrincipal')}</span>
                  </span>
                </div>
              ) : (
                <Accion
                  icono={<Star className="size-5" />}
                  titulo={t('bancos.hacerPrincipal')}
                  texto={t('bancos.hacerPrincipalAyuda')}
                  deshabilitada={estadoPrincipal.isLoading}
                  onClick={() => void marcarPrincipal()}
                />
              )}
            </div>
            <div className="overflow-hidden rounded-2xl border border-borde">
              <Accion
                icono={<Lock className="size-5" />}
                titulo={t('bancos.cerrar')}
                texto={textoCierre}
                peligro
                deshabilitada={bloqueadoPorPrincipal || sinDestino}
                describedBy={idCierre}
                onClick={() => {
                  setError(null);
                  setCerrando(true);
                }}
              />
            </div>
          </>
        )}

        <AlertaError mensaje={error} />
      </div>
    </Sheet>
  );
}
