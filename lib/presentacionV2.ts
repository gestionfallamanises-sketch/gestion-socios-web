// Adaptación exclusivamente visual de los saldos devueltos por Contabilidad V2.
type Dinero = number | string | null;
type Saldo = { Pendiente?: Dinero; AFavor?: Dinero };
type Cuota = Saldo & {
  NUMCENS: number | string;
  ImporteAnual?: Dinero;
  Importe?: Dinero;
  CobradoNeto?: Dinero;
  TotalPagado?: Dinero;
};
type Miembro = { NUMCENS: number | string; Estado?: string | null };

const centimos = (importe: Dinero | undefined) => Math.round(Number(importe ?? 0) * 100);
export const eurosFamilia = (cent: number) => (cent / 100).toFixed(2) + " €";

export function saldoPendienteVisible(cuota: Saldo | null | undefined, activo: boolean) {
  if (!activo || !cuota) return { texto: "—", color: "text-zinc-500", titulo: "Sin cuota activa" };
  const pendiente = centimos(cuota.Pendiente);
  const aFavor = centimos(cuota.AFavor);
  if (aFavor > 0) return { texto: "+" + eurosFamilia(aFavor), color: "text-green-700", titulo: "Saldo a favor" };
  if (pendiente > 0) return { texto: eurosFamilia(pendiente), color: "text-red-700", titulo: "Pendiente de pago" };
  return { texto: eurosFamilia(0), color: "text-zinc-500", titulo: "Sin importe pendiente" };
}

// El resumen operativo usa TotalPagado y la ficha económica CobradoNeto:
// ambas RPC calculan el mismo neto, incluidos los gastos efectivamente cobrados.
// Se suman deudas y excedentes por separado, sin compensar entre socios.
export function totalesFamiliaV2(miembros: Miembro[], cuotas: Cuota[]) {
  const activos = new Set(miembros.filter(s => String(s.Estado ?? "").trim().toLowerCase() === "activo").map(s => Number(s.NUMCENS)));
  return cuotas.reduce((total, cuota) => {
    if (!activos.has(Number(cuota.NUMCENS))) return total;
    total.cuotas += centimos(cuota.ImporteAnual ?? cuota.Importe);
    total.pagado += centimos(cuota.CobradoNeto ?? cuota.TotalPagado);
    total.pendiente += centimos(cuota.Pendiente);
    total.aFavor += centimos(cuota.AFavor);
    return total;
  }, { cuotas: 0, pagado: 0, pendiente: 0, aFavor: 0 });
}

const texto = (v: unknown) => String(v ?? "").trim();
const normalizarNombre = (v: unknown) => texto(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const normalizarNif = (v: unknown) => texto(v).toUpperCase().replace(/[^A-Z0-9]/g, "");

// Solo se utiliza para la presentación, nunca para guardar una cuenta.
export function ocultarIban(valor: unknown): string {
  const limpio = String(valor ?? "").toUpperCase().replace(/[^A-Z0-9*]/g, "");
  if (!limpio) return "";
  // No mostrar identificadores anormalmente cortos ni más de cuatro caracteres.
  const final = limpio.length > 4 ? limpio.slice(-4) : "****";
  return "**** **** **** **** **** " + final;
}

export function datosCuentaParaFicha(
  socio: { Nombre?: unknown; Apellidos?: unknown; NIF?: unknown },
  banco: { IBAN?: unknown; TitularCuenta?: unknown; NIF_TitularCuenta?: unknown } | null
) {
  const iban = texto(banco?.IBAN);
  const titular = texto(banco?.TitularCuenta);
  const nif = texto(banco?.NIF_TitularCuenta);
  const nombre = texto(socio.Nombre);
  const apellidos = texto(socio.Apellidos);
  const titularNormalizado = normalizarNombre(titular);
  const nifNormalizado = normalizarNif(nif);
  const mismoTitular = Boolean(titularNormalizado && nombre && apellidos &&
    [normalizarNombre(nombre + " " + apellidos), normalizarNombre(apellidos + " " + nombre)].includes(titularNormalizado));
  const mismoNif = Boolean(nifNormalizado && nifNormalizado === normalizarNif(socio.NIF));
  return {
    iban: ocultarIban(iban) || null,
    titular: mismoTitular ? "El mismo" : titular || null,
    nif: mismoNif ? "El mismo" : nif || null,
  };
}
