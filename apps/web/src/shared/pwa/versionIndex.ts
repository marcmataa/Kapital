/**
 * Comprobaciones puras que comparten el service worker (src/sw.ts) y los tests.
 * Sin tipos del DOM ni del worker: solo Response y strings, que existen en los dos.
 */

/** Rutas /assets/… que un index.html pide en src= o href= (scripts, CSS, modulepreload). */
export function assetsDelIndex(html: string): string[] {
  const rutas = new Set<string>();
  for (const m of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
    const valor = m[1] ?? '';
    // Absolutas (/assets/x.js) o relativas (assets/x.js); nunca de otro origen.
    const ruta = valor.startsWith('/') ? valor : `/${valor}`;
    if (!ruta.startsWith('/assets/')) continue;
    rutas.add(ruta.split(/[?#]/)[0] ?? ruta);
  }
  return [...rutas];
}

/**
 * Un index es de la MISMA versión que el precache del SW si pide al menos un asset
 * y todos los que pide están en el precache. Así nunca se guarda un index que pide
 * chunks de otra versión (la causa del bloqueo tras un despliegue).
 */
export function indexCoincideConPrecache(html: string, rutasPrecache: ReadonlySet<string>): boolean {
  const assets = assetsDelIndex(html);
  return assets.length > 0 && assets.every((ruta) => rutasPrecache.has(ruta));
}

/** Entrada del manifiesto de Workbox → ruta absoluta sin parámetros («assets/a.js» → «/assets/a.js»). */
export function rutaDeEntrada(entrada: string | { url: string }): string {
  const url = typeof entrada === 'string' ? entrada : entrada.url;
  const ruta = url.startsWith('/') ? url : `/${url}`;
  return ruta.split(/[?#]/)[0] ?? ruta;
}

/** Solo una respuesta 200, HTML, del mismo origen y sin redirección vale como copia offline. */
export function esRespuestaIndexGuardable(respuesta: Response): boolean {
  if (respuesta.status !== 200 || respuesta.redirected) return false;
  if (respuesta.type === 'opaque' || respuesta.type === 'opaqueredirect' || respuesta.type === 'cors') return false;
  return (respuesta.headers.get('content-type') ?? '').toLowerCase().includes('text/html');
}

/** Un .js/.css que llega como HTML es el index servido por el fallback SPA: es un 404 disfrazado. */
export function esHtmlEnLugarDeAsset(url: string, respuesta: Response): boolean {
  const ruta = new URL(url, 'http://x').pathname;
  if (!/\.(?:m?js|css)$/i.test(ruta)) return false;
  return (respuesta.headers.get('content-type') ?? '').toLowerCase().includes('text/html');
}
