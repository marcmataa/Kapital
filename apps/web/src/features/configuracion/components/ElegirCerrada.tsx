import { useId } from 'react';
import type { Cuenta } from '@/shared/api/catalogos';
import { useIdioma, useT } from '@/shared/i18n';
import { formatearFecha } from '@/shared/lib/fechas';

interface Props {
  cuentas: readonly Cuenta[];
  valor: string | null;
  onElegir: (id: string) => void;
}

/** «¿Cuál quieres reabrir?»: las cuentas cerradas de un mismo banco, cada una con sus fechas. */
export function ElegirCerrada({ cuentas, valor, onElegir }: Props) {
  const t = useT('configuracion');
  const { locale } = useIdioma();
  const nombre = useId();
  const corta = (f: string) => formatearFecha(f, locale, 'corta');
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium text-apagado">{t('yaTuviste.cual')}</legend>
      {cuentas.map((c) => (
        <label
          key={c.id}
          className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-borde px-3 py-2 text-sm text-texto has-checked:border-acento has-checked:bg-acento-suave"
        >
          <input
            type="radio"
            name={nombre}
            value={c.id}
            checked={valor === c.id}
            onChange={() => onElegir(c.id)}
            className="size-4 accent-(--color-acento)"
          />
          {t('bancos.periodo', { inicio: corta(c.fecha_inicial), cierre: corta(c.fecha_cierre ?? c.fecha_inicial) })}
        </label>
      ))}
    </fieldset>
  );
}
