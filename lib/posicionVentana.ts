export type PuntoVentana = { x: number; y: number };
export type TamanoVentana = { width: number; height: number };

// Mantener visible toda la ventana cuando cabe. Si no cabe, mantener su cabecera
// a la vista; el contenido de la ventana tiene su propio scroll.
export function limitarPosicionVentana(
  posicion: PuntoVentana,
  ventana: TamanoVentana,
  viewport: TamanoVentana,
  margen = 12
): PuntoVentana {
  const limitar = (valor: number, tamano: number, disponible: number) => {
    const minimo = Math.min(margen, Math.max(0, disponible - tamano));
    const maximo = Math.max(minimo, disponible - tamano - margen);
    return Math.max(minimo, Math.min(valor, maximo));
  };
  return {
    x: limitar(posicion.x, ventana.width, viewport.width),
    y: limitar(posicion.y, ventana.height, viewport.height),
  };
}
