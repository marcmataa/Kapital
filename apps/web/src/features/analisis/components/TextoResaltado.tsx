import { cx } from '@/shared/lib/cx';

const SEPARADOR = '\u0001';

/** Marcador de una variable para `TextoResaltado`: se pasa a t() en lugar del valor. */
export const marca = (clave: string) => `${SEPARADOR}${clave}${SEPARADOR}`;

interface Props {
  /** Texto traducido con marcadores (`marca('porcentaje')`) en el sitio de cada cifra. */
  texto: string;
  valores: Record<string, { texto: string; clase?: string }>;
}

/** Frase traducida con sus cifras en negrita (y color), sin HTML ni dangerouslySetInnerHTML. */
export function TextoResaltado({ texto, valores }: Props) {
  const partes = texto.split(SEPARADOR);
  return (
    <>
      {partes.map((parte, i) =>
        i % 2 === 1 ? (
          // Partes fijas de una frase: el índice es estable.
          <strong key={i} className={cx('cifras font-semibold', valores[parte]?.clase)}>
            {valores[parte]?.texto ?? ''}
          </strong>
        ) : (
          parte
        ),
      )}
    </>
  );
}
