import { useId, useState } from 'react';
import { Link } from 'react-router';
import { ChevronRight, CreditCard, HandCoins, TrendingUp, Wallet } from 'lucide-react';
import { useNombreCuenta } from '@/shared/hooks/useNombreCuenta';
import { useIdioma, useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { aCentimos, formatearEuros } from '@/shared/lib/dinero';
import { enlaceMovimientos } from '@/shared/lib/enlaces';
import { BankLogo, Card } from '@/shared/ui';
import { cuentasDeInicio, cuentasDelDesglose, type CuentaDesglose } from '../lib/desglose';
import { ErrorCarga, Esqueleto } from './Estados';

interface Props {
  /** Cuentas con su valor (SQL, texto) al cierre de `fecha`; undefined mientras cargan. */
  cuentas: readonly CuentaDesglose[] | undefined;
  /** Fecha de referencia del patrimonio ('YYYY-MM-DD'). */
  fecha: string;
  /** Falló la carga de los valores: error con «Reintentar». */
  error?: boolean;
  onReintentar?: () => void;
}

const ICONO_TIPO = {
  efectivo: Wallet,
  inversion: TrendingUp,
  pasivo: CreditCard,
  por_cobrar: HandCoins,
} as const;

/** Logo del banco; para el resto, su emoji o un icono por tipo (decorativo: el nombre va al lado). */
function IconoCuenta({ cuenta }: { cuenta: CuentaDesglose }) {
  if (cuenta.tipo === 'banco') {
    return <BankLogo entidad={cuenta.entidad} nombre={cuenta.nombre} color={cuenta.color} tamano="sm" className="size-6! rounded-full!" />;
  }
  const clases = 'inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-superficie-2';
  if (cuenta.emoji) {
    return (
      <span aria-hidden="true" className={cx(clases, 'text-sm leading-none')}>
        {cuenta.emoji}
      </span>
    );
  }
  const Icono = ICONO_TIPO[cuenta.tipo];
  return (
    <span aria-hidden="true" className={cx(clases, 'text-apagado')}>
      <Icono className="size-3.5" />
    </span>
  );
}

/**
 * «Cuentas y efectivo»: cuánto hay en cada cuenta a la fecha del patrimonio (la galería
 * «Patrimonio total» de Notion). Hasta 6 posiciones (una reservada al Efectivo si existe,
 * `cuentasDeInicio`); si hay más, «Ver todas las cuentas» despliega el resto en la misma tarjeta,
 * con los mismos saldos del periodo y el mismo acceso a los movimientos de cada cuenta.
 * Filas compactas con separadores finos: logo pequeño, nombre, saldo en negrita a la derecha y
 * chevron; los negativos (pasivos), con su signo y en rojo. El pie («Ver todas las cuentas»), centrado.
 */
export function TarjetaCuentas({ cuentas, fecha, error = false, onReintentar }: Props) {
  const t = useT('inicio');
  const nombreCuenta = useNombreCuenta();
  const { locale } = useIdioma();
  const idLista = useId();
  const [todas, setTodas] = useState(false);

  let contenido;
  if (error) {
    contenido = <ErrorCarga onReintentar={() => onReintentar?.()} />;
  } else if (cuentas === undefined) {
    contenido = <Esqueleto className="h-44" />;
  } else {
    const filas = cuentasDelDesglose(cuentas, fecha);
    const { visibles, ocultas } = cuentasDeInicio(filas);
    const mostradas = todas ? filas : visibles;
    contenido =
      filas.length === 0 ? (
        <p className="text-sm text-apagado">{t('cuentas.vacio')}</p>
      ) : (
        <>
          <ul id={idLista} aria-label={t('kpi.cuentas')} className="flex flex-col">
            {mostradas.map((c) => (
              // También la primera lleva la línea de arriba, como en Objetivos.
              <li key={c.id} className="border-t border-borde">
                {/* Cada cuenta abre sus movimientos (auditoría F08). */}
                <Link
                  to={enlaceMovimientos({ cuenta: c.id })}
                  title={t('kpi.verMovimientosCuenta', { cuenta: nombreCuenta(c) })}
                  className="-mx-1.5 flex min-h-10 items-center gap-3 rounded-lg px-1.5 py-1.5 hover:bg-superficie-2 focus-visible:outline-2 focus-visible:outline-acento"
                >
                  <IconoCuenta cuenta={c} />
                  <div className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate text-sm text-texto">{nombreCuenta(c)}</span>
                    <span
                      className={cx(
                        'cifras shrink-0 text-sm font-semibold',
                        aCentimos(c.valor) < 0n ? 'text-negativo' : 'text-texto',
                      )}
                    >
                      {formatearEuros(c.valor, locale)}
                    </span>
                  </div>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-tenue" />
                </Link>
              </li>
            ))}
          </ul>
          {ocultas > 0 && (
            <div className="border-t border-borde pt-1">
              <button
                type="button"
                aria-expanded={todas}
                aria-controls={idLista}
                onClick={() => setTodas((v) => !v)}
                className="flex min-h-10 w-full items-center justify-center rounded-lg text-sm font-medium text-enlace hover:underline focus-visible:outline-2 focus-visible:outline-acento"
              >
                {todas ? t('cuentas.verMenos') : t('cuentas.verTodas')}
              </button>
            </div>
          )}
        </>
      );
  }

  return (
    <Card titulo={t('cuentas.titulo')} className="flex min-w-0 flex-col">
      {contenido}
    </Card>
  );
}
