// Comprueba la respuesta de la IA contra los datos reales del mes, antes de guardarla:
//   · una frase de «Qué cambió» solo vale para una de las categorías de mayor variación
//     (cambios_a_comentar), una vez cada una;
//   · un objetivo propuesto de límite solo vale para una categoría con gasto en el mes y con un
//     importe positivo MENOR que ese gasto; uno de ahorro, con un importe positivo (uno como mucho);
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

/** '250' | '250,5' | '250.00' → '250.00'; null si no es un importe positivo válido. */
export function normalizarImporte(valor: string): string | null {
  const m = /^(\d{1,10})(?:[.,](\d{1,2}))?$/.exec(valor.trim());
  if (!m) return null;
  const enteros = (m[1] ?? '').replace(/^0+(?=\d)/, '');
  const decimales = (m[2] ?? '').padEnd(2, '0');
  const c = BigInt(enteros + decimales);
  if (c <= 0n || c > MAX_IMPORTE_CENTIMOS) return null;
  return `${enteros}.${decimales}`;
}

/** Nombre que ve la IA: el traducido (categorías por defecto) o el del usuario. */
const etiquetaDe = (c: { nombre: string; etiqueta: string | null }) => c.etiqueta ?? c.nombre;

/** Las categorías de «Qué cambió»: las de mayor variación absoluta (SQL ya las ordena así). */
export function categoriasACambiar(datos: DatosAnalisis) {
  return datos.comparativa_categorias.slice(0, LIMITES_CONTENIDO.cambios);
}

export function validarContenido(respuesta: RespuestaIA, datos: DatosAnalisis): ContenidoAnalisis | null {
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
    if (importe === null) continue;
    if (p.tipo === 'ahorro_mensual') {
      if (usados.has('ahorro')) continue;
      usados.add('ahorro');
      plan.push({ tipo: 'ahorro_mensual', categoria: null, clave: null, importe });
      continue;
    }
    const c = p.categoria === null ? undefined : porEtiqueta.get(normal(p.categoria));
    if (c === undefined || c === 'ambigua' || usados.has(c.nombre)) continue;
    // Un límite propuesto debe ser menor que lo gastado en esa categoría.
    if (centimos(importe) >= centimos(c.gasto)) continue;
    usados.add(c.nombre);
    plan.push({ tipo: 'limite_categoria', categoria: c.nombre, clave: c.clave, importe });
  }

  if (plan.length === 0) return null;
  return { version: 4, cambios, plan };
}
