import { normalizarTexto } from "./texto";

// El recibo puede ser numérico o tener un sufijo (p. ej. 10N).
// Comparar la referencia completa, no una coincidencia parcial (10N != 110N).
export function coincideReciboLoteria(recibo: unknown, consulta: string): boolean {
  const limpiar = (valor: unknown) => normalizarTexto(valor).replace(/\s+/g, "");
  const r = limpiar(recibo), q = limpiar(consulta);
  if (!r || !q) return false;
  if (r === q) return true;
  const partesRecibo = r.match(/^(\d+)([a-z]*)$/);
  const partesConsulta = q.match(/^(\d+)([a-z]*)$/);
  if (!partesRecibo || !partesConsulta) return false;
  const digitos = (texto: string) => texto.replace(/^0+(?=\d)/, "");
  // Un número sin letra también encuentra el recibo con ese mismo número.
  return digitos(partesRecibo[1]) === digitos(partesConsulta[1]) &&
    (!partesConsulta[2] || partesRecibo[2] === partesConsulta[2]);
}
