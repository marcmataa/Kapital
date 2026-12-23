import { useEffect } from 'react';
import { useRouteError } from 'react-router';
import { esErrorDeCargaDeModulo, recuperarDeErrorDeCarga } from '@/shared/pwa/serviceWorker';
import { FallbackError } from '@/shared/ui';

/** errorElement del router: errores de carga de rutas (p. ej. chunk caducado tras un deploy). */
export function FallbackRuta() {
  const error = useRouteError();
  useEffect(() => {
    if (error instanceof Error) console.error('[ruta]', error.name);
    // Chunk de otra versión: actualiza el SW y recarga una vez (sin bucles).
    if (esErrorDeCargaDeModulo(error)) void recuperarDeErrorDeCarga();
  }, [error]);
  return <FallbackError onReintentar={() => window.location.reload()} />;
}
