import { ArrowLeftRight, Scale, Undo2 } from 'lucide-react';
import type { Categoria } from '@/shared/api/catalogos';
import { cx } from '@/shared/lib/cx';
import { IconoCategoria } from '@/shared/ui/IconoCategoria';
import type { TipoMovimiento } from '../lib/tipos';

interface Props {
  tipo: TipoMovimiento;
  categoria: Categoria | undefined;
  className?: string;
}

/**
 * Icono de la fila. Gasto, ingreso y devolución usan el icono y el color de SU categoría
 * (`IconoCategoria`; la devolución, con una flecha de vuelta pequeña encima). Traspaso y ajuste
 * no tienen categoría: icono propio.
 * Es decorativo (aria-hidden): el tipo ya se lee en el texto de la fila.
 */
export function IconoMovimiento({ tipo, categoria, className }: Props) {
  const base = cx('relative flex size-10 shrink-0 items-center justify-center rounded-xl', className);

  if (tipo === 'traspaso') {
    return (
      <span aria-hidden="true" className={cx(base, 'bg-superficie-3 text-apagado')}>
        <ArrowLeftRight className="size-[18px]" />
      </span>
    );
  }
  if (tipo === 'ajuste') {
    return (
      <span aria-hidden="true" className={cx(base, 'bg-aviso-suave text-aviso')}>
        <Scale className="size-[18px]" />
      </span>
    );
  }

  return (
    <IconoCategoria categoria={categoria} {...(className === undefined ? {} : { className })}>
      {tipo === 'devolucion' && (
        <span className="absolute -right-1 -bottom-1 flex size-[18px] items-center justify-center rounded-full border-2 border-superficie bg-positivo text-superficie">
          <Undo2 className="size-2.5" strokeWidth={3} />
        </span>
      )}
    </IconoCategoria>
  );
}
