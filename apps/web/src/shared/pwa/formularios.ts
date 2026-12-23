/**
 * ¿Hay un formulario a medias? Un <form> en el que el usuario ha escrito o cambiado algo y que
 * sigue en pantalla. Se usa para no recargar la app por una versión nueva en mitad de un alta.
 * Al salir de la pantalla el formulario se desmonta y deja de contar.
 */
const tocados = new Set<HTMLFormElement>();
let escuchando = false;

function marcar(evento: Event): void {
  const objetivo = evento.target;
  if (!(objetivo instanceof Element)) return;
  const formulario = objetivo.closest('form');
  if (formulario) tocados.add(formulario);
}

/** Empieza a vigilar la escritura en formularios (una sola vez). */
export function vigilarFormularios(documento: Document = document): void {
  if (escuchando) return;
  escuchando = true;
  documento.addEventListener('input', marcar, true);
  documento.addEventListener('change', marcar, true);
}

export function hayFormularioAMedias(): boolean {
  for (const formulario of tocados) {
    if (!formulario.isConnected) tocados.delete(formulario);
  }
  return tocados.size > 0;
}

/** Solo para tests. */
export function reiniciarFormulariosParaTests(documento: Document = document): void {
  tocados.clear();
  documento.removeEventListener('input', marcar, true);
  documento.removeEventListener('change', marcar, true);
  escuchando = false;
}
