import { useHoyUsuario } from '@/shared/hooks/useHoyUsuario';
import { useT } from '@/shared/i18n';
import { CabeceraPagina } from '@/shared/layout';
import { TarjetaObjetivos } from '../components/TarjetaObjetivos';

/**
 * Todos los objetivos del mes en curso, con su gestión (añadir, editar y eliminar), a los que
 * se llega desde «Ver todos los objetivos» de Inicio. Es la misma tarjeta que antes vivía en
 * Inicio (`TarjetaObjetivos`), sin cambios en sus cifras ni en sus reglas.
 */
export default function PaginaObjetivos() {
  const t = useT('inicio');
  const { hoy } = useHoyUsuario();
  return (
    <>
      <CabeceraPagina titulo={t('objetivos.paginaTitulo')} volverA="/" />
      <TarjetaObjetivos hoy={hoy} />
    </>
  );
}
