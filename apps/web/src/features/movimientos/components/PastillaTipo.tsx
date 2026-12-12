import { useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { Desplegable } from '@/shared/ui';
import { TIPOS, type TipoMovimiento } from '../lib/tipos';

const TODOS = 'todos';
type ValorTipo = TipoMovimiento | typeof TODOS;

/** Color del punto de la pastilla: el del significado del tipo (verde entra, rojo sale). */
const PUNTO: Record<ValorTipo, string> = {
  todos: 'bg-apagado',
  gasto: 'bg-negativo',
  ingreso: 'bg-positivo',
  devolucion: 'bg-positivo',
  traspaso: 'bg-apagado',
  ajuste: 'bg-apagado',
};

interface Props {
  /** Tipos marcados (vacío = todos). */
  tipos: readonly TipoMovimiento[];
  /** Elegir uno solo (o todos, con []). Para marcar varios está el panel de filtros. */
  onCambiar: (tipos: TipoMovimiento[]) => void;
}

/**
 * Pastilla sobre la lista: «Todos ▾», «Solo ingresos ▾»… Cambia el tipo con un toque. Con varios
 * tipos marcados en los filtros dice cuáles («Gastos + Devoluciones»).
 */
export function PastillaTipo({ tipos, onCambiar }: Props) {
  const t = useT('movimientos');
  const unico: ValorTipo | null = tipos.length === 0 ? TODOS : tipos.length === 1 ? (tipos[0] ?? null) : null;
  const opciones = [
    { valor: TODOS as ValorTipo, texto: t('tipos.todos') },
    ...TIPOS.map((tipo) => ({ valor: tipo as ValorTipo, texto: t(`tipos.solo.${tipo}`) })),
  ];
  const varios = tipos.map((tipo) => t(`chips.${tipo}`)).join(' + ');
  return (
    <Desplegable<ValorTipo>
      etiqueta={t('tipos.etiqueta')}
      valor={unico}
      opciones={opciones}
      onCambiar={(v) => onCambiar(v === TODOS ? [] : [v])}
      icono={<span className={cx('size-2.5 rounded-full', unico === null ? 'bg-acento' : PUNTO[unico])} />}
      texto={unico === null ? varios : undefined}
      variante="pastilla"
      data-testid="pastilla-tipo"
      className="self-start"
    />
  );
}
