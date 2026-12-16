import { ArrowLeftRight } from 'lucide-react';

interface Props {
  origen: string;
  destino: string;
  /** Lectura para lectores de pantalla: «Traspaso de {origen} a {destino}». */
  etiqueta: string;
}

/**
 * ⇄ Origen → Destino de un traspaso (filas de Inicio y Movimientos). Cada cuenta se trunca por
 * separado y la flecha nunca se oculta. Lo visible es decorativo: se lee `etiqueta`.
 */
export function CuentasTraspaso({ origen, destino, etiqueta }: Props) {
  return (
    <span className="flex min-w-0 items-center gap-1 text-apagado">
      <span className="sr-only">{etiqueta}</span>
      <ArrowLeftRight aria-hidden="true" className="size-3.5 shrink-0" />
      <span aria-hidden="true" className="min-w-0 truncate">
        {origen}
      </span>
      <span aria-hidden="true" className="shrink-0">
        →
      </span>
      <span aria-hidden="true" className="min-w-0 truncate">
        {destino}
      </span>
    </span>
  );
}
