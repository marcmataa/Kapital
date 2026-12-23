/**
 * Registro del service worker, búsqueda de versión nueva y recuperación tras un despliegue.
 *
 * - Busca versión nueva al abrir la app y cada vez que vuelve a primer plano.
 * - Cuando una versión nueva toma el control, recarga una vez; con un formulario a medias espera.
 * - Si falla un import dinámico (chunk de otra versión): actualiza el SW y recarga UNA vez por
 *   pestaña en VENTANA_REINTENTO_MS. Si vuelve a fallar, se queda la pantalla de error.
 * - «Recargar la página» repara: borra las cachés de la app (Cache Storage), reinstala el SW y
 *   recarga. Nunca toca localStorage (sesión de Supabase, tema, idioma) ni IndexedDB.
 */
import { hayFormularioAMedias, vigilarFormularios } from './formularios';

const URL_SW = '/sw.js';
const OPCIONES_SW: RegistrationOptions = { scope: '/', updateViaCache: 'none' };
const ENTRE_COMPROBACIONES_MS = 10_000;
const PLAZO_ACTUALIZAR_MS = 5_000;
const PLAZO_REPARAR_MS = 15_000;
const COMPROBAR_FORMULARIO_MS = 2_000;

export const CLAVE_REINTENTO = 'kapital:recarga-por-version';
export const VENTANA_REINTENTO_MS = 5 * 60_000;

type Recargar = () => void;
const recargarPagina: Recargar = () => window.location.reload();

let ultimaComprobacion = 0;
let recargando = false;
let esperaFormulario: ReturnType<typeof setInterval> | undefined;
let recuperando = false;
/** Un chunk falló y ya no quedaba recarga automática: se reintenta al volver a la app. */
let cargaSinResolver = false;

const hayServiceWorker = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

function nombreError(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

function conPlazo<T>(promesa: Promise<T>, ms: number): Promise<T | undefined> {
  let plazo: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promesa,
    new Promise<undefined>((resolver) => {
      plazo = setTimeout(() => resolver(undefined), ms);
    }),
  ]).finally(() => clearTimeout(plazo));
}

/** Registra el SW (solo en el build) y engancha las comprobaciones de versión. */
export function iniciarServiceWorker(): void {
  if (!hayServiceWorker()) return;
  vigilarFormularios();
  // La primera instalación no recarga: no había versión anterior en pantalla.
  const habiaVersion = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (habiaVersion) recargarCuandoSeaSeguro();
  });
  const registrar = () => {
    navigator.serviceWorker
      .register(urlDelSwActual(), OPCIONES_SW)
      .then(() => buscarVersionNueva())
      .catch((error: unknown) => console.warn('[sw] registro', nombreError(error)));
  };
  if (document.readyState === 'complete') registrar();
  else window.addEventListener('load', registrar, { once: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') alVolverALaApp();
  });
  // Un preload de Vite que falla (CSS o chunk de otra versión) también dispara la recuperación.
  window.addEventListener('vite:preloadError', () => void recuperarDeErrorDeCarga());
}

/**
 * Al volver a la app: busca versión nueva. Si un chunk falló y la recarga automática ya se gastó
 * (p. ej. el despliegue aún se propagaba), recarga una vez: en el iPhone volver a la PWA no navega
 * y sin esto se quedaría en la pantalla de error hasta cerrarla. Sin bucle: cada intento
 * necesita que el usuario salga y vuelva.
 */
export function alVolverALaApp(recargar: Recargar = recargarPagina): void {
  void buscarVersionNueva();
  if (cargaSinResolver) recargarCuandoSeaSeguro(recargar);
}

/**
 * Tras «Recargar la página» el SW queda registrado como /sw.js?reinstalar=…: se registra con esa
 * misma URL para no provocar otra instalación (y otra recarga) en la apertura siguiente.
 */
function urlDelSwActual(): string {
  const actual = navigator.serviceWorker.controller?.scriptURL;
  if (!actual) return URL_SW;
  const url = new URL(actual);
  return url.origin === window.location.origin && url.pathname === URL_SW ? `${url.pathname}${url.search}` : URL_SW;
}

/** Pide al navegador que compruebe sw.js (sin caché HTTP: updateViaCache 'none'). */
export async function buscarVersionNueva(): Promise<void> {
  if (!hayServiceWorker()) return;
  const ahora = Date.now();
  if (ahora - ultimaComprobacion < ENTRE_COMPROBACIONES_MS) return;
  ultimaComprobacion = ahora;
  try {
    const registro = await navigator.serviceWorker.getRegistration('/');
    if (!registro || registro.installing) return;
    await registro.update();
  } catch (error) {
    // Sin red o servidor caído: se volverá a intentar al volver a la app.
    console.warn('[sw] comprobación', nombreError(error));
  }
}

/** Recarga ya, o en cuanto no quede ningún formulario a medias en pantalla. */
export function recargarCuandoSeaSeguro(recargar: Recargar = recargarPagina): void {
  if (recargando) return;
  if (!hayFormularioAMedias()) {
    recargando = true;
    recargar();
    return;
  }
  if (esperaFormulario !== undefined) return;
  esperaFormulario = setInterval(() => {
    if (hayFormularioAMedias()) return;
    clearInterval(esperaFormulario);
    esperaFormulario = undefined;
    recargando = true;
    recargar();
  }, COMPROBAR_FORMULARIO_MS);
}

const PATRON_CARGA_MODULO =
  /dynamically imported module|importing a module script failed|failed to load module script|unable to preload css|chunkloaderror/i;

/** Error de un import dinámico (Chrome, Firefox, Safari) o de un preload de Vite. */
export function esErrorDeCargaDeModulo(error: unknown): boolean {
  if (error instanceof Error) return PATRON_CARGA_MODULO.test(`${error.name} ${error.message}`);
  return typeof error === 'string' && PATRON_CARGA_MODULO.test(error);
}

function leerReintento(almacen: Storage): number | null {
  try {
    return Number(almacen.getItem(CLAVE_REINTENTO) ?? 0);
  } catch {
    return null;
  }
}

interface OpcionesRecuperar {
  recargar?: Recargar;
  almacen?: Storage;
  ahora?: number;
}

/**
 * Chunk que no carga: actualiza el SW y recarga una sola vez. Devuelve false si no recarga
 * (ya se intentó hace poco, hay un formulario a medias o no se puede guardar la marca),
 * y entonces se queda la pantalla de error con «Recargar la página».
 */
export async function recuperarDeErrorDeCarga({
  recargar = recargarPagina,
  almacen = window.sessionStorage,
  ahora = Date.now(),
}: OpcionesRecuperar = {}): Promise<boolean> {
  if (recuperando) return true;
  const ultima = leerReintento(almacen);
  // Sin sessionStorage no se puede evitar un bucle: no se recarga sola.
  if (ultima === null) return false;
  if (ahora - ultima < VENTANA_REINTENTO_MS) {
    cargaSinResolver = true;
    return false;
  }
  if (hayFormularioAMedias()) return false;
  try {
    almacen.setItem(CLAVE_REINTENTO, String(ahora));
  } catch {
    return false;
  }
  recuperando = true;
  await conPlazo(actualizarServiceWorker(), PLAZO_ACTUALIZAR_MS);
  recargarCuandoSeaSeguro(recargar);
  return true;
}

async function actualizarServiceWorker(): Promise<void> {
  if (!hayServiceWorker()) return;
  try {
    const registro = await navigator.serviceWorker.getRegistration('/');
    if (!registro) return;
    await registro.update();
    await esperarActivacion(registro);
  } catch (error) {
    console.warn('[sw] actualizar', nombreError(error));
  }
}

function esperarActivacion(registro: ServiceWorkerRegistration): Promise<void> {
  const nuevo = registro.installing ?? registro.waiting;
  if (!nuevo) return Promise.resolve();
  return new Promise((resolver) => {
    const comprobar = () => {
      if (nuevo.state === 'activated' || nuevo.state === 'redundant') resolver();
    };
    nuevo.addEventListener('statechange', comprobar);
    comprobar();
  });
}

/**
 * «Recargar la página»: borra las cachés de la app, reinstala el SW y recarga.
 * unregister() no surte efecto con otra pestaña abierta; registrar el mismo sw.js con otra URL
 * (?reinstalar=…) sí fuerza una instalación nueva, que con skipWaiting toma el control en todas.
 * Borrar las cachés sin reinstalar dejaría el SW sin precache (rutas directas rotas offline).
 */
export async function repararYRecargar({ recargar = recargarPagina }: { recargar?: Recargar } = {}): Promise<void> {
  try {
    await conPlazo(reparar(), PLAZO_REPARAR_MS);
  } catch (error) {
    console.warn('[sw] reparar', nombreError(error));
  }
  recargando = true;
  recargar();
}

async function reparar(): Promise<void> {
  if (typeof caches !== 'undefined') {
    const nombres = await caches.keys();
    await Promise.all(nombres.map((nombre) => caches.delete(nombre)));
  }
  if (!hayServiceWorker()) return;
  // En desarrollo (o si nunca se instaló) no hay SW que reinstalar.
  if (!(await navigator.serviceWorker.getRegistration('/'))) return;
  const registro = await navigator.serviceWorker.register(`${URL_SW}?reinstalar=${Date.now()}`, OPCIONES_SW);
  await esperarActivacion(registro);
}

/** Solo para tests. */
export function reiniciarServiceWorkerParaTests(): void {
  ultimaComprobacion = 0;
  recargando = false;
  recuperando = false;
  cargaSinResolver = false;
  if (esperaFormulario !== undefined) clearInterval(esperaFormulario);
  esperaFormulario = undefined;
}
