import { api, aErrorApi, ejecutar, type ErrorApi } from '@/app/api';
import type { Idioma } from '@/shared/i18n';
import { supabase } from '@/shared/lib/supabase';
import type { Database } from '@db/database.types';

/*
 * Datos de Configuración. Las listas de cuentas, categorías y objetivos vienen de
 * `shared/api/catalogos.ts`; aquí solo están las escrituras propias de esta pantalla y los
 * tokens del atajo.
 *
 * El token en claro NUNCA pasa por aquí: se crea con `crearToken` (api/tokens.ts), que llama a
 * Supabase directamente para que el valor no quede en la caché de RTK Query.
 */

type TipoCategoria = Database['public']['Enums']['tipo_categoria'];

/** Fila de tokens_api SIN `token_hash` (nunca se pide). */
export interface TokenApi {
  id: string;
  nombre: string;
  revocado: boolean;
  ultimo_uso: string | null;
  created_at: string;
}

/** Columnas que se piden de tokens_api. `token_hash` no está a propósito. */
export const COLUMNAS_TOKENS = 'id, nombre, revocado, ultimo_uso, created_at';

export interface NuevoBanco {
  entidad: string | null;
  nombre: string;
  color: string | null;
  /** Saldo normalizado ('1258.50', '0.00'), salida de `parsearImporte`. */
  saldo: string;
  /** Fecha de partida ('aaaa-mm-dd', no futura); null = hoy. */
  fechaInicial?: string | null;
}

/** Gasto neto medio mensual de una categoría (`media_gasto_categoria`). */
export interface MediaCategoria {
  /** 'd.dddd…' sin redondear, o null si aún no hay meses completos. */
  media: string | null;
  meses: number;
}

export interface NuevaCategoria {
  nombre: string;
  tipo: TipoCategoria;
  color: string;
  icono: string | null;
  orden: number;
}

export interface CambiosCategoria {
  nombre?: string;
  /** Solo se puede quitar (la base rechaza asignarla): al renombrar, el nombre del usuario manda. */
  clave?: null;
  color?: string;
  icono?: string | null;
  archivada?: boolean;
}

type Resultado<T> = { data: T } | { error: ErrorApi };

async function sinDatos(consulta: PromiseLike<{ error: unknown }>): Promise<Resultado<null>> {
  try {
    const { error } = await consulta;
    return error ? { error: aErrorApi(error) } : { data: null };
  } catch (e) {
    return { error: aErrorApi(e) };
  }
}

/**
 * Cambia la cuenta principal con `hacer_principal`: desmarca la anterior y marca la nueva en una
 * sola transacción en la base (sin carreras ni estados intermedios sin principal).
 * 22023 si la cuenta no es uno de tus bancos abiertos.
 */
export function cambiarPrincipal(cuentaId: string): Promise<Resultado<null>> {
  return sinDatos(supabase.rpc('hacer_principal', { p_cuenta: cuentaId }));
}

export const configuracionApi = api.injectEndpoints({
  endpoints: (b) => ({
    /** Guarda el idioma en el perfil (el cambio en la interfaz lo hace `setIdioma`). */
    configActualizarIdioma: b.mutation<null, { userId: string; idioma: Idioma }>({
      queryFn: ({ userId, idioma }) => sinDatos(supabase.from('perfiles').update({ idioma }).eq('user_id', userId)),
      invalidatesTags: ['Perfil'],
    }),

    /**
     * Alta de banco con su saldo en la fecha de partida (hoy si no se indica). 23514: límite de 5;
     * 23505: nombre repetido; 22023: saldo no válido; 22007: fecha futura. `p_fecha_inicial` solo
     * se envía si hay fecha (migración 20261024000001).
     */
    configCrearBanco: b.mutation<string, NuevoBanco>({
      queryFn: (banco) =>
        ejecutar(
          supabase.rpc('crear_banco', {
            p_entidad: banco.entidad,
            p_nombre: banco.nombre,
            p_color: banco.color,
            p_saldo: banco.saldo,
            ...(banco.fechaInicial ? { p_fecha_inicial: banco.fechaInicial } : {}),
          }),
        ),
      invalidatesTags: ['Cuentas', 'Resumen'],
    }),

    configHacerPrincipal: b.mutation<null, string>({
      queryFn: (cuentaId) => cambiarPrincipal(cuentaId),
      invalidatesTags: ['Cuentas'],
    }),

    /**
     * Cierra un banco con fecha `fecha` (hoy). La base comprueba que vale 0 ese día y que no tiene
     * movimientos posteriores (23514). Deja de ser principal para que `crear_banco` pueda marcar
     * el siguiente.
     */
    configCerrarBanco: b.mutation<null, { id: string; fecha: string }>({
      queryFn: ({ id, fecha }) =>
        sinDatos(supabase.from('cuentas').update({ fecha_cierre: fecha, es_principal: false }).eq('id', id)),
      invalidatesTags: ['Cuentas', 'Resumen'],
    }),

    /**
     * Cierra hoy un banco con saldo: traspasa su valor a `destino` y lo cierra en una sola
     * transacción (`cerrar_banco`; si algo falla, no se aplica nada). 22023: destino no válido;
     * 23514: es el principal y hay otros bancos abiertos.
     */
    configCerrarBancoConTraspaso: b.mutation<null, { id: string; destino: string; concepto: string }>({
      queryFn: ({ id, destino, concepto }) =>
        sinDatos(supabase.rpc('cerrar_banco', { p_cuenta: id, p_destino: destino, p_concepto: concepto })),
      invalidatesTags: ['Cuentas', 'Resumen', 'Movimientos'],
    }),

    /**
     * Reabre un banco cerrado (la misma cuenta, con su historial). 23514: ya hay 5 bancos
     * abiertos; 23505: hay otra cuenta abierta con el mismo nombre.
     */
    configReabrirBanco: b.mutation<null, string>({
      queryFn: (id) => sinDatos(supabase.from('cuentas').update({ fecha_cierre: null }).eq('id', id)),
      invalidatesTags: ['Cuentas', 'Resumen'],
    }),

    /** 23505 si ya existe una categoría con ese nombre. */
    configCrearCategoria: b.mutation<null, NuevaCategoria>({
      queryFn: (c) =>
        sinDatos(
          supabase.from('categorias').insert({ nombre: c.nombre, tipo: c.tipo, color: c.color, icono: c.icono, orden: c.orden }),
        ),
      invalidatesTags: ['Categorias'],
    }),

    configActualizarCategoria: b.mutation<null, { id: string; cambios: CambiosCategoria }>({
      queryFn: ({ id, cambios }) => sinDatos(supabase.from('categorias').update(cambios).eq('id', id)),
      invalidatesTags: ['Categorias', 'Resumen'],
    }),

    /** Nuevo `orden` para varias categorías (solo las que cambian). */
    configReordenarCategorias: b.mutation<null, { id: string; orden: number }[]>({
      queryFn: async (cambios) => {
        const resultados = await Promise.all(
          cambios.map(({ id, orden }) => sinDatos(supabase.from('categorias').update({ orden }).eq('id', id))),
        );
        return resultados.find((r) => 'error' in r) ?? { data: null };
      },
      invalidatesTags: ['Categorias'],
    }),

    /** Media mensual de una categoría con meses completos (el mes en curso no entra). */
    configMediaCategoria: b.query<MediaCategoria | null, string>({
      queryFn: async (categoriaId) => {
        try {
          const { data, error } = await supabase
            .rpc('media_gasto_categoria', { p_categoria: categoriaId, p_meses: 3 })
            .select('media::text, meses');
          if (error) return { error: aErrorApi(error) };
          const fila = (data as unknown as MediaCategoria[] | null)?.[0];
          return { data: fila ?? null };
        } catch (e) {
          return { error: aErrorApi(e) };
        }
      },
      providesTags: ['Movimientos', 'Categorias'],
    }),

    configListarTokens: b.query<TokenApi[], void>({
      queryFn: () =>
        ejecutar(supabase.from('tokens_api').select(COLUMNAS_TOKENS).order('created_at', { ascending: false })),
      providesTags: ['Tokens'],
    }),

    /** authenticated solo puede actualizar `revocado` y `nombre`. */
    configRevocarToken: b.mutation<null, string>({
      queryFn: (id) => sinDatos(supabase.from('tokens_api').update({ revocado: true }).eq('id', id)),
      invalidatesTags: ['Tokens'],
    }),
  }),
});

export const {
  useConfigActualizarIdiomaMutation,
  useConfigCrearBancoMutation,
  useConfigHacerPrincipalMutation,
  useConfigCerrarBancoMutation,
  useConfigCerrarBancoConTraspasoMutation,
  useConfigReabrirBancoMutation,
  useConfigCrearCategoriaMutation,
  useConfigActualizarCategoriaMutation,
  useConfigReordenarCategoriasMutation,
  useConfigMediaCategoriaQuery,
  useConfigListarTokensQuery,
  useConfigRevocarTokenMutation,
} = configuracionApi;
