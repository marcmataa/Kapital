import { describe, expect, it } from 'vitest';
import {
  assetsDelIndex,
  esHtmlEnLugarDeAsset,
  esRespuestaIndexGuardable,
  indexCoincideConPrecache,
  rutaDeEntrada,
} from './versionIndex';

const INDEX_A = `<!doctype html><html><head>
<link rel="icon" href="/favicon.ico" />
<script type="module" crossorigin src="/assets/index-AAA.js"></script>
<link rel="modulepreload" crossorigin href="/assets/react-R1.js">
<link rel="stylesheet" crossorigin href="/assets/index-CSSA.css">
<link rel="manifest" href="/manifest.webmanifest">
</head><body><div id="root"></div></body></html>`;

const precacheA = new Set(['/assets/index-AAA.js', '/assets/react-R1.js', '/assets/index-CSSA.css', '/favicon.ico']);
const precacheB = new Set(['/assets/index-BBB.js', '/assets/react-R1.js', '/assets/index-CSSB.css', '/favicon.ico']);

const html = (cuerpo: string, init: ResponseInit = {}) =>
  new Response(cuerpo, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' }, ...init });

describe('assetsDelIndex', () => {
  it('devuelve solo los /assets/ que pide el index (script, modulepreload y CSS)', () => {
    expect(assetsDelIndex(INDEX_A).sort()).toEqual(['/assets/index-AAA.js', '/assets/index-CSSA.css', '/assets/react-R1.js']);
  });

  it('acepta rutas relativas y quita parámetros', () => {
    expect(assetsDelIndex('<script src="assets/a.js?v=1"></script>')).toEqual(['/assets/a.js']);
  });
});

describe('indexCoincideConPrecache', () => {
  it('el index de la misma versión coincide', () => {
    expect(indexCoincideConPrecache(INDEX_A, precacheA)).toBe(true);
  });

  it('el index de otra versión NO coincide (la causa del bloqueo tras un despliegue)', () => {
    expect(indexCoincideConPrecache(INDEX_A, precacheB)).toBe(false);
  });

  it('un HTML sin assets (página de error, portal cautivo) no coincide', () => {
    expect(indexCoincideConPrecache('<html><body>Error</body></html>', precacheA)).toBe(false);
  });
});

describe('rutaDeEntrada', () => {
  it('normaliza las entradas del manifiesto de Workbox', () => {
    expect(rutaDeEntrada({ url: 'assets/a.js' })).toBe('/assets/a.js');
    expect(rutaDeEntrada('favicon.ico?__WB_REVISION__=1')).toBe('/favicon.ico');
  });
});

describe('esRespuestaIndexGuardable', () => {
  it('acepta un 200 HTML', () => {
    expect(esRespuestaIndexGuardable(html(INDEX_A))).toBe(true);
  });

  it('rechaza estados distintos de 200', () => {
    expect(esRespuestaIndexGuardable(html('no', { status: 404 }))).toBe(false);
    expect(esRespuestaIndexGuardable(html('no', { status: 500 }))).toBe(false);
  });

  it('rechaza lo que no es HTML', () => {
    expect(esRespuestaIndexGuardable(new Response('{}', { headers: { 'Content-Type': 'application/json' } }))).toBe(false);
  });

  it('rechaza una respuesta redirigida', () => {
    const redirigida = html(INDEX_A);
    Object.defineProperty(redirigida, 'redirected', { value: true });
    expect(esRespuestaIndexGuardable(redirigida)).toBe(false);
  });
});

describe('esHtmlEnLugarDeAsset', () => {
  it('detecta el index servido en lugar de un chunk o un CSS', () => {
    expect(esHtmlEnLugarDeAsset('https://x/assets/a.js', html(INDEX_A))).toBe(true);
    expect(esHtmlEnLugarDeAsset('https://x/assets/a.css', html(INDEX_A))).toBe(true);
  });

  it('no marca un JS de verdad ni un HTML pedido como HTML', () => {
    const js = new Response('export {}', { headers: { 'Content-Type': 'text/javascript' } });
    expect(esHtmlEnLugarDeAsset('https://x/assets/a.js', js)).toBe(false);
    expect(esHtmlEnLugarDeAsset('https://x/', html(INDEX_A))).toBe(false);
  });
});
