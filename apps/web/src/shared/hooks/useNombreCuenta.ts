import { useCallback, useMemo } from 'react';
import { useListarCuentasQuery, type Cuenta } from '@/shared/api/catalogos';
import { useIdioma, useT } from '@/shared/i18n';
import { nombreCuenta, type CuentaConNombre } from '@/shared/lib/cuentas';
import { formatearFecha } from '@/shared/lib/fechas';

const SIN_CUENTAS: Cuenta[] = [];

/**
 * Nombre visible con la cuenta cerrada distinguida: si otra cuenta se llama igual (un banco que
 * cerraste y volviste a añadir), la cerrada se muestra «CaixaBank (cerrado 28/10/2026)».
 */
function useDistinguirCerradas() {
  const t = useT('common');
  const { locale } = useIdioma();
  const { data = SIN_CUENTAS } = useListarCuentasQuery();
  const { porId, repetidos } = useMemo(() => {
    const cuenta = new Map<string, number>();
    for (const c of data) {
      const k = c.nombre.trim().toLocaleLowerCase();
      cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
    }
    return {
      porId: new Map(data.map((c) => [c.id, c])),
      repetidos: new Set([...cuenta].filter(([, n]) => n > 1).map(([k]) => k)),
    };
  }, [data]);
  return useCallback(
    (id: string | null | undefined, visible: string) => {
      const c = id ? porId.get(id) : undefined;
      if (c?.fecha_cierre == null || !repetidos.has(c.nombre.trim().toLocaleLowerCase())) return visible;
      return t('cuenta.cerrada', { nombre: visible, fecha: formatearFecha(c.fecha_cierre, locale, 'corta') });
    },
    [porId, repetidos, t, locale],
  );
}

/** `nombreDe(cuenta)`: nombre visible de una cuenta que ya trae su `clave`. */
export function useNombreCuenta(): (cuenta: CuentaConNombre & { id?: string | null }) => string {
  const t = useT('common');
  const distinguir = useDistinguirCerradas();
  return useCallback(
    (cuenta: CuentaConNombre & { id?: string | null }) => distinguir(cuenta.id, nombreCuenta(cuenta, t)),
    [t, distinguir],
  );
}

/**
 * Para datos que traen el nombre pero no la clave (vistas SQL como v_fuera_balance o relaciones
 * que no la piden): busca la clave en el catálogo de cuentas, por id si lo hay y si no por nombre
 * (entre abiertas, el nombre es único). Si no la encuentra, se muestra el nombre tal cual.
 */
export function useNombreCuentaCatalogo(): (cuenta: { id?: string | null; nombre: string }) => string {
  const t = useT('common');
  const distinguir = useDistinguirCerradas();
  const { data = SIN_CUENTAS } = useListarCuentasQuery();
  const { porId, porNombre } = useMemo(
    () => ({
      porId: new Map(data.map((c) => [c.id, c])),
      // Si se repite un nombre, gana la abierta (va después en el mapa y lo sobrescribe).
      porNombre: new Map(
        [...data].sort((a, b) => Number(a.fecha_cierre === null) - Number(b.fecha_cierre === null)).map((c) => [c.nombre, c]),
      ),
    }),
    [data],
  );
  return useCallback(
    ({ id, nombre }: { id?: string | null; nombre: string }) => {
      const enCatalogo = (id ? porId.get(id) : undefined) ?? porNombre.get(nombre);
      const clave = enCatalogo?.nombre === nombre ? (enCatalogo.clave ?? null) : null;
      return distinguir(id ?? null, nombreCuenta({ nombre, clave }, t));
    },
    [porId, porNombre, t, distinguir],
  );
}
