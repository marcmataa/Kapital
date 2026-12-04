import { useNombreUsuario } from '@/shared/hooks/useNombreUsuario';
import { useIdioma, useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { partesDe } from '@/shared/lib/fechas';

interface Props {
  /** Fecha de los datos ('YYYY-MM-DD'): la misma que «Patrimonio a …» (hoy, o el último día del mes cerrado). */
  fecha: string;
  className?: string;
}

/** '2026-12-04' → «4 de diciembre» (es), «December 4» (en), «4 de desembre» (ca). */
export function diaYMes(fecha: string, locale: string): string {
  const { anio, mes, dia } = partesDe(fecha);
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(anio, mes - 1, dia)),
  );
}

/**
 * Cabecera de escritorio de Inicio: «Hola, {nombre}» (nombre de pila del perfil, como el saludo
 * de antes; sin nombre, «Hola») y debajo «Datos hasta el 4 de diciembre». Solo se ve desde lg;
 * en móvil no hay saludo (lo decide la clase que le pasa la página).
 */
export function SaludoInicio({ fecha, className }: Props) {
  const t = useT('inicio');
  const { locale } = useIdioma();
  const { dePila } = useNombreUsuario();
  return (
    <div data-testid="saludo-inicio" className={cx('min-w-0', className)}>
      <p className="truncate text-2xl font-semibold tracking-tight text-texto">
        {dePila === null ? t('titulo') : t('tituloConNombre', { nombre: dePila })}
      </p>
      <p className="mt-0.5 text-sm text-apagado">{t('datosHasta', { fecha: diaYMes(fecha, locale) })}</p>
    </div>
  );
}
