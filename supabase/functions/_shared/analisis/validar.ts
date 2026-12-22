// Comprueba la respuesta de la IA contra los datos reales del mes, antes de guardarla:
//   · una frase de «Qué cambió» solo vale para una de las categorías de mayor variación
//     (cambios_a_comentar), una vez cada una, si cita un movimiento concreto de esa categoría y
//     no usa palabras vacías («notable», «considerable», «significativo»);
//   · un objetivo propuesto de límite solo vale para una categoría variable con gasto en el mes;
//     su importe se lleva a entre un 10 % y un 25 % menos que ese gasto, en múltiplos de 5 €;
//     uno de ahorro, con un importe positivo (uno como mucho);
//   · un texto que habla de límites o presupuestos solo vale si se refiere a límites que existen.
// Lo que no cumple se descarta. Si no queda al menos un objetivo, la respuesta entera es
// inválida (y el análisis se reintenta). Todas las cifras las pone la app, nunca la IA.
import {
  LIMITES_CONTENIDO,
  type ContenidoAnalisis,
  type DatosAnalisis,
  type ObjetivoPropuesto,
  type RespuestaIA,
} from './esquemas.ts';

/** Palabras de límite o presupuesto en es/en/ca. */
const PALABRAS_LIMITE = /l[íi]mit|presupuest|budget|pressupost/iu;

/** Máximo de numeric(12,2). */
const MAX_IMPORTE_CENTIMOS = 999_999_999_999n;

const normal = (s: string) => s.trim().toLocaleLowerCase('es');
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** ¿Aparece `nombre` como palabra completa en `texto`? (sin importar mayúsculas). */
function menciona(texto: string, nombre: string): boolean {
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escapar(nombre)}($|[^\\p{L}\\p{N}])`, 'iu').test(texto);
}

/** Importe-texto validado ('-204.13', '200') → céntimos exactos, sin float. */
function centimos(valor: string): bigint {
  const [entera = '0', fraccion = ''] = valor.replace('-', '').split('.');
  const c = BigInt(entera) * 100n + BigInt(fraccion.slice(0, 2).padEnd(2, '0'));
  return valor.startsWith('-') ? -c : c;
}

/**
 * '250' | '250,5' | '250.00' | '1.250,00 €' | '1,250.5' → '1250.50' (con 2 decimales);
 * null si no es un importe positivo válido. La IA a veces copia el formato de los datos.
 */
export function normalizarImporte(valor: string): string | null {
  const limpio = valor.replace(/[\s\u00a0\u202f]|€|eur/giu, '');
  const m = /^(\d[\d.,]*?)(?:([.,])(\d{1,2}))?$/.exec(limpio);
  if (!m) return null;
  const decimal = m[2];
  // Separador de miles: el otro signo (o cualquiera si no hay decimales), en grupos de 3.
  const grupos = /^\d{1,3}(?:([.,])\d{3})?(?:\1\d{3})*$/.exec(m[1] ?? '');
  const sinMiles = /^\d+$/.test(m[1] ?? '');
  if (!sinMiles && (!grupos || grupos[1] === decimal)) return null;
  const enteros = (m[1] ?? '').replace(/[.,]/g, '').replace(/^0+(?=\d)/, '');
  if (enteros.length > 10) return null;
  const decimales = (m[3] ?? '').padEnd(2, '0');
  const c = BigInt(enteros + decimales);
  if (c <= 0n || c > MAX_IMPORTE_CENTIMOS) return null;
  return `${enteros}.${decimales}`;
}

/** Paso de redondeo de los límites propuestos: 5 €. */
const PASO_LIMITE = 500n;

/**
 * Límite que puede proponer la IA para un gasto: entre un 10 % y un 25 % menos, en múltiplos de
 * 5 € (mínimo redondeado hacia arriba, máximo hacia abajo). null si el gasto es tan pequeño que no
 * cabe ningún múltiplo de 5 € en ese margen. `yaGastado`: lo que lleva gastado en el mes del plan;
 * el límite nunca queda por debajo (mínimo: ese gasto, redondeado hacia arriba a 5 €).
 */
export function rangoLimite(gasto: string, yaGastado: string | null = null): { min: string; max: string } | null {
  const g = centimos(gasto);
  if (g <= 0n) return null;
  const arriba = (c: bigint) => ((c + PASO_LIMITE - 1n) / PASO_LIMITE) * PASO_LIMITE;
  let min = arriba((g * 75n + 99n) / 100n);
  const ya = yaGastado === null ? 0n : centimos(yaGastado);
  if (ya > 0n && arriba(ya) > min) min = arriba(ya);
  const max = (g * 90n) / 100n / PASO_LIMITE * PASO_LIMITE;
  if (min > max || max <= 0n) return null;
  return { min: aTexto(min), max: aTexto(max) };
}

/** Importe propuesto → el múltiplo de 5 € más cercano dentro del rango; null si no hay rango. */
export function ajustarLimite(importe: string, gasto: string, yaGastado: string | null = null): string | null {
  const rango = rangoLimite(gasto, yaGastado);
  if (rango === null) return null;
  const c = centimos(importe);
  let v = ((c + PASO_LIMITE / 2n) / PASO_LIMITE) * PASO_LIMITE;
  const min = centimos(rango.min);
  const max = centimos(rango.max);
  if (v < min) v = min;
  if (v > max) v = max;
  return aTexto(v);
}

function aTexto(c: bigint): string {
  return `${c / 100n}.${(c % 100n).toString().padStart(2, '0')}`;
}

/** Gastos fijos (vivienda, seguros, suscripciones): no se les propone límite. */
const GASTO_FIJO = /alquiler|hipoteca|vivienda|lloguer|habitatge|\brent\b|mortgage|housing|seguro|asseguran|insurance|comunidad|comunitat|suscrip|subscrip/iu;
const CLAVES_FIJAS = new Set(['suscripciones']);

export function esGastoFijo(c: { nombre: string; clave: string | null; etiqueta: string | null }): boolean {
  return (c.clave !== null && CLAVES_FIJAS.has(c.clave)) || GASTO_FIJO.test(c.nombre) || (c.etiqueta !== null && GASTO_FIJO.test(c.etiqueta));
}

/** Palabras vacías que no explican nada (es/en/ca). */
const PALABRAS_VACIAS = /notabl|considerabl|significativ|significant/iu;

/** Nombre que ve la IA: el traducido (categorías por defecto) o el del usuario. */
const etiquetaDe = (c: { nombre: string; etiqueta: string | null }) => c.etiqueta ?? c.nombre;

/** Las categorías de «Qué cambió»: las de mayor variación absoluta (SQL ya las ordena así). */
export function categoriasACambiar(datos: DatosAnalisis) {
  return datos.comparativa_categorias.slice(0, LIMITES_CONTENIDO.cambios);
}

/** Propuestas del plan descartadas por motivo (solo para el log de diagnóstico). */
export type DescartesPlan = Record<'importe' | 'categoria' | 'repetida' | 'no_menor' | 'fijo', number>;

export function validarContenido(
  respuesta: RespuestaIA,
  datos: DatosAnalisis,
  descartes: DescartesPlan = { importe: 0, categoria: 0, repetida: 0, no_menor: 0, fijo: 0 },
): ContenidoAnalisis | null {
  const etiquetasConLimite = datos.objetivos
    .filter((o) => o.tipo === 'limite_categoria' && o.categoria !== null)
    .map((o) => o.etiqueta ?? o.categoria ?? '');
  const etiquetasSinLimite = datos.categorias
    .map(etiquetaDe)
    .filter((e) => !etiquetasConLimite.some((l) => normal(l) === normal(e)));

  /** Un texto que habla de límites solo puede referirse a límites que existen. */
  function textoCoherente(texto: string): boolean {
    if (!PALABRAS_LIMITE.test(texto)) return true;
    if (etiquetasSinLimite.some((e) => menciona(texto, e))) return false;
    return etiquetasConLimite.some((e) => menciona(texto, e));
  }

  // Frases de «Qué cambió»: solo de las categorías que la app va a mostrar.
  const aComentar = new Map(categoriasACambiar(datos).map((c) => [normal(etiquetaDe(c)), c.nombre]));
  const comentadas = new Set<string>();
  const cambios: ContenidoAnalisis['cambios'] = [];
  for (const c of respuesta.cambios) {
    const nombre = aComentar.get(normal(c.categoria));
    if (nombre === undefined || comentadas.has(nombre) || !textoCoherente(c.texto)) continue;
    if (PALABRAS_VACIAS.test(c.texto)) continue;
    // Causa concreta: la frase nombra uno de los mayores gastos de esa categoría.
    // Solo con la causa decidida en código para esa categoría, y nombrándola.
    const causa = datos.causas_cambios.find((m) => m.categoria === nombre);
    // Las bajadas las redacta siempre la app («En {mes} hubo un gasto de…»): la frase de la IA
    // podía atribuirlas a un gasto como si fuera del mes analizado.
    if (causa === undefined || causa.sentido !== 'sube' || !menciona(c.texto, causa.descripcion)) continue;
    comentadas.add(nombre);
    cambios.push({ categoria: nombre, texto: c.texto });
  }

  // Plan: límites por debajo de lo gastado y como mucho un objetivo de ahorro.
  const porEtiqueta = new Map<string, DatosAnalisis['categorias'][number] | 'ambigua'>();
  for (const c of datos.categorias) {
    const k = normal(etiquetaDe(c));
    porEtiqueta.set(k, porEtiqueta.has(k) ? 'ambigua' : c);
  }
  const usados = new Set<string>();
  const plan: ObjetivoPropuesto[] = [];
  for (const p of respuesta.plan) {
    const importe = normalizarImporte(p.importe);
    if (importe === null) {
      descartes.importe++;
      continue;
    }
    if (p.tipo === 'ahorro_mensual') {
      if (usados.has('ahorro')) {
        descartes.repetida++;
        continue;
      }
      usados.add('ahorro');
      plan.push({ tipo: 'ahorro_mensual', categoria: null, clave: null, importe });
      continue;
    }
    const c = p.categoria === null ? undefined : porEtiqueta.get(normal(p.categoria));
    if (c === undefined || c === 'ambigua') {
      descartes.categoria++;
      continue;
    }
    if (usados.has(c.nombre)) {
      descartes.repetida++;
      continue;
    }
    if (esGastoFijo(c)) {
      descartes.fijo++;
      continue;
    }
    // Entre un 10 % y un 25 % menos que lo gastado, en múltiplos de 5 €.
    const ajustado = ajustarLimite(importe, c.gasto, datos.gasto_en_curso.find((x) => x.nombre === c.nombre)?.gasto ?? null);
    if (ajustado === null) {
      descartes.no_menor++;
      continue;
    }
    usados.add(c.nombre);
    plan.push({ tipo: 'limite_categoria', categoria: c.nombre, clave: c.clave, importe: ajustado });
  }

  if (plan.length === 0) return null;
  return { version: 4, cambios, plan };
}
