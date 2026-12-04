import {
  Briefcase,
  Bus,
  Coins,
  Dumbbell,
  Package,
  PiggyBank,
  Repeat,
  Shirt,
  ShoppingCart,
  Tag,
  Ticket,
  TrendingUp,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import { esClaveCategoria, type ClaveCategoria } from '@/shared/lib/categorias';
import type { ProgresoObjetivo } from '../api/inicioApi';

/*
 * Icono de línea de cada objetivo (lucide-react, el set de toda la app). La app no tenía un mapeo
 * categoría → icono de línea (las categorías llevan un emoji opcional en `icono`): este es el
 * mínimo, por la `clave` de las categorías por defecto. Las del usuario (sin clave) llevan el
 * icono por defecto.
 */

export const ICONO_AHORRO: LucideIcon = PiggyBank;
export const ICONO_POR_DEFECTO: LucideIcon = Tag;

export const ICONO_CATEGORIA: Record<ClaveCategoria, LucideIcon> = {
  restaurantes: UtensilsCrossed,
  ocio: Ticket,
  transporte: Bus,
  suscripciones: Repeat,
  otros_gastos: Package,
  supermercado: ShoppingCart,
  deporte: Dumbbell,
  ropa: Shirt,
  nomina: Briefcase,
  otros_ingresos: Coins,
  rendimientos: TrendingUp,
};

export interface IconoDeObjetivo {
  icono: LucideIcon;
  /** De dónde sale: 'ahorro', la clave de la categoría o 'defecto' (para tests y depuración). */
  origen: 'ahorro' | ClaveCategoria | 'defecto';
}

/** Hucha para el ahorro; para un límite, el icono de la clave de su categoría o el de por defecto. */
export function iconoObjetivo(
  objetivo: Pick<ProgresoObjetivo, 'tipo'>,
  categoria: { clave?: string | null } | undefined,
): IconoDeObjetivo {
  if (objetivo.tipo === 'ahorro_mensual') return { icono: ICONO_AHORRO, origen: 'ahorro' };
  const clave = categoria?.clave;
  return esClaveCategoria(clave) ? { icono: ICONO_CATEGORIA[clave], origen: clave } : { icono: ICONO_POR_DEFECTO, origen: 'defecto' };
}
