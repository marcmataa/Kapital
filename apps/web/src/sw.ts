/// <reference lib="webworker" />
/**
 * Service worker de Kapital (vite-plugin-pwa, estrategia injectManifest).
 *
 * Por qué no generateSW + NavigationRoute: el SW precacheaba index.html y lo servía SIEMPRE
 * en las navegaciones. Si se instalaba mientras el despliegue se propagaba, guardaba un index
 * antiguo con assets nuevos: el index pedía chunks que ya no existían y la app se quedaba en
 * «Ha ocurrido un error inesperado», también al recargar.
 *
 * Ahora:
 * - index.html NO está en el precache. Las navegaciones van a la red primero (máx. ~3 s).
 * - La copia offline del index solo se guarda si es 200, HTML, sin redirección y pide
 *   exactamente assets de ESTE precache (misma versión). Si no coincide, no se guarda.
 * - El precache rechaza HTML en lugar de .js/.css (fallback SPA = 404 disfrazado).
 * - Un /assets/… que no está en el precache y llega como HTML se devuelve como 404.
 */
import { addPlugins, cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { registerRoute, type RouteHandlerCallbackOptions } from 'workbox-routing';
import {
  esHtmlEnLugarDeAsset,
  esRespuestaIndexGuardable,
  indexCoincideConPrecache,
  rutaDeEntrada,
} from './shared/pwa/versionIndex';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<string | { url: string; revision: string | null }>;
};

const CACHE_NAVEGACION = 'kapital-navegacion';
const CLAVE_INDEX = '/index.html';
const ESPERA_RED_MS = 3000;

const manifiesto = self.__WB_MANIFEST;
const rutasPrecache: ReadonlySet<string> = new Set(manifiesto.map(rutaDeEntrada));

// La versión nueva toma el control en cuanto se instala (en el iPhone casi nunca se cierran todas
// las pestañas). La página recarga sola al cambiar de controlador, salvo con un formulario a medias.
self.addEventListener('install', (evento) => {
  void self.skipWaiting();
  evento.waitUntil(guardarIndexDeRed());
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    (async () => {
      // Una copia de otra versión (de un SW anterior) no sirve: sus assets ya no están en el precache.
      if (!(await copiaOffline())) await (await caches.open(CACHE_NAVEGACION)).delete(CLAVE_INDEX);
      await self.clients.claim();
    })(),
  );
});

// El precache solo admite respuestas buenas. Este plugin sustituye al de Workbox por defecto
// (que solo miraba el estado), así que repite esa comprobación.
addPlugins([
  {
    cacheWillUpdate: async ({ request, response }) => {
      if (!response || response.status >= 400) return null;
      if (esHtmlEnLugarDeAsset(request.url, response)) return null;
      return response;
    },
  },
]);
cleanupOutdatedCaches();
precacheAndRoute(manifiesto);

// /assets/… fuera del precache (otra versión): a la red, y si el hosting devuelve el index, 404.
registerRoute(
  ({ url, request }) =>
    url.origin === self.location.origin && url.pathname.startsWith('/assets/') && request.mode !== 'navigate',
  async ({ request }) => {
    const respuesta = await fetch(request);
    if (esHtmlEnLugarDeAsset(request.url, respuesta)) {
      return new Response('Not Found', { status: 404, statusText: 'Not Found' });
    }
    return respuesta;
  },
);

registerRoute(({ request, url }) => request.mode === 'navigate' && url.origin === self.location.origin, navegar);

/** Red primero; la copia guardada solo si no hay red o tarda más de ESPERA_RED_MS. */
async function navegar({ request, event }: RouteHandlerCallbackOptions): Promise<Response> {
  const red = fetch(request);
  // Se guarda (o no) en segundo plano, también si la red llega después de servir la copia.
  const guardado = red.then(guardarSiEsDeEstaVersion).catch(() => undefined);
  event.waitUntil(guardado);

  let plazo: ReturnType<typeof setTimeout> | undefined;
  const espera = new Promise<'tarde'>((resolver) => {
    plazo = setTimeout(() => resolver('tarde'), ESPERA_RED_MS);
  });
  try {
    const primero = await Promise.race([red, espera]);
    if (primero !== 'tarde') return primero;
  } catch {
    // Sin red: copia offline.
  } finally {
    clearTimeout(plazo);
  }
  const copia = await copiaOffline();
  if (copia) return copia;
  // Sin copia válida: se sigue esperando a la red (si falla, el navegador muestra su error).
  return red;
}

async function guardarIndexDeRed(): Promise<void> {
  try {
    await guardarSiEsDeEstaVersion(await fetch('/', { cache: 'no-store', credentials: 'same-origin' }));
  } catch {
    // Sin red durante la instalación: la copia se guarda en la próxima navegación.
  }
}

async function guardarSiEsDeEstaVersion(respuesta: Response): Promise<void> {
  if (!esRespuestaIndexGuardable(respuesta)) return;
  // Clonar antes de que nadie lea el cuerpo (la respuesta también va al navegador).
  const paraGuardar = respuesta.clone();
  const html = await respuesta.clone().text();
  if (indexCoincideConPrecache(html, rutasPrecache)) {
    await (await caches.open(CACHE_NAVEGACION)).put(CLAVE_INDEX, paraGuardar);
    return;
  }
  // El servidor tiene otra versión: si es más nueva, que se instale su SW.
  await self.registration.update().catch(() => undefined);
}

async function copiaOffline(): Promise<Response | undefined> {
  const copia = await (await caches.open(CACHE_NAVEGACION)).match(CLAVE_INDEX);
  if (!copia) return undefined;
  return indexCoincideConPrecache(await copia.clone().text(), rutasPrecache) ? copia : undefined;
}
