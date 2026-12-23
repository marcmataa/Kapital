import { normalizarBusqueda } from '@/features/onboarding/components/SelectorBanco';
import type { Cuenta } from '@/shared/api/catalogos';
import { ENTIDADES, NOMBRE_ENTIDAD, POPULARES, type Entidad } from '@/shared/lib/bancos';

/*
 * Lógica del alta de bancos (Configuración): qué bancos ya tuviste, cuáles están abiertos y qué
 * encuentra el buscador. Un «banco» es una entidad del catálogo o, si no tiene, su nombre
 * (sin mayúsculas): dos cuentas son del mismo banco si coinciden en eso.
 */

type CuentaBanco = Pick<Cuenta, 'id' | 'nombre' | 'tipo' | 'entidad' | 'fecha_cierre'>;

const claveBanco = (c: Pick<Cuenta, 'nombre' | 'entidad'>) =>
  c.entidad !== null && c.entidad !== '' ? `e:${c.entidad}` : `n:${c.nombre.trim().toLocaleLowerCase()}`;

const bancos = <T extends CuentaBanco>(cuentas: readonly T[]) => cuentas.filter((c) => c.tipo === 'banco');

/** Claves de los bancos con alguna cuenta abierta. */
function clavesAbiertas(cuentas: readonly CuentaBanco[]): Set<string> {
  return new Set(bancos(cuentas).filter((c) => c.fecha_cierre === null).map(claveBanco));
}

/**
 * «Ya lo tuviste»: bancos cerrados sin otro abierto del mismo banco, uno por banco (el cerrado
 * más reciente), del último cierre al primero.
 */
export function yaLoTuviste<T extends CuentaBanco>(cuentas: readonly T[]): T[] {
  const abiertas = clavesAbiertas(cuentas);
  const porBanco = new Map<string, T>();
  for (const c of bancos(cuentas)) {
    if (c.fecha_cierre === null || abiertas.has(claveBanco(c))) continue;
    const previa = porBanco.get(claveBanco(c));
    if (previa === undefined || (previa.fecha_cierre ?? '') < c.fecha_cierre) porBanco.set(claveBanco(c), c);
  }
  return [...porBanco.values()].sort((a, b) => (b.fecha_cierre ?? '').localeCompare(a.fecha_cierre ?? ''));
}

/** Todas las cuentas cerradas del mismo banco que `cuenta`, del último cierre al primero. */
export function cerradasDelBanco<T extends CuentaBanco>(cuenta: T, cuentas: readonly T[]): T[] {
  const clave = claveBanco(cuenta);
  return bancos(cuentas)
    .filter((c) => c.fecha_cierre !== null && claveBanco(c) === clave)
    .sort((a, b) => (b.fecha_cierre ?? '').localeCompare(a.fecha_cierre ?? ''));
}

/**
 * «Cerrados» de Mis bancos: una entrada por banco (entidad; los de «Otro banco», por nombre) con
 * todas sus cuentas cerradas, de la última cerrada a la primera; los bancos, por su último cierre.
 * Solo agrupa para mostrar: cada cuenta sigue siendo la suya.
 */
export function gruposCerrados<T extends CuentaBanco>(cuentas: readonly T[]): T[][] {
  const grupos = new Map<string, T[]>();
  for (const c of bancos(cuentas)) {
    if (c.fecha_cierre === null) continue;
    const g = grupos.get(claveBanco(c));
    if (g === undefined) grupos.set(claveBanco(c), [c]);
    else g.push(c);
  }
  const porCierre = (a: T, b: T) => (b.fecha_cierre ?? '').localeCompare(a.fecha_cierre ?? '');
  return [...grupos.values()].map((g) => g.sort(porCierre)).sort((a, b) => porCierre(a[0] as T, b[0] as T));
}

/** «Todos (A-Z)» sin los que ya salen en «Ya lo tuviste». */
export function todosSinTuviste(cuentas: readonly CuentaBanco[], locale: string): Entidad[] {
  const tuviste = new Set(yaLoTuviste(cuentas).map((c) => c.entidad));
  return entidadesAZ(locale).filter((e) => !tuviste.has(e));
}

/** Estado de una entidad del catálogo: abierta («Ya añadido»), cerrada (la cuenta) o libre. */
export function estadoEntidad<T extends CuentaBanco>(
  entidad: Entidad,
  cuentas: readonly T[],
): { tipo: 'abierta' } | { tipo: 'cerrada'; cuenta: T } | { tipo: 'libre' } {
  if (clavesAbiertas(cuentas).has(`e:${entidad}`)) return { tipo: 'abierta' };
  const cerrada = yaLoTuviste(cuentas).find((c) => c.entidad === entidad);
  return cerrada ? { tipo: 'cerrada', cuenta: cerrada } : { tipo: 'libre' };
}

/** Populares que no tienes ni has tenido. */
export function populares(cuentas: readonly CuentaBanco[]): Entidad[] {
  const usadas = new Set(bancos(cuentas).map(claveBanco));
  return POPULARES.filter((e) => !usadas.has(`e:${e}`));
}

/** Todo el catálogo, de la A a la Z. */
export function entidadesAZ(locale: string): Entidad[] {
  return [...ENTIDADES].sort((a, b) => NOMBRE_ENTIDAD[a].localeCompare(NOMBRE_ENTIDAD[b], locale));
}

/**
 * Búsqueda (sin tildes ni mayúsculas): entidades del catálogo y bancos propios sin entidad
 * («Otro»), abiertos o cerrados. De los cerrados sin entidad, solo el más reciente de cada banco.
 */
export function buscarBancos<T extends CuentaBanco>(
  busqueda: string,
  cuentas: readonly T[],
  locale: string,
): { entidades: Entidad[]; propias: T[] } {
  const q = normalizarBusqueda(busqueda);
  const casa = (nombre: string) => q === '' || normalizarBusqueda(nombre).includes(q);
  const tuviste = new Set(yaLoTuviste(cuentas).map((c) => c.id));
  // Un banco propio, una sola vez: la cuenta abierta o, si no hay, su cerrada más reciente.
  const vistos = new Set<string>();
  const propias = bancos(cuentas)
    .filter((c) => (c.entidad === null || c.entidad === '') && casa(c.nombre) && (c.fecha_cierre === null || tuviste.has(c.id)))
    .filter((c) => {
      const clave = claveBanco(c);
      if (vistos.has(clave)) return false;
      vistos.add(clave);
      return true;
    });
  return { entidades: entidadesAZ(locale).filter((e) => casa(NOMBRE_ENTIDAD[e])), propias };
}
