import { useState } from 'react';
import toast from 'react-hot-toast';
import { ChevronRight, Plus } from 'lucide-react';
import type { Cuenta } from '@/shared/api/catalogos';
import { useIdioma, useT } from '@/shared/i18n';
import { MAX_BANCOS } from '@/shared/lib/bancos';
import { aCentimos, desdeCentimos, formatearEuros } from '@/shared/lib/dinero';
import { formatearFecha } from '@/shared/lib/fechas';
import { Badge, BankLogo, Button, Card, Sheet } from '@/shared/ui';
import { useConfigReabrirBancoMutation } from '../api/configuracionApi';
import { claveError } from '../api/errores';
import { AlertaError } from './AlertaError';
import { gruposCerrados } from './anadirBanco';
import { ElegirCerrada } from './ElegirCerrada';
import { CLASE_BOTON, CLASE_BOTONES, CLASE_TIRADOR } from './hoja';
import { SheetAjuste } from './SheetAjuste';
import { SheetAnadirBanco } from './SheetAnadirBanco';
import { SheetBanco } from './SheetBanco';

interface Props {
  cuentas: readonly Cuenta[];
  /**
   * Subpágina del móvil: la cabecera ya dice «Mis bancos» y lleva el botón «Añadir»
   * (`BotonAnadirBanco`), así que aquí no se repiten. El alta la controla la página.
   */
  subpagina?: { anadiendo: boolean; onAnadiendo: (abierto: boolean) => void };
}

/** Bancos abiertos (cuentan para el máximo de 5). */
export const bancosAbiertos = (cuentas: readonly Cuenta[]) =>
  cuentas.filter((c) => c.tipo === 'banco' && c.fecha_cierre === null);

const ID_LIMITE = 'config-bancos-limite';

/** «Añadir» banco: desactivado en el límite, con la explicación enlazada. */
export function BotonAnadirBanco({ enLimite, onClick }: { enLimite: boolean; onClick: () => void }) {
  const t = useT('configuracion');
  return (
    <Button
      tamano="sm"
      icono={<Plus aria-hidden="true" className="size-4" />}
      onClick={onClick}
      disabled={enLimite}
      aria-describedby={enLimite ? ID_LIMITE : undefined}
      className="min-h-11"
    >
      {t('bancos.anadir')}
    </Button>
  );
}

/** Suma de los saldos de hoy en céntimos enteros (sin float); null si ninguno tiene valor. */
export function totalBancos(cuentas: readonly Pick<Cuenta, 'valor'>[]): string | null {
  const valores = cuentas.map((c) => c.valor).filter((v): v is string => v !== null);
  if (valores.length === 0) return null;
  return desdeCentimos(valores.reduce((s, v) => s + aCentimos(v), 0n));
}

/**
 * «Mis bancos»: total y contador de abiertos (máx. 5), filas que abren el detalle (ajustar,
 * principal, cerrar) y, debajo, los cerrados con «Reabrir» (pide confirmación).
 */
export function SeccionBancos({ cuentas, subpagina }: Props) {
  const t = useT('configuracion');
  const { locale } = useIdioma();
  const [anadiendoPropio, setAnadiendoPropio] = useState(false);
  const anadiendo = subpagina?.anadiendo ?? anadiendoPropio;
  const setAnadiendo = subpagina?.onAnadiendo ?? setAnadiendoPropio;
  const [gestionando, setGestionando] = useState<string | null>(null);
  const [ajustando, setAjustando] = useState<string | null>(null);
  /** Cuentas cerradas del banco que se va a reabrir y la elegida (la más reciente, por defecto). */
  const [grupoReabrir, setGrupoReabrir] = useState<Cuenta[] | null>(null);
  const [reabrirId, setReabrirId] = useState<string | null>(null);
  const aReabrir = grupoReabrir?.find((c) => c.id === reabrirId) ?? grupoReabrir?.[0] ?? null;
  const setAReabrir = (grupo: Cuenta[] | null) => {
    setGrupoReabrir(grupo);
    setReabrirId(grupo?.[0]?.id ?? null);
  };
  const [errorReabrir, setErrorReabrir] = useState<string | null>(null);
  const [reabrir, estadoReabrir] = useConfigReabrirBancoMutation();

  const abiertos = bancosAbiertos(cuentas);
  // Una fila por banco; sus cuentas cerradas se eligen al reabrir.
  const cerrados = gruposCerrados(cuentas);
  const enLimite = abiertos.length >= MAX_BANCOS;
  const seleccionado = abiertos.find((c) => c.id === gestionando) ?? null;
  const aAjustar = abiertos.find((c) => c.id === ajustando) ?? null;
  const total = totalBancos(abiertos);
  const fechaCorta = (f: string) => formatearFecha(f, locale, 'corta');

  const confirmarReabrir = async (c: Cuenta) => {
    setErrorReabrir(null);
    try {
      await reabrir(c.id).unwrap();
      toast.success(t('bancos.reabiertoHecho', { nombre: c.nombre }));
      setAReabrir(null);
    } catch (e) {
      setErrorReabrir(t(claveError(e, { '23514': 'bancos.reabrirLimite', '23505': 'bancos.reabrirDuplicado' })));
    }
  };

  return (
    <section aria-labelledby="config-bancos" className="flex flex-col gap-3">
      {subpagina === undefined ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="config-bancos" className="text-base font-semibold text-texto">
            {t('bancos.titulo')}
          </h2>
          <BotonAnadirBanco enLimite={enLimite} onClick={() => setAnadiendo(true)} />
        </div>
      ) : (
        <h2 id="config-bancos" className="sr-only">
          {t('bancos.titulo')}
        </h2>
      )}

      <Card className="flex flex-col gap-1">
        <span className="text-sm text-apagado">{t('bancos.total')}</span>
        <span className="text-3xl font-bold text-texto tabular-nums">
          {total === null ? t('bancos.sinValor') : formatearEuros(total, locale)}
        </span>
        <span className="text-sm text-apagado">{t('bancos.contador', { n: abiertos.length, max: MAX_BANCOS })}</span>
        {enLimite && (
          <p id={ID_LIMITE} className="mt-1 text-sm text-aviso">
            {t('bancos.limite', { max: MAX_BANCOS })}
          </p>
        )}
      </Card>

      {abiertos.length === 0 ? (
        <p className="text-sm text-apagado">{t('bancos.vacio')}</p>
      ) : (
        <ul className="divide-y divide-borde overflow-hidden rounded-2xl border border-borde bg-superficie">
          {abiertos.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => setGestionando(c.id)}
                aria-label={t('bancos.gestionar', { nombre: c.nombre })}
                className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-superficie-2"
              >
                <BankLogo entidad={c.entidad} nombre={c.nombre} color={c.color} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex flex-wrap items-center gap-2 font-semibold text-texto">
                    <span className="truncate">{c.nombre}</span>
                    {c.es_principal && <Badge tono="acento">{t('bancos.principal')}</Badge>}
                  </span>
                  <span className="text-sm text-apagado">{t('bancos.desde', { fecha: fechaCorta(c.fecha_inicial) })}</span>
                </span>
                <span className="font-semibold text-texto tabular-nums">
                  {c.valor === null ? t('bancos.sinValor') : formatearEuros(c.valor, locale)}
                </span>
                <ChevronRight aria-hidden="true" className="size-5 text-apagado" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {cerrados.length > 0 && (
        <section aria-labelledby="config-bancos-cerrados" className="flex flex-col gap-2">
          <h3 id="config-bancos-cerrados" className="px-1 text-sm text-apagado">
            {t('bancos.cerradosTitulo')}
          </h3>
          <ul className="divide-y divide-borde overflow-hidden rounded-2xl border border-borde bg-superficie">
            {cerrados.map((grupo) => {
              const c = grupo[0] as Cuenta;
              return (
              <li key={c.id} className="flex min-h-16 items-center gap-3 px-4 py-3">
                <BankLogo entidad={c.entidad} nombre={c.nombre} color={c.color} className="opacity-70" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-texto">{c.nombre}</span>
                  <span className="text-sm text-apagado">
                    {grupo.length > 1
                      ? t('bancos.cerradasN', { n: grupo.length })
                      : t('bancos.periodo', {
                          inicio: fechaCorta(c.fecha_inicial),
                          cierre: fechaCorta(c.fecha_cierre ?? c.fecha_inicial),
                        })}
                  </span>
                </span>
                <Button
                  variante="fantasma"
                  tamano="sm"
                  className="min-h-11 font-semibold text-acento!"
                  disabled={enLimite}
                  aria-describedby={enLimite ? ID_LIMITE : undefined}
                  aria-label={t('bancos.reabrirNombre', { nombre: c.nombre })}
                  onClick={() => {
                    setErrorReabrir(null);
                    setAReabrir(grupo);
                  }}
                >
                  {t('bancos.reabrir')}
                </Button>
              </li>
              );
            })}
          </ul>
        </section>
      )}

      {anadiendo && <SheetAnadirBanco cuentas={cuentas} onCerrar={() => setAnadiendo(false)} />}
      {aAjustar !== null && <SheetAjuste cuenta={aAjustar} cuentas={cuentas} onCerrar={() => setAjustando(null)} />}
      {seleccionado !== null && (
        <SheetBanco
          cuenta={seleccionado}
          abiertos={abiertos.length}
          cuentas={cuentas}
          onAjustar={() => {
            setGestionando(null);
            setAjustando(seleccionado.id);
          }}
          onCerrar={() => setGestionando(null)}
        />
      )}
      {aReabrir !== null && (
        <Sheet
          abierto
          onCerrar={() => setAReabrir(null)}
          titulo={t('bancos.reabrirTitulo', { nombre: aReabrir.nombre })}
          className={CLASE_TIRADOR}
          pie={
            <div className={CLASE_BOTONES}>
              <Button variante="secundario" className={CLASE_BOTON} onClick={() => setAReabrir(null)}>
                {t('accion.cancelar')}
              </Button>
              <Button
                className={CLASE_BOTON}
                cargando={estadoReabrir.isLoading}
                onClick={() => void confirmarReabrir(aReabrir)}
              >
                {t('bancos.reabrirSi')}
              </Button>
            </div>
          }
        >
          <div className="flex flex-col gap-3">
            <p className="text-sm text-texto">{t('bancos.reabrirTexto')}</p>
            {grupoReabrir !== null && grupoReabrir.length > 1 && (
              <ElegirCerrada cuentas={grupoReabrir} valor={aReabrir.id} onElegir={setReabrirId} />
            )}
            <AlertaError mensaje={errorReabrir} />
          </div>
        </Sheet>
      )}
    </section>
  );
}
