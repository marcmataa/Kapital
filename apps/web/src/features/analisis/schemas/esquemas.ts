import { z } from 'zod';

/*
 * Validación en el cliente del análisis guardado. Réplica del contrato de
 * `supabase/functions/_shared/analisis/esquemas.ts` (datos_analisis y salida de la IA):
 * si la fila no lo cumple, la UI muestra un error genérico en lugar de romperse.
 * Importes siempre como texto exacto, nunca números JSON.
 */

const importe = z.string().max(64).regex(/^-?\d+(\.\d+)?$/);

const resumen = z.object({
  ingresos: importe,
  gastos: importe,
  devoluciones: importe,
  gastos_netos: importe,
  balance: importe,
  ahorro_pct: importe.nullable(),
  ajustes: importe,
});
export type ResumenAnalisis = z.infer<typeof resumen>;

/** Clave de una categoría por defecto; null (o ausente en snapshots antiguos) si es del usuario. */
const clave = z.string().max(40).nullish().transform((v) => v ?? null);

const categoria = z.object({
  nombre: z.string().min(1).max(100),
  clave,
  color: z.string().max(20).nullable(),
  gasto: importe,
});

/**
 * Paso del gráfico en cascada (cascada_analisis en SQL): ingresos → una barra por categoría
 * (las 7 de más gasto, el resto en «otras») → sin categoría → balance. inicio y fin son los
 * acumulados exactos; importe lleva el signo (un gasto resta).
 */
const pasoCascada = z.object({
  tipo: z.enum(['ingresos', 'categoria', 'otras', 'sin_categoria', 'balance']),
  nombre: z.string().min(1).max(100).nullable(),
  clave,
  color: z.string().max(20).nullable(),
  importe,
  inicio: importe,
  fin: importe,
});
export type PasoCascada = z.infer<typeof pasoCascada>;

const objetivo = z.object({
  tipo: z.string().min(1).max(40),
  categoria: z.string().min(1).max(100).nullable(),
  clave,
  importe,
  actual: importe.nullable(),
});
export type ObjetivoAnalisis = z.infer<typeof objetivo>;

const comparativa = z.object({
  nombre: z.string().min(1).max(100),
  clave,
  gasto: importe,
  gasto_anterior: importe,
  diferencia: importe,
});
export type ComparativaCategoria = z.infer<typeof comparativa>;

export const esquemaDatos = z.object({
  mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/),
  mes_incompleto: z.boolean(),
  resumen,
  // null (o ausente) si no hay un mes anterior completo con el que comparar (sección 8).
  resumen_mes_anterior: resumen.nullish().transform((v) => v ?? null),
  categorias: z.array(categoria).max(200),
  // Snapshots anteriores a 20261024000002 sin cascada: la migración la añade; si falta, [].
  cascada: z.array(pasoCascada).max(12).default([]),
  /** Objetivos activos al generar, con lo que llevaban al cierre del mes (gasto neto o balance). */
  objetivos: z.array(objetivo).max(50).default([]),
  /** Categorías por variación absoluta frente al mes anterior (SQL; [] sin mes anterior o en snapshots antiguos). */
  comparativa_categorias: z.array(comparativa).max(10).default([]),
  variacion: z.object({
    patrimonio_inicial: importe,
    patrimonio_final: importe,
    balance: importe,
    /**
     * Devoluciones cobradas en otro mes que su compra (sección 5; 20261103000000). Los snapshots
     * anteriores no la traen: se calcularon por la fecha real, así que vale 0.
     */
    devoluciones_desplazadas: importe.default('0.00'),
    revalorizacion: importe,
    ajustes: importe,
    saldos_iniciales: importe,
    variacion: importe,
    /** 'partida': el saldo inicial de las cuentas nuevas es patrimonio de partida (secciones 4 y 5). */
    base: z.literal('partida').optional(),
  }),
});
export type DatosAnalisis = z.infer<typeof esquemaDatos>;

const texto = (max: number) => z.string().trim().min(1).max(max);

/** Objetivo propuesto por la IA para el mes siguiente, ya validado por la Edge Function. */
const propuesta = z.object({
  tipo: z.enum(['limite_categoria', 'ahorro_mensual']),
  /** Nombre de la categoría en la base (con él se busca su id); null en el ahorro. */
  categoria: z.string().min(1).max(100).nullable(),
  clave,
  importe: z.string().regex(/^\d{1,10}\.\d{2}$/),
});
export type PropuestaPlan = z.infer<typeof propuesta>;

const cambio = z.object({ categoria: z.string().min(1).max(100), texto: texto(400) });
export type FraseCambio = z.infer<typeof cambio>;

/** Versión 4: frases de «Qué cambió» en cada idioma y un solo plan. */
const contenidoV4 = z.object({
  version: z.literal(4),
  idiomas: z.object({
    es: z.object({ cambios: z.array(cambio).max(4) }),
    en: z.object({ cambios: z.array(cambio).max(4) }),
    ca: z.object({ cambios: z.array(cambio).max(4) }),
  }),
  plan: z.array(propuesta).max(3),
});

/**
 * Versiones 1 a 3 (texto libre: resumen, observaciones, recomendaciones). Ya no se muestran: se
 * siguen abriendo, sin frases ni plan y sin regenerarlas.
 */
const contenidoAntiguo = z.union([
  z.object({ version: z.literal(3), idiomas: z.object({ es: z.unknown(), en: z.unknown(), ca: z.unknown() }) }),
  z.object({ version: z.literal(2), resumen: z.string() }),
  z.object({ resumen: z.string(), destacados: z.array(z.unknown()) }),
]);

export interface ContenidoAnalisis {
  /** Frases de cada categoría que cambió, en el idioma de la interfaz. */
  cambios: Record<'es' | 'en' | 'ca', FraseCambio[]>;
  plan: PropuestaPlan[];
}

export const esquemaContenido = z.union([
  contenidoV4.transform(
    (c): ContenidoAnalisis => ({
      cambios: { es: c.idiomas.es.cambios, en: c.idiomas.en.cambios, ca: c.idiomas.ca.cambios },
      plan: c.plan,
    }),
  ),
  contenidoAntiguo.transform((): ContenidoAnalisis => ({ cambios: { es: [], en: [], ca: [] }, plan: [] })),
]);

export const ESTADOS = ['pendiente', 'generando', 'listo', 'error'] as const;
export type EstadoAnalisis = (typeof ESTADOS)[number];

export const esquemaFila = z.object({
  id: z.string(),
  mes: z.string().regex(/^\d{4}-\d{2}-01$/),
  // Un estado desconocido se trata como error: nunca se muestra contenido a medias.
  estado: z.enum(ESTADOS).catch('error'),
  mes_incompleto: z.boolean(),
  regeneraciones: z.number().int(),
  /** Intentos fallidos de generación (la Edge Function reintenta mientras sean < 3). */
  intentos: z.number().int().nonnegative(),
  generado_at: z.string().nullable(),
  /** Última vez que cambió la fila: sirve para detectar un «pendiente»/«generando» atascado. */
  updated_at: z.string(),
});
export type FilaAnalisis = z.infer<typeof esquemaFila>;
