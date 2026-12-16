import {
  Briefcase,
  Car,
  ChartLine,
  Coffee,
  Coins,
  Dumbbell,
  Fuel,
  Gift,
  GraduationCap,
  HeartPulse,
  House,
  Lightbulb,
  Package,
  PawPrint,
  Plane,
  Repeat,
  Scissors,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Tag,
  UtensilsCrossed,
  Wine,
  type LucideIcon,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import type { Idioma } from '@/shared/i18n';
import type { ClaveCategoria } from './categorias';

/*
 * Catálogo único de iconos de categoría (lucide-react, línea). En la base, `categorias.icono` es
 * texto libre: las categorías nuevas o editadas guardan la clave del icono («wine»); las antiguas
 * conservan su emoji, que se traduce al pintar (`claveIconoDe`). Sin migración: el emoji original
 * sigue en la base y el atajo (`registrar_movimiento`) no cambia.
 */

export interface IconoCatalogo {
  icono: LucideIcon;
  nombre: Readonly<Record<Idioma, string>>;
}

export const CATALOGO_ICONOS = {
  'utensils-crossed': { icono: UtensilsCrossed, nombre: { es: 'Restaurante', en: 'Restaurant', ca: 'Restaurant' } },
  wine: { icono: Wine, nombre: { es: 'Ocio', en: 'Leisure', ca: 'Oci' } },
  dumbbell: { icono: Dumbbell, nombre: { es: 'Deporte', en: 'Sport', ca: 'Esport' } },
  shirt: { icono: Shirt, nombre: { es: 'Ropa', en: 'Clothes', ca: 'Roba' } },
  'shopping-cart': { icono: ShoppingCart, nombre: { es: 'Supermercado', en: 'Groceries', ca: 'Supermercat' } },
  'shopping-bag': { icono: ShoppingBag, nombre: { es: 'Compras', en: 'Shopping', ca: 'Compres' } },
  scissors: { icono: Scissors, nombre: { es: 'Cuidado personal', en: 'Personal care', ca: 'Cura personal' } },
  car: { icono: Car, nombre: { es: 'Transporte', en: 'Transport', ca: 'Transport' } },
  plane: { icono: Plane, nombre: { es: 'Viajes', en: 'Travel', ca: 'Viatges' } },
  repeat: { icono: Repeat, nombre: { es: 'Suscripciones', en: 'Subscriptions', ca: 'Subscripcions' } },
  package: { icono: Package, nombre: { es: 'Otros', en: 'Other', ca: 'Altres' } },
  briefcase: { icono: Briefcase, nombre: { es: 'Nómina', en: 'Salary', ca: 'Nòmina' } },
  coins: { icono: Coins, nombre: { es: 'Monedas', en: 'Coins', ca: 'Monedes' } },
  'chart-line': { icono: ChartLine, nombre: { es: 'Rendimientos', en: 'Returns', ca: 'Rendiments' } },
  tag: { icono: Tag, nombre: { es: 'Etiqueta', en: 'Tag', ca: 'Etiqueta' } },
  house: { icono: House, nombre: { es: 'Casa', en: 'Home', ca: 'Casa' } },
  lightbulb: { icono: Lightbulb, nombre: { es: 'Luz', en: 'Electricity', ca: 'Llum' } },
  'heart-pulse': { icono: HeartPulse, nombre: { es: 'Salud', en: 'Health', ca: 'Salut' } },
  'paw-print': { icono: PawPrint, nombre: { es: 'Mascotas', en: 'Pets', ca: 'Mascotes' } },
  'graduation-cap': { icono: GraduationCap, nombre: { es: 'Educación', en: 'Education', ca: 'Educació' } },
  gift: { icono: Gift, nombre: { es: 'Regalos', en: 'Gifts', ca: 'Regals' } },
  coffee: { icono: Coffee, nombre: { es: 'Café', en: 'Coffee', ca: 'Cafè' } },
  fuel: { icono: Fuel, nombre: { es: 'Gasolina', en: 'Fuel', ca: 'Benzina' } },
  smartphone: { icono: Smartphone, nombre: { es: 'Móvil', en: 'Mobile phone', ca: 'Mòbil' } },
} as const satisfies Record<string, IconoCatalogo>;

export type ClaveIcono = keyof typeof CATALOGO_ICONOS;

export const CLAVES_ICONO = Object.keys(CATALOGO_ICONOS) as ClaveIcono[];

export const ICONO_GENERICO: ClaveIcono = 'tag';

export function esClaveIcono(valor: unknown): valor is ClaveIcono {
  return typeof valor === 'string' && Object.hasOwn(CATALOGO_ICONOS, valor);
}

/** Icono por defecto de cada categoría del onboarding (por su `clave`). */
const ICONO_POR_CLAVE: Record<ClaveCategoria, ClaveIcono> = {
  restaurantes: 'utensils-crossed',
  ocio: 'wine',
  deporte: 'dumbbell',
  ropa: 'shirt',
  supermercado: 'shopping-cart',
  transporte: 'car',
  suscripciones: 'repeat',
  otros_gastos: 'package',
  nomina: 'briefcase',
  otros_ingresos: 'coins',
  rendimientos: 'chart-line',
};

/** Emojis conocidos (los de los onboardings antiguos y los habituales) → icono equivalente. */
const EMOJIS: Readonly<Record<ClaveIcono, string>> = {
  'utensils-crossed': '🍽🍴🍕🍔🥗🍜🍝🍱',
  wine: '🎉🍷🍸🍺🥂🍹🎭🎬🎮🎟🎫🎊',
  dumbbell: '🏃🏋💪⚽🚴🧘🎾🏊🏀',
  shirt: '👕👗👖👟👚🧥👔👠',
  'shopping-cart': '🛒🥦🍎🧺',
  'shopping-bag': '🛍',
  scissors: '💇✂💅💄🧴🪒💆',
  car: '🚗🚕🚌🚇🚆🛵🚲🚙🚘',
  plane: '✈🧳🛫🌍🌎🏖🏝',
  repeat: '🔁🔄📺🎵🎧',
  package: '📦',
  briefcase: '💼',
  coins: '💰🪙💵💶💸',
  'chart-line': '📊📈💹',
  tag: '🏷',
  house: '🏠🏡🏘🛋',
  lightbulb: '💡⚡🔌',
  'heart-pulse': '🩺💊🏥❤⚕🦷',
  'paw-print': '🐶🐱🐾🐕🐈',
  'graduation-cap': '🎓📚✏📖',
  gift: '🎁',
  coffee: '☕',
  fuel: '⛽',
  smartphone: '📱☎📞',
};

const ICONO_POR_EMOJI: ReadonlyMap<string, ClaveIcono> = new Map(
  CLAVES_ICONO.flatMap((clave) => Array.from(EMOJIS[clave], (emoji) => [emoji, clave] as const)),
);

/** Primer carácter del emoji, sin selector de variante (U+FE0F) ni tono de piel. */
function baseEmoji(texto: string): string {
  const limpio = texto.replace(/[︎️]|\u{1F3FB}|\u{1F3FC}|\u{1F3FD}|\u{1F3FE}|\u{1F3FF}/gu, '');
  return Array.from(limpio)[0] ?? '';
}

/** Emoji antiguo → icono; si no se reconoce, la etiqueta genérica. */
export function iconoDeEmoji(emoji: string | null | undefined): ClaveIcono {
  return ICONO_POR_EMOJI.get(baseEmoji(emoji?.trim() ?? '')) ?? ICONO_GENERICO;
}

/**
 * Icono de una categoría: el elegido (clave del catálogo); si guarda un emoji antiguo o nada, el
 * de su clave de onboarding; si no, el equivalente del emoji; si no, la etiqueta genérica.
 */
export function claveIconoDe(categoria: { icono?: string | null; clave?: string | null } | undefined): ClaveIcono {
  const icono = categoria?.icono?.trim();
  if (esClaveIcono(icono)) return icono;
  const clave = categoria?.clave;
  if (clave != null && Object.hasOwn(ICONO_POR_CLAVE, clave)) return ICONO_POR_CLAVE[clave as ClaveCategoria];
  return iconoDeEmoji(icono);
}

// ------------------------------------------------------------------ Tono accesible (≥ 3:1)

/** Superficies más exigentes de cada tema (index.css): superficie-2 en claro, superficie-3 en oscuro. */
const SUPERFICIE = { claro: '#eef4f1', oscuro: '#183028' } as const;
const OPACIDAD_TINTE = 0.18;
const CONTRASTE_MINIMO = 3;

type Rgb = readonly [number, number, number];

function aRgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function aHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
}

function mezclar(a: Rgb, b: Rgb, pesoA: number): Rgb {
  return [0, 1, 2].map((i) => a[i]! * pesoA + b[i]! * (1 - pesoA)) as unknown as Rgb;
}

function luminancia(rgb: Rgb): number {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contraste(a: string, b: string): number {
  const [l1, l2] = [luminancia(aRgb(a)), luminancia(aRgb(b))].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

export interface TonosCategoria {
  fondoClaro: string;
  tintaClaro: string;
  fondoOscuro: string;
  tintaOscuro: string;
}

const COLOR_HEX = /^#[0-9a-f]{6}$/i;
const cacheTonos = new Map<string, TonosCategoria>();

/**
 * Fondo (tinte suave del color sobre la superficie) y tinta del icono para cada tema. La tinta
 * parte del color de la categoría y se oscurece (claro) o aclara (oscuro) hasta 3:1 con su fondo.
 */
export function tonosCategoria(color: string): TonosCategoria | null {
  if (!COLOR_HEX.test(color)) return null;
  const guardado = cacheTonos.get(color);
  if (guardado) return guardado;
  const base = aRgb(color);
  const tono = (superficie: string, extremo: Rgb) => {
    const fondo = aHex(mezclar(base, aRgb(superficie), OPACIDAD_TINTE));
    let tinta = color;
    for (let paso = 1; paso <= 20 && contraste(tinta, fondo) < CONTRASTE_MINIMO; paso++) {
      tinta = aHex(mezclar(extremo, base, paso * 0.05));
    }
    return { fondo, tinta };
  };
  const claro = tono(SUPERFICIE.claro, [0, 0, 0]);
  const oscuro = tono(SUPERFICIE.oscuro, [255, 255, 255]);
  const tonos = { fondoClaro: claro.fondo, tintaClaro: claro.tinta, fondoOscuro: oscuro.fondo, tintaOscuro: oscuro.tinta };
  cacheTonos.set(color, tonos);
  return tonos;
}

/** Variables de `.k-icono-categoria` (index.css) para un color; null si el color no es #rrggbb. */
export function estiloCategoria(color: string): CSSProperties | undefined {
  const tonos = tonosCategoria(color);
  if (!tonos) return undefined;
  return {
    '--cat-fondo-claro': tonos.fondoClaro,
    '--cat-tinta-claro': tonos.tintaClaro,
    '--cat-fondo-oscuro': tonos.fondoOscuro,
    '--cat-tinta-oscuro': tonos.tintaOscuro,
  } as CSSProperties;
}
