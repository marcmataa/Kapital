import { useLayoutEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { useHoyUsuario } from '@/shared/hooks/useHoyUsuario';
import { useT } from '@/shared/i18n';
import { useTituloDocumento } from '@/shared/layout';
import { BotonRecargar } from '@/shared/layout/CabeceraPagina';
import { ID_OBJETIVOS, TarjetaObjetivos, type EstadoVueltaObjetivos } from '../components/TarjetaObjetivos';

function esEstadoVuelta(estado: unknown): estado is EstadoVueltaObjetivos {
  return typeof estado === 'object' && estado !== null && typeof (estado as { volverA?: unknown }).volverA === 'string';
}

/**
 * Todos los objetivos del mes en curso, con su gestión (añadir, editar y eliminar), a los que
 * se llega desde «Ver todos los objetivos» de Inicio (`TarjetaObjetivos`, sin límite).
 * «Volver»: si se llegó desde Inicio, atrás en el historial (esa entrada ya lleva #objetivos y el
 * mes, e Inicio se desplaza a la sección); si se entró directamente, a Inicio en #objetivos.
 * La cabecera es la de `CabeceraPagina` con ese botón en vez de su enlace fijo.
 */
export default function PaginaObjetivos() {
  const t = useT('inicio');
  const tc = useT('common');
  const { hoy } = useHoyUsuario();
  const { state } = useLocation();
  const navigate = useNavigate();
  const titulo = t('objetivos.paginaTitulo');
  useTituloDocumento(titulo);
  // Se abre arriba del todo: sin esto heredaría el scroll de Inicio (la app no restaura el scroll
  // al cambiar de ruta). Antes de pintar (layout effect): no se ve ningún salto.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const volver = () => {
    if (esEstadoVuelta(state)) void navigate(-1);
    else void navigate(`/#${ID_OBJETIVOS}`);
  };

  return (
    <>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <button
            type="button"
            onClick={volver}
            aria-label={tc('accion.volver')}
            className="-ml-2 rounded-lg p-2 text-apagado transition-colors hover:bg-superficie-2 hover:text-texto focus-visible:outline-2 focus-visible:outline-acento"
          >
            <ArrowLeft aria-hidden="true" className="size-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-texto sm:text-3xl">{titulo}</h1>
          </div>
        </div>
        <div className="flex items-center gap-2 sm:justify-end">
          <BotonRecargar />
        </div>
      </header>
      <TarjetaObjetivos hoy={hoy} />
    </>
  );
}
