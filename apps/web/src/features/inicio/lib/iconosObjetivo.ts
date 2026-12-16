import { PiggyBank, type LucideIcon } from 'lucide-react';
import { CATALOGO_ICONOS, claveIconoDe } from '@/shared/lib/iconosCategoria';
import type { ProgresoObjetivo } from '../api/inicioApi';

/*
 * Iconos de línea de los objetivos. El de un límite de categoría sale de la propia categoría
 * (`claveIconoDe`, el mismo que en Movimientos y Configuración): si cambia el icono de la
 * categoría, cambia también en su objetivo. El ahorro lleva la hucha.
 */

export const ICONO_AHORRO: LucideIcon = PiggyBank;

/** Minúsculas y sin acentos («Tecnología» → «tecnologia»), para buscar. */
export function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('es')
    .trim();
}

export interface IconoDe {
  icono: LucideIcon;
  /** De dónde sale: 'ahorro' o la clave del icono del catálogo (para tests y depuración). */
  origen: string;
}

type CategoriaIcono = { icono?: string | null; clave?: string | null } | undefined;

/** Icono de línea de una categoría (catálogo único). */
export function iconoCategoria(categoria: CategoriaIcono): IconoDe {
  const clave = claveIconoDe(categoria);
  return { icono: CATALOGO_ICONOS[clave].icono, origen: clave };
}

/** Hucha para el ahorro; para un límite, el icono de su categoría (`iconoCategoria`). */
export function iconoObjetivo(objetivo: Pick<ProgresoObjetivo, 'tipo'>, categoria: CategoriaIcono): IconoDe {
  if (objetivo.tipo === 'ahorro_mensual') return { icono: ICONO_AHORRO, origen: 'ahorro' };
  return iconoCategoria(categoria);
}
