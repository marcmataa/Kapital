import type { ReactNode } from 'react';

interface Props {
  /** Nombre accesible de la tabla (el mismo título que la tarjeta del gráfico). */
  caption: ReactNode;
  /** `<thead>` y `<tbody>` con `th scope="col"` / `th scope="row"`. */
  children: ReactNode;
}

/**
 * Tabla de datos de un gráfico, solo para lectores de pantalla.
 *
 * `sr-only` va en un `<div>` que envuelve la tabla, no en la `<table>`: una tabla ignora un
 * `width` menor que su contenido mínimo, así que con `sr-only` en la propia tabla esta medía lo
 * que sus celdas (268–473 px) y, al ser `position: absolute`, ensanchaba el viewport de layout
 * en móvil (S1-01: la barra inferior acababa fuera de la vista). El `<div>` sí respeta el
 * 1 × 1 px y su `overflow: hidden` + `clip` recortan la tabla sin que su desbordamiento
 * llegue a la página.
 *
 * Sigue en el árbol de accesibilidad: recortar no es ocultar (nada de `display: none`,
 * `visibility: hidden` ni `aria-hidden`), y la tabla conserva rol, `caption` y cabeceras.
 */
export function TablaAccesible({ caption, children }: Props) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        {children}
      </table>
    </div>
  );
}
