import { Link } from 'react-router';
import { useAuth } from '@/app/auth';
import { useNombreUsuario } from '@/shared/hooks/useNombreUsuario';
import { useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { Logo } from './Logo';

/**
 * Cabecera fija del móvil (oculta desde lg por CSS). Respeta el notch con safe-area.
 * Compacta (48 px + safe-area): la marca centrada (K + «KΛPITΛL»), sin el botón de tema (el tema
 * está en Más y en Configuración).
 */
export function MobileHeader({ className }: { className?: string }) {
  const t = useT('common');
  const { usuario } = useAuth();
  const { completo } = useNombreUsuario();
  const inicial = (completo ?? usuario?.email ?? '').trim().charAt(0).toLocaleUpperCase();
  return (
    <header
      className={cx(
        'fixed inset-x-0 top-0 z-(--z-nav) border-b border-borde bg-nav/90 backdrop-blur',
        'pt-[env(safe-area-inset-top)] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]',
        className,
      )}
    >
      <div className="relative flex h-(--alto-header-movil) items-center justify-center">
        <Link to="/" aria-label={t('nav.inicio')} className="-m-1 rounded-lg p-1">
          <Logo className="gap-2 [&_img]:size-7" />
        </Link>
        {/* Ajustes (/mas): círculo de 32 px con zona táctil de 44x44. */}
        <Link
          to="/mas"
          aria-label={t('nav.ajustes')}
          className="absolute top-1/2 -right-1.5 flex size-11 -translate-y-1/2 items-center justify-center rounded-full"
        >
          <span
            aria-hidden="true"
            className="flex size-8 items-center justify-center rounded-full bg-acento-suave text-sm font-semibold text-acento"
          >
            {inicial}
          </span>
        </Link>
      </div>
    </header>
  );
}
