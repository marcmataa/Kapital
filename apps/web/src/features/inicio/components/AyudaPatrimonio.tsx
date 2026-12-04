import { useId, useState } from 'react';
import { Info } from 'lucide-react';
import { useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';

interface Props {
  /** Qué compara la cifra y por qué no es el balance. */
  definicion: string;
}

/**
 * (i) del patrimonio de Inicio: el mismo botón y el mismo panel que `AyudaGrafico` (shared/ui),
 * pero el panel se abre a todo el ancho del antepasado posicionado más cercano (la fila
 * `relative` del título centrado), para que no se salga de la pantalla en el móvil. Variante
 * local: `AyudaGrafico` no cambia para el resto de páginas.
 */
export function AyudaPatrimonio({ definicion }: Props) {
  const t = useT('common');
  const id = useId();
  const [abierta, setAbierta] = useState(false);
  return (
    <span className="group inline-flex">
      <button
        type="button"
        aria-label={t('grafico.ayudaDefinicionEtiqueta')}
        aria-describedby={id}
        aria-expanded={abierta}
        onClick={() => setAbierta((a) => !a)}
        onBlur={() => setAbierta(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setAbierta(false);
        }}
        className="area-tactil inline-flex size-7 items-center justify-center rounded-full text-apagado transition-colors hover:text-texto"
      >
        <Info aria-hidden="true" className="size-4" />
      </button>
      <span
        id={id}
        role="tooltip"
        className={cx(
          'absolute inset-x-0 top-full z-10 mt-1 w-auto rounded-lg border border-borde bg-superficie-3 px-3 py-2 text-left text-xs font-normal text-texto shadow-tarjeta',
          abierta ? 'block' : 'hidden group-hover:block',
        )}
      >
        <span className="mb-1.5 block font-semibold">{definicion}</span>
      </span>
    </span>
  );
}
