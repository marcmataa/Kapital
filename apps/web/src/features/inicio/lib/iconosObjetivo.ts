import {
  Briefcase,
  Car,
  CircleEllipsis,
  Coins,
  Dumbbell,
  Gift,
  GraduationCap,
  House,
  Monitor,
  PawPrint,
  PiggyBank,
  Plane,
  Repeat,
  Scissors,
  Shirt,
  ShoppingCart,
  SquarePlus,
  Tag,
  Ticket,
  TrendingUp,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import { esClaveCategoria, type ClaveCategoria } from '@/shared/lib/categorias';
import type { ProgresoObjetivo } from '../api/inicioApi';

/*
 * Iconos de línea de las categorías (lucide-react, el set de toda la app), para las filas de
 * objetivos y para el selector de categoría del alta. La app no tenía un mapeo categoría → icono
 * de línea (las categorías llevan un emoji opcional en `icono`):
 * 1. Las categorías por defecto, por su `clave`.
 * 2. Las del usuario (sin clave: renombradas o creadas, como «Vivienda» o «Salud y farmacia»),
 *    por palabras de su nombre (sin mayúsculas ni acentos): cada clave tiene que empezar una
 *    palabra del nombre (así «viaje» vale para «Viajes», pero «ocio» no casa con «Negocio» ni
 *    «ropa» con «Europa»). Las de varias palabras («cuidado personal») van seguidas.
 * 3. Si no, el icono por defecto (una etiqueta).
 */

export const ICONO_AHORRO: LucideIcon = PiggyBank;
export const ICONO_POR_DEFECTO: LucideIcon = Tag;

export const ICONO_CATEGORIA: Record<ClaveCategoria, LucideIcon> = {
  restaurantes: UtensilsCrossed,
  ocio: Ticket,
  transporte: Car,
  suscripciones: Repeat,
  otros_gastos: CircleEllipsis,
  supermercado: ShoppingCart,
  deporte: Dumbbell,
  ropa: Shirt,
  nomina: Briefcase,
  otros_ingresos: Coins,
  rendimientos: TrendingUp,
};

/** Inicio de palabra (o frase) del nombre normalizado → icono, en orden: gana la primera que case. */
export const ICONO_POR_NOMBRE: readonly (readonly [string, string, LucideIcon])[] = [
  ['vivienda', 'vivienda', House],
  ['hogar', 'vivienda', House],
  ['alquiler', 'vivienda', House],
  ['hipoteca', 'vivienda', House],
  ['salud', 'salud', SquarePlus],
  ['farmacia', 'salud', SquarePlus],
  ['medic', 'salud', SquarePlus],
  ['tecnolog', 'tecnologia', Monitor],
  ['electronic', 'tecnologia', Monitor],
  ['cuidado personal', 'cuidado_personal', Scissors],
  ['peluquer', 'cuidado_personal', Scissors],
  ['estetica', 'cuidado_personal', Scissors],
  ['mascota', 'mascotas', PawPrint],
  ['viaje', 'viajes', Plane],
  ['educacion', 'educacion', GraduationCap],
  ['formacion', 'educacion', GraduationCap],
  ['regalo', 'regalos', Gift],
  ['restaurante', 'restaurantes', UtensilsCrossed],
  ['ocio', 'ocio', Ticket],
  ['transporte', 'transporte', Car],
  ['coche', 'transporte', Car],
  ['gasolina', 'transporte', Car],
  ['suscrip', 'suscripciones', Repeat],
  ['supermercado', 'supermercado', ShoppingCart],
  ['compra', 'supermercado', ShoppingCart],
  ['deporte', 'deporte', Dumbbell],
  ['gimnasio', 'deporte', Dumbbell],
  ['ropa', 'ropa', Shirt],
  ['otros', 'otros_gastos', CircleEllipsis],
];

/** Minúsculas y sin acentos («Tecnología» → «tecnologia»), para buscar y para el mapeo por nombre. */
export function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('es')
    .trim();
}

/** ' salud y farmacia': palabras del nombre normalizado, separadas por un espacio y con uno delante. */
function palabrasDe(nombre: string): string {
  const palabras = normalizarTexto(nombre).split(/[^a-z0-9ñ]+/).filter(Boolean);
  return palabras.length === 0 ? '' : ` ${palabras.join(' ')}`;
}

export interface IconoDe {
  icono: LucideIcon;
  /** De dónde sale: 'ahorro', la clave (o el grupo por nombre) o 'defecto' (para tests y depuración). */
  origen: string;
}

/** Icono de línea de una categoría: por su clave, por su nombre o el de por defecto. */
export function iconoCategoria(categoria: { clave?: string | null; nombre?: string | null } | undefined): IconoDe {
  const clave = categoria?.clave;
  if (esClaveCategoria(clave)) return { icono: ICONO_CATEGORIA[clave], origen: clave };
  const palabras = palabrasDe(categoria?.nombre ?? '');
  if (palabras !== '') {
    for (const [inicio, origen, icono] of ICONO_POR_NOMBRE) {
      // ' ' + inicio: solo al principio de una palabra (palabras va precedida de un espacio).
      if (palabras.includes(` ${inicio}`)) return { icono, origen };
    }
  }
  return { icono: ICONO_POR_DEFECTO, origen: 'defecto' };
}

/** Hucha para el ahorro; para un límite, el icono de su categoría (`iconoCategoria`). */
export function iconoObjetivo(
  objetivo: Pick<ProgresoObjetivo, 'tipo'>,
  categoria: { clave?: string | null; nombre?: string | null } | undefined,
): IconoDe {
  if (objetivo.tipo === 'ahorro_mensual') return { icono: ICONO_AHORRO, origen: 'ahorro' };
  return iconoCategoria(categoria);
}
