import { CalendarDays } from 'lucide-react';
import { useT } from '@/shared/i18n';
import { Desplegable } from '@/shared/ui';
import { PERIODOS, type Periodo } from '../lib/periodo';

interface Props {
  /** null = fechas a mano (llegan por enlace, p. ej. desde Inicio): el botón dice «Personalizado». */
  valor: Periodo | null;
  onCambiar: (periodo: Periodo) => void;
  variante?: 'boton' | 'campo';
  className?: string;
}

/**
 * Selector de periodo («Últimos 30 días ▾»), con el desplegable de la app.
 * «Personalizado (desde / hasta)» no se ofrece de momento: las fechas a mano solo llegan por enlace.
 */
export function SelectorPeriodo({ valor, onCambiar, variante = 'boton', className }: Props) {
  const t = useT('movimientos');
  const opciones = PERIODOS.map((p) => ({ valor: p, texto: t(`periodo.${p}`) }));
  return (
    <Desplegable<Periodo>
      etiqueta={t('periodo.etiqueta')}
      valor={valor}
      opciones={opciones}
      onCambiar={onCambiar}
      icono={<CalendarDays className="size-4.5" />}
      texto={valor === null ? t('periodo.personalizadoCorto') : undefined}
      // Mide siempre lo que su opción más larga en el idioma activo (incluida «Personalizado»).
      medida={[...opciones.map((o) => o.texto), t('periodo.personalizadoCorto')]}
      variante={variante}
      // Hacia la derecha desde el botón: en el móvil el selector está a la izquierda y, alineado a su
      // borde derecho, el menú se salía de la pantalla.
      alinear="izquierda"
      data-testid="selector-periodo"
      className={className}
    />
  );
}
