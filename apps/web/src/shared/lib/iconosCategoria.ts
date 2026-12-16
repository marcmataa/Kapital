import {
  Baby,
  Bed,
  Beer,
  Bike,
  BookOpen,
  Briefcase,
  Bus,
  CakeSlice,
  Car,
  ChartLine,
  Coffee,
  Coins,
  CreditCard,
  Droplet,
  Dumbbell,
  Fuel,
  Gem,
  Gamepad2,
  Gift,
  GraduationCap,
  Heart,
  HeartPulse,
  House,
  Landmark,
  Lightbulb,
  Music,
  Package,
  PawPrint,
  PiggyBank,
  Pill,
  Pizza,
  Plane,
  Receipt,
  Repeat,
  Scissors,
  Shield,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sofa,
  Stethoscope,
  Tag,
  Ticket,
  UtensilsCrossed,
  Wifi,
  Wine,
  Wrench,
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

export const GRUPOS_ICONO = {
  comida: { es: 'Comida', en: 'Food', ca: 'Menjar' },
  ocio: { es: 'Ocio y deporte', en: 'Leisure and sport', ca: 'Oci i esport' },
  casa: { es: 'Casa', en: 'Home', ca: 'Casa' },
  transporte: { es: 'Transporte y viajes', en: 'Transport and travel', ca: 'Transport i viatges' },
  compras: { es: 'Compras y cuidado', en: 'Shopping and care', ca: 'Compres i cura' },
  salud: { es: 'Salud y familia', en: 'Health and family', ca: 'Salut i família' },
  dinero: { es: 'Dinero', en: 'Money', ca: 'Diners' },
  otros: { es: 'Otros', en: 'Other', ca: 'Altres' },
} as const satisfies Record<string, Readonly<Record<Idioma, string>>>;

export type GrupoIcono = keyof typeof GRUPOS_ICONO;

export interface IconoCatalogo {
  icono: LucideIcon;
  grupo: GrupoIcono;
  nombre: Readonly<Record<Idioma, string>>;
}

/** En el orden en que se muestran (por grupo). Las claves ya guardadas en la base no cambian. */
export const CATALOGO_ICONOS = {
  'utensils-crossed': { icono: UtensilsCrossed, grupo: 'comida', nombre: { es: 'Restaurante', en: 'Restaurant', ca: 'Restaurant' } },
  'shopping-cart': { icono: ShoppingCart, grupo: 'comida', nombre: { es: 'Supermercado', en: 'Groceries', ca: 'Supermercat' } },
  coffee: { icono: Coffee, grupo: 'comida', nombre: { es: 'Café', en: 'Coffee', ca: 'Cafè' } },
  beer: { icono: Beer, grupo: 'comida', nombre: { es: 'Cerveza', en: 'Beer', ca: 'Cervesa' } },
  pizza: { icono: Pizza, grupo: 'comida', nombre: { es: 'Pizza', en: 'Pizza', ca: 'Pizza' } },
  'cake-slice': { icono: CakeSlice, grupo: 'comida', nombre: { es: 'Dulces', en: 'Sweets', ca: 'Dolços' } },
  wine: { icono: Wine, grupo: 'ocio', nombre: { es: 'Ocio', en: 'Leisure', ca: 'Oci' } },
  dumbbell: { icono: Dumbbell, grupo: 'ocio', nombre: { es: 'Deporte', en: 'Sport', ca: 'Esport' } },
  ticket: { icono: Ticket, grupo: 'ocio', nombre: { es: 'Entradas', en: 'Tickets', ca: 'Entrades' } },
  music: { icono: Music, grupo: 'ocio', nombre: { es: 'Música', en: 'Music', ca: 'Música' } },
  'gamepad-2': { icono: Gamepad2, grupo: 'ocio', nombre: { es: 'Videojuegos', en: 'Video games', ca: 'Videojocs' } },
  'book-open': { icono: BookOpen, grupo: 'ocio', nombre: { es: 'Libros', en: 'Books', ca: 'Llibres' } },
  house: { icono: House, grupo: 'casa', nombre: { es: 'Casa', en: 'Home', ca: 'Casa' } },
  lightbulb: { icono: Lightbulb, grupo: 'casa', nombre: { es: 'Luz', en: 'Electricity', ca: 'Llum' } },
  droplet: { icono: Droplet, grupo: 'casa', nombre: { es: 'Agua', en: 'Water', ca: 'Aigua' } },
  wifi: { icono: Wifi, grupo: 'casa', nombre: { es: 'Internet', en: 'Internet', ca: 'Internet' } },
  wrench: { icono: Wrench, grupo: 'casa', nombre: { es: 'Reparaciones', en: 'Repairs', ca: 'Reparacions' } },
  sofa: { icono: Sofa, grupo: 'casa', nombre: { es: 'Muebles', en: 'Furniture', ca: 'Mobles' } },
  car: { icono: Car, grupo: 'transporte', nombre: { es: 'Transporte', en: 'Transport', ca: 'Transport' } },
  fuel: { icono: Fuel, grupo: 'transporte', nombre: { es: 'Gasolina', en: 'Fuel', ca: 'Benzina' } },
  plane: { icono: Plane, grupo: 'transporte', nombre: { es: 'Viajes', en: 'Travel', ca: 'Viatges' } },
  bus: { icono: Bus, grupo: 'transporte', nombre: { es: 'Autobús', en: 'Bus', ca: 'Autobús' } },
  bike: { icono: Bike, grupo: 'transporte', nombre: { es: 'Bicicleta', en: 'Bike', ca: 'Bicicleta' } },
  bed: { icono: Bed, grupo: 'transporte', nombre: { es: 'Alojamiento', en: 'Accommodation', ca: 'Allotjament' } },
  shirt: { icono: Shirt, grupo: 'compras', nombre: { es: 'Ropa', en: 'Clothes', ca: 'Roba' } },
  'shopping-bag': { icono: ShoppingBag, grupo: 'compras', nombre: { es: 'Compras', en: 'Shopping', ca: 'Compres' } },
  scissors: { icono: Scissors, grupo: 'compras', nombre: { es: 'Cuidado personal', en: 'Personal care', ca: 'Cura personal' } },
  gift: { icono: Gift, grupo: 'compras', nombre: { es: 'Regalos', en: 'Gifts', ca: 'Regals' } },
  smartphone: { icono: Smartphone, grupo: 'compras', nombre: { es: 'Móvil', en: 'Mobile phone', ca: 'Mòbil' } },
  gem: { icono: Gem, grupo: 'compras', nombre: { es: 'Joyas', en: 'Jewellery', ca: 'Joies' } },
  'heart-pulse': { icono: HeartPulse, grupo: 'salud', nombre: { es: 'Salud', en: 'Health', ca: 'Salut' } },
  'paw-print': { icono: PawPrint, grupo: 'salud', nombre: { es: 'Mascotas', en: 'Pets', ca: 'Mascotes' } },
  'graduation-cap': { icono: GraduationCap, grupo: 'salud', nombre: { es: 'Educación', en: 'Education', ca: 'Educació' } },
  pill: { icono: Pill, grupo: 'salud', nombre: { es: 'Farmacia', en: 'Pharmacy', ca: 'Farmàcia' } },
  baby: { icono: Baby, grupo: 'salud', nombre: { es: 'Bebé', en: 'Baby', ca: 'Nadó' } },
  stethoscope: { icono: Stethoscope, grupo: 'salud', nombre: { es: 'Médico', en: 'Doctor', ca: 'Metge' } },
  briefcase: { icono: Briefcase, grupo: 'dinero', nombre: { es: 'Nómina', en: 'Salary', ca: 'Nòmina' } },
  coins: { icono: Coins, grupo: 'dinero', nombre: { es: 'Monedas', en: 'Coins', ca: 'Monedes' } },
  'chart-line': { icono: ChartLine, grupo: 'dinero', nombre: { es: 'Rendimientos', en: 'Returns', ca: 'Rendiments' } },
  'piggy-bank': { icono: PiggyBank, grupo: 'dinero', nombre: { es: 'Ahorro', en: 'Savings', ca: 'Estalvi' } },
  'credit-card': { icono: CreditCard, grupo: 'dinero', nombre: { es: 'Tarjeta', en: 'Card', ca: 'Targeta' } },
  landmark: { icono: Landmark, grupo: 'dinero', nombre: { es: 'Banco', en: 'Bank', ca: 'Banc' } },
  package: { icono: Package, grupo: 'otros', nombre: { es: 'Otros', en: 'Other', ca: 'Altres' } },
  tag: { icono: Tag, grupo: 'otros', nombre: { es: 'Etiqueta', en: 'Tag', ca: 'Etiqueta' } },
  heart: { icono: Heart, grupo: 'otros', nombre: { es: 'Corazón', en: 'Heart', ca: 'Cor' } },
  repeat: { icono: Repeat, grupo: 'otros', nombre: { es: 'Suscripciones', en: 'Subscriptions', ca: 'Subscripcions' } },
  receipt: { icono: Receipt, grupo: 'otros', nombre: { es: 'Recibos', en: 'Bills', ca: 'Rebuts' } },
  shield: { icono: Shield, grupo: 'otros', nombre: { es: 'Seguros', en: 'Insurance', ca: 'Assegurances' } },
} as const satisfies Record<string, IconoCatalogo>;

export type ClaveIcono = keyof typeof CATALOGO_ICONOS;

export const CLAVES_ICONO = Object.keys(CATALOGO_ICONOS) as ClaveIcono[];

/** Grupos con sus iconos, en el orden en que se muestran en el selector. */
export const ICONOS_POR_GRUPO: readonly { grupo: GrupoIcono; claves: readonly ClaveIcono[] }[] = (
  Object.keys(GRUPOS_ICONO) as GrupoIcono[]
).map((grupo) => ({ grupo, claves: CLAVES_ICONO.filter((c) => CATALOGO_ICONOS[c].grupo === grupo) }));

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
const EMOJIS: Readonly<Partial<Record<ClaveIcono, string>>> = {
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
  CLAVES_ICONO.flatMap((clave) => Array.from(EMOJIS[clave] ?? '', (emoji) => [emoji, clave] as const)),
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
