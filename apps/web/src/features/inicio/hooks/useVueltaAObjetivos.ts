import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ID_OBJETIVOS } from '../components/TarjetaObjetivos';

/** Sin cambios (de alto o de scroll ajeno) durante este tiempo, se da por estable. */
export const MS_ESTABLE = 300;
/** Como poco se vigila este tiempo: la restauración del navegador llega ~160 ms tras el popstate (más con la CPU lenta). */
export const MS_MINIMO = 1200;
/** Pasado este tiempo ya no se reajusta (aunque el layout siga cambiando). */
export const MS_MAXIMO = 3000;

/**
 * Modo de restauración del scroll de la entrada ACTUAL del historial. Ojo: `history.scrollRestoration`
 * es de cada entrada, no global. Para que al volver a Inicio el navegador no ponga por su cuenta el
 * scroll que había al pulsar «Ver todos» (~160 ms después del popstate, pisando la colocación de la
 * sección), la entrada de Inicio tiene que estar en 'manual' ANTES de irse: lo hace el enlace.
 */
export function restauracionScroll(modo: ScrollRestoration): void {
  if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) window.history.scrollRestoration = modo;
}

/**
 * Vuelta a la sección de Objetivos de Inicio (`#objetivos`), una vez por entrada del historial:
 * 1. Con `listo` (los datos de lo de encima ya están), coloca la sección arriba (scrollIntoView;
 *    su scroll-margin deja el hueco de la cabecera fija).
 * 2. La vuelve a colocar si el alto de la página cambia (gráfico, logos, fuentes…) o si algo que no
 *    es el usuario mueve el scroll (una restauración tardía del navegador), hasta que pasan
 *    MS_ESTABLE ms sin cambios (y al menos MS_MINIMO; como mucho MS_MAXIMO).
 * 3. Si el usuario hace scroll, toca o pulsa una tecla, deja de reajustar (no se pelea con él).
 * 4. Al terminar, quita `#objetivos` de la URL (replace, con el mismo ?mes= y el mismo state): así
 *    «Recargar» y F5 no vuelven a saltar; la siguiente ida lo vuelve a poner. Y la entrada vuelve a
 *    restaurar el scroll como siempre ('auto').
 */
export function useVueltaAObjetivos(listo: boolean): void {
  const { hash, key, pathname, search, state } = useLocation();
  const navigate = useNavigate();
  const activo = hash === `#${ID_OBJETIVOS}`;
  const hechoEn = useRef<string | null>(null);
  const destino = useRef({ pathname, search, state });
  useEffect(() => {
    destino.current = { pathname, search, state };
  }, [pathname, search, state]);

  // Entrada directa o recarga con #objetivos: que el navegador tampoco restaure mientras se coloca.
  useEffect(() => {
    if (activo) restauracionScroll('manual');
  }, [activo]);

  useEffect(() => {
    if (!activo || !listo || hechoEn.current === key) return;
    hechoEn.current = key;
    const seccion = document.getElementById(ID_OBJETIVOS);
    if (!seccion) return;
    const contenedor = seccion.closest('main') ?? document.body;

    let terminado = false;
    let completado = false;
    let primeraObservacion = true;
    let propio = -1;
    const inicio = performance.now();
    let ultimoCambio = inicio;

    const colocar = () => {
      seccion.scrollIntoView({ block: 'start' });
      propio = window.scrollY;
    };
    const quitarHash = () => {
      completado = true;
      restauracionScroll('auto');
      const { pathname: p, search: s } = destino.current;
      void navigate(`${p}${s}`, { replace: true, state: destino.current.state as unknown });
    };
    const terminar = () => {
      if (terminado) return;
      terminado = true;
      observador?.disconnect();
      window.clearInterval(reloj);
      window.removeEventListener('scroll', alDesplazar);
      for (const evento of EVENTOS_USUARIO) window.removeEventListener(evento, porUsuario);
    };
    // El usuario manda: en cuanto mueve la página, se deja de reajustar.
    const porUsuario = () => {
      terminar();
      quitarHash();
    };
    // Scroll que no es nuestro ni del usuario (restauración del navegador, ancla…): se recoloca.
    const alDesplazar = () => {
      if (terminado || Math.abs(window.scrollY - propio) <= 1) return;
      ultimoCambio = performance.now();
      colocar();
    };

    const observador =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            if (terminado) return;
            // La primera llamada es la del propio observe(): no es un cambio.
            if (primeraObservacion) {
              primeraObservacion = false;
              return;
            }
            ultimoCambio = performance.now();
            colocar();
          });
    observador?.observe(contenedor);

    colocar();
    const reloj = window.setInterval(() => {
      const ahora = performance.now();
      const estable = ahora - ultimoCambio >= MS_ESTABLE && ahora - inicio >= MS_MINIMO;
      if (!estable && ahora - inicio < MS_MAXIMO) return;
      terminar();
      quitarHash();
    }, 100);
    window.addEventListener('scroll', alDesplazar, { passive: true });
    for (const evento of EVENTOS_USUARIO) window.addEventListener(evento, porUsuario, { passive: true });

    return () => {
      terminar();
      // Desmontado antes de acabar (p. ej. StrictMode en desarrollo): que la próxima vez lo haga.
      if (!completado) hechoEn.current = null;
    };
  }, [activo, listo, key, navigate]);
}

const EVENTOS_USUARIO = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const;
