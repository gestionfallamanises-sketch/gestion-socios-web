/** Datos económicos procedentes de una única consulta V2, sin recurrir a las tablas antiguas. */
export async function consultarResumenV2(
  cliente: any,
  ejercicio: number,
  filtros: { numcens?: number; familia?: number } = {},
): Promise<{ data: any[]; error: { message: string } | null }> {
  if (!Number.isSafeInteger(ejercicio) || ejercicio <= 0) {
    return { data: [], error: { message: "No hay un ejercicio válido seleccionado." } };
  }
  const { data, error } = await cliente.rpc("contabilidad_v2_resumen_operativo", {
    p_ejercicio: ejercicio,
    p_numcens: filtros.numcens ?? null,
    p_familia: filtros.familia ?? null,
  });
  if (error) return { data: [], error };
  if (!Array.isArray(data)) {
    return { data: [], error: { message: "Respuesta de Contabilidad V2 no válida." } };
  }
  return { data, error: null };
}
