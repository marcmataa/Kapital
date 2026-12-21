import { useState } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import { useListarCategoriasQuery, useListarObjetivosQuery } from '@/shared/api/catalogos';
import { useNombreCategoriaCatalogo } from '@/shared/hooks/useNombreCategoria';
import { useT } from '@/shared/i18n';
import { aCentimos, compararImportes, formatearEuros } from '@/shared/lib/dinero';
import { cx } from '@/shared/lib/cx';
import { sumarMeses } from '@/shared/lib/fechas';
import { Badge, Button, Card } from '@/shared/ui';
import { useAnalisisAceptarObjetivoMutation } from '../api/analisisApi';
import { useLocale } from '../hooks/useLocale';
import { ajustarImporte, itemsPlan, type ItemPlan } from '../lib/analisisMes';
import { mesEnFrase } from '../lib/formato';
import type { DatosAnalisis, PropuestaPlan } from '../schemas/esquemas';

interface Props {
  datos: DatosAnalisis;
  propuestas: PropuestaPlan[];
  /** Solo el análisis del último mes cerrado propone objetivos para el mes en curso; los demás, solo lectura. */
  editable: boolean;
  className?: string;
}

/**
 * Plan del mes siguiente: 2 o 3 objetivos propuestos por la IA (validados en la Edge Function), con
 * − / + y «Aceptar objetivo». Aceptar crea o actualiza el límite o el ahorro activo sin duplicarlo.
 */
export function TarjetaPlan({ datos, propuestas, editable, className }: Props) {
  const t = useT('analisis');
  const locale = useLocale();
  const objetivos = useListarObjetivosQuery();
  const categorias = useListarCategoriasQuery();
  const mesPlan = sumarMeses(datos.mes, 1);

  const deGasto = (categorias.data ?? []).filter((c) => c.tipo === 'gasto' && !c.archivada);
  const items = itemsPlan(
    propuestas,
    objetivos.data ?? [],
    mesPlan,
    (nombre) => deGasto.find((c) => c.nombre === nombre)?.id ?? null,
    (id) => (categorias.data ?? []).find((c) => c.id === id)?.nombre ?? null,
  );
  if (items.length === 0) return null;

  return (
    <Card
      data-testid="plan-mes"
      className={cx('flex flex-col border-acento-borde bg-gradient-to-b from-acento-suave/40 to-superficie', className)}
      titulo={t(editable ? 'plan.titulo' : 'plan.tituloLectura', { mes: mesEnFrase(mesPlan, locale) })}
      accion={<Badge tono="positivo">{t('plan.conIa')}</Badge>}
    >
      {editable && <p className="-mt-1 mb-4 text-sm text-apagado">{t('plan.descripcion')}</p>}
      <ul className="flex flex-col gap-3">
        {items.map((item) => (
          <ObjetivoPlan
            key={`${item.tipo}-${item.categoria ?? ''}`}
            item={item}
            datos={datos}
            mesPlan={mesPlan}
            editable={editable && !objetivos.isLoading && !categorias.isLoading}
          />
        ))}
      </ul>
    </Card>
  );
}

function ObjetivoPlan({ item, datos, mesPlan, editable }: { item: ItemPlan; datos: DatosAnalisis; mesPlan: string; editable: boolean }) {
  const t = useT('analisis');
  const locale = useLocale();
  const nombreCategoria = useNombreCategoriaCatalogo();
  const [importe, setImporte] = useState(item.propuesto);
  const [aceptar, { isLoading, isError }] = useAnalisisAceptarObjetivoMutation();
  const mes = mesEnFrase(datos.mes, locale);
  const euros = (v: string) => formatearEuros(v, locale);

  const limite = item.tipo === 'limite_categoria';
  const nombre = item.categoria === null ? '' : nombreCategoria({ nombre: item.categoria });
  const titulo = limite ? t('plan.limite', { categoria: nombre }) : t('plan.ahorro');
  const gastado = limite ? (datos.categorias.find((c) => c.nombre === item.categoria)?.gasto ?? null) : null;
  const balance = datos.resumen.balance;
  const contexto = limite
    ? gastado !== null && t('plan.gastaste', { mes, importe: euros(gastado) })
    : t(aCentimos(balance) < 0n ? 'plan.balanceNegativo' : 'plan.ahorraste', { mes, importe: euros(balance) });
  const sinCategoria = limite && item.categoriaId === null;
  // «Aceptado» mientras el importe sea el aceptado; si se cambia, se puede actualizar.
  const aceptadoIgual = item.aceptado && item.existente !== null && compararImportes(item.existente.importe, importe) === 0;

  const guardar = () => {
    if (sinCategoria) return;
    void aceptar({
      existenteId: item.existente?.id ?? null,
      tipo: item.tipo,
      categoria_id: limite ? item.categoriaId : null,
      importe,
      mes_plan: mesPlan,
    });
  };

  return (
    <li
      data-testid="objetivo-plan"
      className={cx(
        'flex flex-col gap-3 rounded-2xl border bg-superficie p-4 md:flex-row md:items-center lg:flex-col lg:items-stretch',
        item.aceptado ? 'border-acento' : 'border-borde',
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-texto">{titulo}</p>
          {contexto && <p className="text-sm text-apagado">{contexto}</p>}
          {sinCategoria && <p className="text-sm text-negativo">{t('plan.sinCategoria')}</p>}
        </div>
        {editable && !sinCategoria ? (
          <div className="flex shrink-0 items-center rounded-xl border border-borde" role="group" aria-label={titulo}>
            <Button
              variante="fantasma"
              aria-label={t('plan.bajar', { objetivo: titulo })}
              icono={<Minus aria-hidden="true" className="size-4" />}
              onClick={() => setImporte((v) => ajustarImporte(v, -1))}
              className="w-11 px-0"
            />
            <span className="cifras min-w-16 text-center font-semibold text-texto" aria-live="polite">
              {formatearEuros(importe, locale, { sinCentimosSiRedondo: true })}
            </span>
            <Button
              variante="fantasma"
              aria-label={t('plan.subir', { objetivo: titulo })}
              icono={<Plus aria-hidden="true" className="size-4" />}
              onClick={() => setImporte((v) => ajustarImporte(v, 1))}
              className="w-11 px-0"
            />
          </div>
        ) : (
          <span className="cifras shrink-0 font-semibold text-texto">{formatearEuros(importe, locale, { sinCentimosSiRedondo: true })}</span>
        )}
      </div>
      {editable && !sinCategoria && (
        <div className="flex flex-col gap-1 md:w-52 lg:w-auto">
          <Button
            variante={aceptadoIgual ? 'secundario' : 'primario'}
            cargando={isLoading}
            disabled={aceptadoIgual}
            icono={aceptadoIgual ? <Check aria-hidden="true" className="size-4" /> : undefined}
            onClick={guardar}
            className="w-full"
          >
            {aceptadoIgual ? t('plan.aceptado') : item.aceptado ? t('plan.actualizar') : t('plan.aceptar')}
          </Button>
          {isError && (
            <p role="alert" className="text-sm text-negativo">
              {t('plan.error')}
            </p>
          )}
        </div>
      )}
      {!editable && item.aceptado && (
        <Badge tono="positivo" icono={<Check aria-hidden="true" className="size-3.5" />}>
          {t('plan.aceptado')}
        </Badge>
      )}
    </li>
  );
}
