import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Provider } from 'react-redux';
import { api } from '@/app/api';
import { AuthContext } from '@/app/auth/contexto';
import { crearStore, store as storeApp } from '@/app/store';
import { sesionFalsa, valorAuth } from '@/test/render';

/** Canal de Realtime falso: guarda los filtros y callbacks para dispararlos desde el test. */
const realtime = vi.hoisted(() => ({
  nombres: [] as string[],
  filtros: [] as { event: string; schema: string; table: string; filter?: string }[],
  manejadores: [] as (() => void)[],
  alCambiarEstado: undefined as ((estado: string) => void) | undefined,
  quitados: 0,
}));

vi.mock('@/shared/lib/supabase', () => {
  const canal = {
    on(_tipo: string, filtro: (typeof realtime.filtros)[number], cb: () => void) {
      realtime.filtros.push(filtro);
      realtime.manejadores.push(cb);
      return canal;
    },
    subscribe(cb: (estado: string) => void) {
      realtime.alCambiarEstado = cb;
      return canal;
    },
  };
  return {
    supabase: {
      channel: (nombre: string) => {
        realtime.nombres.push(nombre);
        return canal;
      },
      removeChannel: () => {
        realtime.quitados += 1;
        return Promise.resolve('ok');
      },
    },
  };
});

// Importado después del mock.
const { useSincronizacion, ESPERA_SINCRONIZACION_MS } = await import('./useSincronizacion');

const USUARIO = '00000000-0000-0000-0000-0000000000aa';

/** Endpoints de prueba: uno depende de los movimientos y otro no. */
const llamadas = { movimientos: 0, perfil: 0 };
const pruebaApi = api.injectEndpoints({
  endpoints: (b) => ({
    pruebaMovimientos: b.query<number, void>({
      queryFn: () => ({ data: ++llamadas.movimientos }),
      providesTags: ['Movimientos'],
    }),
    pruebaPerfil: b.query<number, void>({
      queryFn: () => ({ data: ++llamadas.perfil }),
      providesTags: ['Perfil'],
    }),
  }),
});

function Pantalla() {
  useSincronizacion();
  const mov = pruebaApi.endpoints.pruebaMovimientos.useQuery();
  const perfil = pruebaApi.endpoints.pruebaPerfil.useQuery();
  return (
    <>
      <output data-testid="movimientos">{mov.data}</output>
      <output data-testid="perfil">{perfil.data}</output>
    </>
  );
}

function pintar(store = crearStore()) {
  return render(
    <Provider store={store}>
      <AuthContext value={valorAuth(sesionFalsa(USUARIO))}>
        <Pantalla />
      </AuthContext>
    </Provider>,
  );
}

const valor = (id: string) => screen.getByTestId(id).textContent;

/** Simula un movimiento que entra por el atajo: Realtime avisa y pasa la espera. */
async function llegaMovimiento(evento = 0) {
  act(() => realtime.manejadores[evento]?.());
  await act(() => vi.advanceTimersByTimeAsync(ESPERA_SINCRONIZACION_MS));
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  realtime.nombres = [];
  realtime.filtros = [];
  realtime.manejadores = [];
  realtime.alCambiarEstado = undefined;
  realtime.quitados = 0;
  llamadas.movimientos = 0;
  llamadas.perfil = 0;
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useSincronizacion', () => {
  it('escucha solo INSERT y UPDATE de movimientos del propio usuario (nunca DELETE)', async () => {
    pintar();
    await waitFor(() => expect(valor('movimientos')).toBe('1'));
    expect(realtime.nombres).toEqual([`movimientos-${USUARIO}`]);
    expect(realtime.filtros).toEqual([
      { event: 'INSERT', schema: 'public', table: 'movimientos', filter: `user_id=eq.${USUARIO}` },
      { event: 'UPDATE', schema: 'public', table: 'movimientos', filter: `user_id=eq.${USUARIO}` },
    ]);
  });

  it('un movimiento que llega de fuera refresca los datos que dependen de los movimientos, sin recargar', async () => {
    pintar();
    await waitFor(() => expect(valor('movimientos')).toBe('1'));
    await llegaMovimiento();
    await waitFor(() => expect(valor('movimientos')).toBe('2'));
    // Lo que no depende de los movimientos no se vuelve a pedir.
    expect(valor('perfil')).toBe('1');
  });

  it('una edición hecha en otro dispositivo (UPDATE) también refresca', async () => {
    pintar();
    await waitFor(() => expect(valor('movimientos')).toBe('1'));
    await llegaMovimiento(1);
    await waitFor(() => expect(valor('movimientos')).toBe('2'));
  });

  it('varios avisos seguidos se juntan en un solo refresco', async () => {
    pintar();
    await waitFor(() => expect(valor('movimientos')).toBe('1'));
    act(() => {
      realtime.manejadores[0]?.();
      realtime.manejadores[0]?.();
      realtime.manejadores[1]?.();
    });
    await act(() => vi.advanceTimersByTimeAsync(ESPERA_SINCRONIZACION_MS));
    await waitFor(() => expect(valor('movimientos')).toBe('2'));
    await act(() => vi.advanceTimersByTimeAsync(ESPERA_SINCRONIZACION_MS * 2));
    expect(llamadas.movimientos).toBe(2);
  });

  it('la primera conexión no refresca; una reconexión sí (por lo que entró mientras estaba caído)', async () => {
    pintar();
    await waitFor(() => expect(valor('movimientos')).toBe('1'));
    act(() => realtime.alCambiarEstado?.('SUBSCRIBED'));
    await act(() => vi.advanceTimersByTimeAsync(ESPERA_SINCRONIZACION_MS * 2));
    expect(llamadas.movimientos).toBe(1);

    act(() => realtime.alCambiarEstado?.('CHANNEL_ERROR'));
    act(() => realtime.alCambiarEstado?.('SUBSCRIBED'));
    await act(() => vi.advanceTimersByTimeAsync(ESPERA_SINCRONIZACION_MS));
    await waitFor(() => expect(valor('movimientos')).toBe('2'));
  });

  it('al volver a la app (p. ej. desde Atajos en el iPhone) se refresca lo visible', async () => {
    // setupListeners (store.ts) solo engancha el foco al store de la app, el primero que se crea.
    storeApp.dispatch(api.util.resetApiState());
    pintar(storeApp);
    await waitFor(() => expect(valor('movimientos')).toBe('1'));
    // jsdom dice 'prerender'; en el teléfono la PWA pasa a 'hidden' al ir a Atajos y vuelve a 'visible'.
    let visibilidad: DocumentVisibilityState = 'hidden';
    const espia = vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibilidad);
    try {
      act(() => {
        document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
      });
      visibilidad = 'visible';
      act(() => {
        document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
      });
      await waitFor(() => expect(valor('movimientos')).toBe('2'));
      expect(valor('perfil')).toBe('2');
    } finally {
      espia.mockRestore();
    }
  });

  it('al salir de la app cierra el canal y no deja refrescos pendientes', async () => {
    const { unmount } = pintar();
    await waitFor(() => expect(valor('movimientos')).toBe('1'));
    act(() => realtime.manejadores[0]?.());
    unmount();
    expect(realtime.quitados).toBe(1);
    await act(() => vi.advanceTimersByTimeAsync(ESPERA_SINCRONIZACION_MS * 2));
    expect(llamadas.movimientos).toBe(1);
  });
});
