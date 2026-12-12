import { useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { api, TAGS_MOVIMIENTO } from '@/app/api';
import { useUsuario } from '@/app/auth';
import { supabase } from '@/shared/lib/supabase';

/** Espera tras un cambio antes de refrescar: varios cambios seguidos se juntan en un refresco. */
export const ESPERA_SINCRONIZACION_MS = 400;

/**
 * Mantiene los datos al día cuando un movimiento entra desde fuera de la app (el atajo del
 * iPhone llama a `registrar_movimiento`) o desde otro dispositivo, sin recargar la página.
 *
 * Dos mecanismos que se complementan:
 * 1. Supabase Realtime (este hook): con la app abierta y visible, cada INSERT o UPDATE en
 *    `movimientos` del usuario invalida los datos que dependen de los movimientos
 *    (`TAGS_MOVIMIENTO`) y RTK Query vuelve a pedir solo las consultas que hay en pantalla.
 *    La tabla está en la publicación `supabase_realtime` (migración 20261212000000) y Realtime
 *    aplica RLS: solo llegan las filas del propio usuario. DELETE no se escucha a propósito:
 *    Realtime no puede aplicar RLS a los borrados.
 * 2. refetchOnFocus / refetchOnReconnect (api.ts): en el iPhone, al ir a Atajos la PWA pasa a
 *    segundo plano y el websocket se duerme, así que el evento se pierde; al volver a la app se
 *    refresca todo lo visible. También cubre los borrados hechos en otro dispositivo.
 *
 * Si el canal se reconecta (red caída, app suspendida), se refresca una vez por si entró algo
 * mientras estaba desconectado. La primera conexión no refresca: los datos se acaban de pedir.
 */
export function useSincronizacion(): void {
  const dispatch = useDispatch();
  const { id: userId } = useUsuario();

  useEffect(() => {
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    let conectadoAntes = false;

    const refrescar = () => {
      clearTimeout(temporizador);
      temporizador = setTimeout(() => {
        dispatch(api.util.invalidateTags([...TAGS_MOVIMIENTO]));
      }, ESPERA_SINCRONIZACION_MS);
    };

    // El filtro por user_id es una defensa extra: RLS ya impide recibir filas de otro usuario.
    const filtro = `user_id=eq.${userId}`;
    const canal = supabase
      .channel(`movimientos-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'movimientos', filter: filtro }, refrescar)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'movimientos', filter: filtro }, refrescar)
      .subscribe((estado) => {
        if (estado !== 'SUBSCRIBED') return;
        if (conectadoAntes) refrescar();
        conectadoAntes = true;
      });

    return () => {
      clearTimeout(temporizador);
      void supabase.removeChannel(canal);
    };
  }, [dispatch, userId]);
}
