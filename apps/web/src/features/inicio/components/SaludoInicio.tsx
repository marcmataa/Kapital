import { useNombreUsuario } from '@/shared/hooks/useNombreUsuario';
import { useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';

/**
 * Cabecera de escritorio de Inicio: «Hola, {nombre}» (nombre de pila del perfil; sin nombre,
 * «Hola») con el tamaño del título de Estadísticas, en una línea y con puntos suspensivos si no
 * cabe. Solo se ve desde lg; en móvil no hay saludo (lo decide la clase que le pasa la página).
 */
export function SaludoInicio({ className }: { className?: string }) {
  const t = useT('inicio');
  const { dePila } = useNombreUsuario();
  return (
    <div data-testid="saludo-inicio" className={cx('min-w-0', className)}>
      <p className="truncate text-2xl font-semibold tracking-tight text-texto sm:text-3xl">
        {dePila === null ? t('titulo') : t('tituloConNombre', { nombre: dePila })}
      </p>
    </div>
  );
}
