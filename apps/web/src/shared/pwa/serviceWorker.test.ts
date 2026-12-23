import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reiniciarFormulariosParaTests, vigilarFormularios, hayFormularioAMedias } from './formularios';
import {
  CLAVE_REINTENTO,
  VENTANA_REINTENTO_MS,
  alVolverALaApp,
  esErrorDeCargaDeModulo,
  recargarCuandoSeaSeguro,
  recuperarDeErrorDeCarga,
  reiniciarServiceWorkerParaTests,
  repararYRecargar,
} from './serviceWorker';

beforeEach(() => {
  reiniciarServiceWorkerParaTests();
  reiniciarFormulariosParaTests();
  sessionStorage.clear();
  localStorage.clear();
  document.body.innerHTML = '';
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('esErrorDeCargaDeModulo', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://x/assets/a.js', // Chrome
    'error loading dynamically imported module: https://x/assets/a.js', // Firefox
    'Importing a module script failed.', // Safari
    'Unable to preload CSS for /assets/a.css', // Vite
  ])('reconoce «%s»', (mensaje) => {
    expect(esErrorDeCargaDeModulo(new TypeError(mensaje))).toBe(true);
  });

  it('no confunde otros errores', () => {
    expect(esErrorDeCargaDeModulo(new TypeError("Cannot read properties of undefined (reading 'x')"))).toBe(false);
    expect(esErrorDeCargaDeModulo(undefined)).toBe(false);
  });
});

describe('formularios a medias', () => {
  it('un formulario en el que se ha escrito cuenta hasta que sale de la pantalla', () => {
    vigilarFormularios();
    document.body.innerHTML = '<form><input name="importe" /></form>';
    expect(hayFormularioAMedias()).toBe(false);
    document.querySelector('input')?.dispatchEvent(new Event('input', { bubbles: true }));
    expect(hayFormularioAMedias()).toBe(true);
    document.body.innerHTML = '';
    expect(hayFormularioAMedias()).toBe(false);
  });
});

describe('recargarCuandoSeaSeguro', () => {
  it('sin formularios a medias recarga una sola vez', () => {
    const recargar = vi.fn();
    recargarCuandoSeaSeguro(recargar);
    recargarCuandoSeaSeguro(recargar);
    expect(recargar).toHaveBeenCalledTimes(1);
  });

  it('con un formulario a medias espera a que desaparezca', () => {
    vi.useFakeTimers();
    vigilarFormularios();
    document.body.innerHTML = '<form><input /></form>';
    document.querySelector('input')?.dispatchEvent(new Event('input', { bubbles: true }));
    const recargar = vi.fn();
    recargarCuandoSeaSeguro(recargar);
    vi.advanceTimersByTime(10_000);
    expect(recargar).not.toHaveBeenCalled();
    document.body.innerHTML = '';
    vi.advanceTimersByTime(2_000);
    expect(recargar).toHaveBeenCalledTimes(1);
  });
});

describe('recuperarDeErrorDeCarga', () => {
  it('recarga una vez y no vuelve a recargar dentro de la ventana (sin bucles)', async () => {
    const recargar = vi.fn();
    const ahora = 1_000_000_000;
    expect(await recuperarDeErrorDeCarga({ recargar, ahora })).toBe(true);
    expect(recargar).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(CLAVE_REINTENTO)).toBe(String(ahora));

    // Tras la recarga (módulo nuevo), el mismo fallo ya no recarga: se queda la pantalla de error.
    reiniciarServiceWorkerParaTests();
    expect(await recuperarDeErrorDeCarga({ recargar, ahora: ahora + 1_000 })).toBe(false);
    expect(recargar).toHaveBeenCalledTimes(1);
  });

  it('con la recarga gastada, volver a la app reintenta una vez (y no recarga si no hubo fallo)', async () => {
    const recargar = vi.fn();
    alVolverALaApp(recargar);
    expect(recargar).not.toHaveBeenCalled();

    sessionStorage.setItem(CLAVE_REINTENTO, '1000');
    expect(await recuperarDeErrorDeCarga({ recargar, ahora: 2000 })).toBe(false);
    expect(recargar).not.toHaveBeenCalled();
    alVolverALaApp(recargar);
    expect(recargar).toHaveBeenCalledTimes(1);
  });

  it('pasada la ventana se permite otra recuperación (otro despliegue)', async () => {
    const recargar = vi.fn();
    sessionStorage.setItem(CLAVE_REINTENTO, '1000');
    expect(await recuperarDeErrorDeCarga({ recargar, ahora: 1000 + VENTANA_REINTENTO_MS + 1 })).toBe(true);
    expect(recargar).toHaveBeenCalledTimes(1);
  });

  it('con un formulario a medias no recarga', async () => {
    vigilarFormularios();
    document.body.innerHTML = '<form><input /></form>';
    document.querySelector('input')?.dispatchEvent(new Event('input', { bubbles: true }));
    const recargar = vi.fn();
    expect(await recuperarDeErrorDeCarga({ recargar })).toBe(false);
    expect(recargar).not.toHaveBeenCalled();
  });

  it('si sessionStorage no funciona no recarga (no puede evitar un bucle)', async () => {
    const almacen = {
      getItem: () => {
        throw new Error('bloqueado');
      },
    } as unknown as Storage;
    const recargar = vi.fn();
    expect(await recuperarDeErrorDeCarga({ recargar, almacen })).toBe(false);
    expect(recargar).not.toHaveBeenCalled();
  });
});

describe('repararYRecargar («Recargar la página»)', () => {
  function instalarFalsos({ hayRegistro }: { hayRegistro: boolean }) {
    const borradas: string[] = [];
    vi.stubGlobal('caches', {
      keys: vi.fn(async () => ['workbox-precache-v2-http://x/', 'kapital-navegacion']),
      delete: vi.fn(async (nombre: string) => {
        borradas.push(nombre);
        return true;
      }),
    });
    const nuevo = Object.assign(new EventTarget(), { state: 'installing' as ServiceWorkerState });
    const register = vi.fn(async (_url: string, _opciones?: RegistrationOptions) => {
      setTimeout(() => {
        nuevo.state = 'activated';
        nuevo.dispatchEvent(new Event('statechange'));
      }, 0);
      return { installing: nuevo, waiting: null } as unknown as ServiceWorkerRegistration;
    });
    const serviceWorker = {
      controller: null,
      getRegistration: vi.fn(async () => (hayRegistro ? ({} as ServiceWorkerRegistration) : undefined)),
      register,
    };
    Object.defineProperty(navigator, 'serviceWorker', { value: serviceWorker, configurable: true });
    return { borradas, register };
  }

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  it('borra las cachés de la app, reinstala el SW con otra URL y recarga, sin tocar la sesión', async () => {
    localStorage.setItem('sb-proyecto-auth-token', 'sesion');
    localStorage.setItem('kapital:tema', 'oscuro');
    const { borradas, register } = instalarFalsos({ hayRegistro: true });
    const recargar = vi.fn();

    await repararYRecargar({ recargar });

    expect(borradas.sort()).toEqual(['kapital-navegacion', 'workbox-precache-v2-http://x/']);
    expect(register).toHaveBeenCalledTimes(1);
    expect(register.mock.calls[0]?.[0]).toMatch(/^\/sw\.js\?reinstalar=\d+$/);
    expect(recargar).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('sb-proyecto-auth-token')).toBe('sesion');
    expect(localStorage.getItem('kapital:tema')).toBe('oscuro');
  });

  it('sin SW instalado (desarrollo) solo borra cachés y recarga', async () => {
    const { register } = instalarFalsos({ hayRegistro: false });
    const recargar = vi.fn();
    await repararYRecargar({ recargar });
    expect(register).not.toHaveBeenCalled();
    expect(recargar).toHaveBeenCalledTimes(1);
  });
});
