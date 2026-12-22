import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router';
import { useSincronizacion } from '@/shared/hooks/useSincronizacion';
import { useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { ErrorBoundary, EsqueletoPagina } from '@/shared/ui';
import { BannerInstalar } from './BannerInstalar';
import { BottomNav } from './BottomNav';
import { MobileHeader } from './MobileHeader';
import { Sidebar } from './Sidebar';
import { useAtajosTeclado } from './useAtajosTeclado';

/**
 * Layout de la app con sesión. Escritorio (≥ lg): sidebar. Móvil: cabecera fija + bottom nav.
 * Todo por breakpoints CSS: no hay media queries en JS (evita parpadeos al cargar).
 * - Escritorio: todas las páginas comparten el mismo ancho máximo (`max-w-contenido`, 1280 px) y,
 *   en pantallas grandes, se centran en el espacio que deja el menú (`mx-auto`): el hueco se reparte
 *   a los dos lados en vez de quedar todo a la derecha.
 * - Análisis, desde 1700 px: hasta 1640 px de contenido (tres columnas).
 * - Móvil: padding inferior = barra inferior + botón «+» + safe-area, para que no tapen nada.
 */
export function AppLayout() {
  const t = useT('common');
  const { pathname } = useLocation();
  useAtajosTeclado();
  // Movimientos que llegan de fuera (atajo del iPhone, otro dispositivo): ver el hook.
  useSincronizacion();
  return (
    <div className="min-h-dvh lg:flex">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-(--z-toast) focus:rounded-lg focus:bg-acento focus:px-3 focus:py-2 focus:text-sobre-acento"
      >
        {t('nav.saltarContenido')}
      </a>
      <Sidebar className="hidden lg:flex" />
      <MobileHeader className="lg:hidden" />
      <main
        id="contenido"
        tabIndex={-1}
        data-testid="contenido"
        className={cx(
          'mx-auto w-full max-w-contenido min-w-0 flex-1',
          // Análisis: tres columnas desde 1700 px, con el contenido hasta 1640 px.
          pathname.startsWith('/analisis') && 'min-[106.25rem]:max-w-[calc(1640px+5rem)]',
          'px-4 pt-[calc(var(--alto-header-movil)+env(safe-area-inset-top)+1rem)] pb-[calc(var(--alto-bottom-nav)+max(0px,calc(env(safe-area-inset-bottom)-14px))+2rem)] focus:outline-none sm:px-6 lg:px-10 lg:pt-8 lg:pb-10',
        )}
      >
        <BannerInstalar className="lg:hidden" />
        {/* key: al cambiar de página se recupera de un error anterior. */}
        <ErrorBoundary key={pathname}>
          {/* La forma de la página mientras se descarga, no un spinner solo (F18). */}
          <Suspense fallback={<EsqueletoPagina />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      <BottomNav className="lg:hidden" />
    </div>
  );
}
