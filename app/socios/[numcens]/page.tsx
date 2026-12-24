import React from "react";
import EdicionFichaSocio from "../../components/EdicionFichaSocio";
import Link from "next/link";
import Sidebar from "../../components/Sidebar";
import { crearClienteServidorV2 } from "@/lib/supabaseServerV2";
import { consultarResumenV2 } from "@/lib/contabilidadV2";
import HistorialSocioModal from "../../components/HistorialSocioModal";
import ExcelSocioButton from "../../components/ExcelSocioButton";
import LoteriaSocioDesplegable from "../../components/LoteriaSocioDesplegable";
import MonederoSocioDesplegable from "../../components/MonederoSocioDesplegable";
import { FichaSocioV2Provider, ResumenFichaEconomicaV2, ImporteFamiliaV2, EstadoFamiliaV2, DatosPagoFichaV2, ActualizarFichaV2 } from "../../components/FichaSocioV2";

export default async function SocioPage({
  params,
  searchParams,
}: {
  params: Promise<{ numcens: string }>;
  searchParams: Promise<{ fromFamilia?: string }>;
}) {
  
  const { numcens } = await params;
  const supabase = await crearClienteServidorV2();
  const { fromFamilia } = await searchParams;

  const { data: socio, error } = await supabase
  .from("SOCIOS_ANTIGUEDAD_CALCULADA")
    .select("*")
    .eq("NUMCENS", Number(numcens))
    .single();

  if (error || !socio) {
    return (
      <div className="flex min-h-screen bg-zinc-100">
        <Sidebar />
        <main className="flex-1 p-10">
          <div className="rounded-2xl bg-white p-8 shadow-lg">
            <Link href="/" className="mb-6 inline-block text-red-900">
              ← Volver al listado
            </Link>
            <h1 className="text-2xl font-bold">Socio no encontrado</h1>
          </div>
        </main>
      </div>
    );
  }

  const socioAny = { ...(socio as any) };

  const { data: familia } = await supabase
    .from("FAMILIAS")
    .select("*")
    .eq("ID_Familia", (socio as any).ID_Familia)
    .maybeSingle();

    const familiaAny = familia as any;

  const { data: miembrosFamilia } = await supabase
    .from("SOCIOS")
    .select("*")
    .eq("ID_Familia", (socio as any).ID_Familia)
    .order("Apellidos", { ascending: true });

    const miembrosFamiliaAny = (miembrosFamilia as any[]) || [];
  const { data: ejercicioData } = await supabase.from("EJERCICIOS").select("Ejercicio").eq("Activo", true).maybeSingle();
  const ejercicioActual = Number(ejercicioData?.Ejercicio);
  const { data: historialCargo, error: errorCargo } = ejercicioActual
    ? await supabase.from("HISTORIAL_SOCIOS").select("ID,Ejercicio,Cargo,CategoriaCargo")
        .eq("NUMCENS",Number(numcens)).eq("Ejercicio",ejercicioActual).maybeSingle()
    : {data:null,error:null};
  // El cargo vigente se obtiene siempre del historial del ejercicio.
  socioAny.CARREG = historialCargo?.Cargo ?? null;
  socioAny.CategoriaCargo = historialCargo?.CategoriaCargo ?? null;
  const { data: cuotasFamilia, error: errorCuotas } = await consultarResumenV2(supabase, ejercicioActual,
    socioAny.ID_Familia == null ? { numcens: Number(numcens) } : { familia: Number(socioAny.ID_Familia) });
  const cuotaActual = cuotasFamilia.find(c => Number(c.NUMCENS) === Number(numcens)) ?? null;
  const resumenCuotaActualAny = cuotaActual;

const { data: monedero } = await supabase
  .from("MONEDEROS")
  .select("IDMonedero, Saldo, Activo, TokenQR")
  .eq("NUMCENS", Number(socioAny.NUMCENS))
  .maybeSingle();

const monederoAny = monedero as any;


  const { data: datosBanco } = await supabase
    .from("DATOS_BANCARIOS")
    .select("*")
    .eq("NUMCENS", (socio as any).NUMCENS)
    .or("Activo.eq.true,Activo.is.null")
    .maybeSingle();

    const datosBancoAny = datosBanco as any;

  const formaPagoAny = cuotaActual;

  // El resumen de V2 ya devuelve el reparto activo y el pagador efectivo.
  const pagadoresExtraAny = Array.isArray(cuotaActual?.PagadoresExtra) ? cuotaActual.PagadoresExtra : [];

const { data: socioPagador } =
  formaPagoAny?.NUMCENS_Pagador
    ? await supabase
        .from("SOCIOS")
        .select("NUMCENS, Nombre, Apellidos")
        .eq("NUMCENS", formaPagoAny.NUMCENS_Pagador)
        .maybeSingle()
    : { data: null };

const textoPagador =
  pagadoresExtraAny.length > 0
    ? pagadoresExtraAny
        .map(
          (p) =>
            `${Number(p.Porcentaje || 0)}% ${p.TitularCuenta || "-"}`
        )
        .join(" · ")
    : formaPagoAny?.IDPagadorExterno
    ? formaPagoAny.PagadorNombre || "Pagador externo"
    : !formaPagoAny?.NUMCENS_Pagador ||
      Number(formaPagoAny.NUMCENS_Pagador) === Number((socio as any).NUMCENS)
    ? "Mismo socio"
    : `${(socioPagador as any)?.NUMCENS || ""} · ${
  (socioPagador as any)?.Apellidos || ""
}, ${(socioPagador as any)?.Nombre || ""}`;

      // Buscar si el socio pertenece a algún grupo de lotería
const { data: detalleLoteria } = await supabase
.from("SOCIOS_LOTERIA_DETALLE")
.select("IDSocioLoteria")
.eq("NUMCENS", socioAny.NUMCENS)
.maybeSingle();

const detalleLoteriaAny = detalleLoteria as any;

let grupoLoteria: any = null;

if (detalleLoteria) {
const { data } = await supabase
  .from("SOCIOS_LOTERIA")
  .select("*")
  .eq("ID", detalleLoteriaAny?.IDSocioLoteria)
  .maybeSingle();

grupoLoteria = data;
}

let responsableLoteria: any = null;

if (grupoLoteria?.NUMCENS_Responsable) {
  const { data } = await supabase
    .from("SOCIOS")
    .select("NUMCENS, Nombre, Apellidos")
    .eq("NUMCENS", grupoLoteria.NUMCENS_Responsable)
    .maybeSingle();

  responsableLoteria = data;
}

const textoResponsableLoteria = grupoLoteria
  ? grupoLoteria.EsExterno
    ? "Externo"
    : grupoLoteria.NUMCENS_Responsable
  : "-";

  function cuotaMiembro(numcensMiembro: number) {
    return (cuotasFamilia as any[])?.find(
      (c) =>
        Number(c.NUMCENS) === Number(numcensMiembro) &&
        Number(c.Ejercicio) === ejercicioActual
    );
  }

  return (
    <FichaSocioV2Provider numcens={Number(numcens)}>
    <div className="flex min-h-screen bg-zinc-100">
      <Sidebar />

      <main className="min-w-0 flex-1 p-8">
        <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex items-center justify-between gap-4">
  <Link
    href={fromFamilia ? `/familias/${fromFamilia}` : "/"}
    className="text-sm font-medium text-red-900 hover:text-red-950"
  >
    {fromFamilia ? "← Volver a familia" : "← Volver al listado"}
  </Link>

  <div className="flex flex-wrap items-center gap-2 print:hidden">
  <Link href={"/socios/" + numcens + "/cuotas"} className="bg-red-900 px-4 py-2 text-sm font-medium text-white hover:bg-red-950">
    Imprimir / Excel V2
  </Link>
  <details className="relative">
    <summary className="cursor-pointer border border-zinc-300 bg-white px-3 py-2 text-xs">Imprimir / Excel ficha completa</summary>
    <div className="absolute right-0 z-30 mt-1 flex flex-col gap-2 whitespace-nowrap border border-zinc-200 bg-white p-2 shadow">
      {!errorCuotas && <ExcelSocioButton socio={socioAny} cuota={resumenCuotaActualAny || cuotaActual} formaPago={formaPagoAny} pagador={textoPagador} iban={cuotaActual?.PagadoresExtra?.length ? cuotaActual.PagadoresExtra.map((p:any)=>p.IBAN||"-").join(" · ") : cuotaActual?.IBANPagador || ""} familia={miembrosFamiliaAny}/>}
      <Link href={`/socios/${numcens}/imprimir`} target="_blank" className="bg-red-900 px-4 py-2 text-sm font-medium text-white hover:bg-red-950">Imprimir ficha completa</Link>
    </div>
  </details>
  </div>
</div>

          <section className="mb-3 border border-zinc-200 bg-white shadow-sm">
  <div className="border-l-4 border-red-900 px-6 py-5">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold text-zinc-900">
          {socioAny.Apellidos}, {socioAny.Nombre}
        </h1>

        <p className="mt-2 text-sm text-zinc-600">
  NUMCENS {socioAny.NUMCENS}
  {" · "}
  {socioAny.CARREG || "Sin cargo"}
  {" · Antigüedad: "}
  {socioAny.Antiguedad_Calculada || "-"}
</p>
      </div>

      <div className="flex items-center gap-3">
      <span
  className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white ${
    socioAny.Estado === "Activo"
      ? "bg-green-600"
      : "bg-red-600"
  }`}
  title={socioAny.Estado === "Activo" ? "Activo" : "Baja"}
>
  {socioAny.Estado === "Activo" ? "A" : "B"}
</span>

        {socioAny.Estado === "Activo" ? (
  <Link
    href={"/socios/" + socioAny.NUMCENS + "/baja"}
    className="bg-red-100 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-200"
  >
    Dar de baja
  </Link>
) : (
  <Link
    href={"/socios/" + socioAny.NUMCENS + "/alta"}
    className="bg-green-100 px-4 py-2 text-sm font-semibold text-green-700 hover:bg-green-200"
  >
    Dar de alta
  </Link>
)}
      </div>
    </div>
  </div>
</section>

<EdicionFichaSocio seccion="personal" numcens={Number(numcens)} estado={String(socioAny.Estado || "")}
 socio={socioAny} banco={datosBancoAny} formaPago={formaPagoAny} />
<EdicionFichaSocio seccion="configuracion" numcens={Number(numcens)} estado={String(socioAny.Estado || "")}
 socio={socioAny} banco={datosBancoAny} formaPago={formaPagoAny}
 historialCargo={historialCargo} errorCargo={errorCargo?.message || (!historialCargo?"No hay historial de cargo para el ejercicio activo.":null)}
 loteria={{falla:Number(grupoLoteria?.PapeletasFalla || 0), virgen:Number(grupoLoteria?.PapeletasVirgen || 0), navidad:Number(grupoLoteria?.PapeletasNavidad || 0), nino:Number(grupoLoteria?.PapeletasNino || 0), responsable:textoResponsableLoteria}} />
{errorCuotas && <p role="alert" className="mb-2 border border-red-200 bg-red-50 p-3 text-sm text-red-900">No se han podido consultar las cuotas V2: {errorCuotas.message}</p>}
<DatosPagoFichaV2 seccion="pago" numcens={Number(numcens)} estado={String(socioAny.Estado || "")}
 socio={socioAny} banco={datosBancoAny} formaPago={formaPagoAny} cuota={cuotaActual as any} textoPagador={textoPagador} pagadoresExtra={pagadoresExtraAny}/>

<section className="mb-3 border border-zinc-200 bg-white">
          <div className="flex items-center justify-between bg-zinc-100 px-4 py-3">
  <div>
    <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-700">
      Familia
    </h2>

    <p className="text-xs text-zinc-500">
      Miembros familiares y cuotas relacionadas
    </p>
  </div>

  {familia && (
  <Link
    href={"/familias/" + familiaAny.ID_Familia}
    className="bg-red-900 px-4 py-2 text-sm font-medium text-white hover:bg-red-950"
  >
    {familiaAny.Nombre_Familia || "Familia " + familiaAny.ID_Familia}
  </Link>
)}
</div>

<div className="overflow-hidden border-t border-zinc-200">
              {familia ? (
                <table className="w-full text-sm">
                  <thead className="bg-zinc-50 text-left text-xs uppercase text-zinc-600">
                    <tr>
                      <th className="px-4 py-3">Socio</th>
                      <th className="px-4 py-3">Comisión</th>
                      <th className="px-4 py-3">Lotería</th>
                      <th className="px-4 py-3">Tipo cuota</th>
                      <th className="px-4 py-3 text-right">Importe</th>
                      <th className="px-4 py-3">Estado</th>
                    </tr>
                  </thead>

                  <tbody>
                  {miembrosFamiliaAny.map((miembro) => {
                      const cuota = cuotaMiembro(miembro.NUMCENS);
                      const miembroActivo = String(miembro.Estado || "").trim().toLowerCase() === "activo";

                      return (
                        <tr
  key={miembro.NUMCENS}
  className={
    "border-t border-zinc-200 " +
    (Number(miembro.NUMCENS) === Number(socioAny.NUMCENS)
      ? "bg-red-50"
      : "bg-white")
  }
>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-2.5 w-2.5 shrink-0 rounded-full ${miembroActivo ? "bg-green-600" : "bg-red-500"}`}
                                title={miembroActivo ? "Activo" : "Baja"}
                                aria-label={miembroActivo ? "Activo" : "Baja"}
                              />
                              <Link
                                href={"/socios/" + miembro.NUMCENS}
                                className="font-medium hover:underline"
                              >
                                {miembro.Apellidos}, {miembro.Nombre}
                              </Link>
                            </div>

                            <p className="text-xs text-zinc-500">
                              NUMCENS {miembro.NUMCENS}
                            </p>
                          </td>

                          <td className="px-4 py-3">
                            {miembro.Comision || "-"}
                          </td>

                          <td className="px-4 py-3">
  {miembro.ConLoteria === true ||
  miembro.ConLoteria === "true" ||
  miembro.ConLoteria === "Sí" ||
  miembro.ConLoteria === "SI" ||
  miembro.ConLoteria === "Si"
    ? "Sí"
    : "No"}
</td>

<td className="px-4 py-3">
  {
    cuota?.Descripcion ||
    cuota?.TipoCuota ||
    cuota?.IDCuota ||
    "-"
  }
</td>

                          <td className="px-4 py-3 text-right">
                            <ImporteFamiliaV2 numcens={Number(miembro.NUMCENS)} activo={miembroActivo}/>
                          </td>

                          <td className="px-4 py-3">
                            <EstadoFamiliaV2 numcens={Number(miembro.NUMCENS)} activo={miembroActivo}/>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <div className="p-6 text-zinc-500">
                  No pertenece a ninguna familia.
                </div>
              )}
            </div>
          </section>

          <section
  className={`mb-10 border border-zinc-200 bg-white ${
    socioAny.Estado?.toLowerCase() === "baja" ? "opacity-60 grayscale" : ""
  }`}
>
  <div className="flex items-center justify-between bg-zinc-100 px-4 py-3">
    <div>
  <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-700">
    Gestión económica
  </h2>

  <p className="text-xs text-zinc-500">
    Cuotas, pagos y estado económico · V2 · 2027
  </p>
</div>

<div className="flex flex-wrap items-center gap-2 print:hidden">
  <ActualizarFichaV2/>
  <Link
    href={"/socios/" + socioAny.NUMCENS + "/cuotas"}
    className="bg-red-900 px-4 py-2 text-sm font-medium text-white hover:bg-red-950"
  >
    Ver cuotas y pagos
  </Link>
</div>
  </div>

  <ResumenFichaEconomicaV2/>
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 border-t border-zinc-200">
    <MonederoSocioDesplegable
  numcens={Number(socioAny.NUMCENS)}
  nombre={socioAny.Nombre || ""}
  apellidos={socioAny.Apellidos || ""}
  monederoId={monederoAny?.IDMonedero ?? null}
  tokenQR={monederoAny?.TokenQR ?? null}
  tieneMonedero={Boolean(monederoAny)}
  saldo={Number(monederoAny?.Saldo || 0)}
  activo={Boolean(monederoAny?.Activo)}
/>
  </div>
</section>

<section className="mb-3 border border-zinc-200 bg-white">
  <div className="flex items-center justify-between bg-zinc-100 px-4 py-3">
    <div>
      <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-700">
        Historial
      </h2>

      <p className="text-xs text-zinc-500">
        Antigüedad y movimientos del socio
      </p>
    </div>

    <HistorialSocioModal
  numcens={Number(socioAny.NUMCENS)}
  nombre={socioAny.Nombre || ""}
  apellidos={socioAny.Apellidos || ""}
  antiguedad={socioAny.Antiguedad_Calculada || null}
/>
  </div>

  <div className="grid grid-cols-2 text-sm lg:grid-cols-4">
  <div>
  <div className="bg-zinc-100 px-4 py-2 text-xs font-medium uppercase text-zinc-600">
    Antigüedad actual
  </div>
  <div className="bg-white px-4 py-3">
    {socioAny.Antiguedad_Calculada || "-"}
  </div>
</div>

<div>
  <div className="bg-zinc-100 px-4 py-2 text-xs font-medium uppercase text-zinc-600">
    Primer ejercicio
  </div>
  <div className="bg-white px-4 py-3">
    {socioAny.FechaPrimerAlta
      ? new Date(socioAny.FechaPrimerAlta).getFullYear() + 1
      : "-"}
  </div>
</div>

<div>
  <div className="bg-zinc-100 px-4 py-2 text-xs font-medium uppercase text-zinc-600">
    Estado actual
  </div>
      <div className="bg-white px-4 py-3">{socioAny.Estado || "-"}</div>
    </div>
  </div>
</section>

        </div>
      </main>
    </div>
    </FichaSocioV2Provider>
  );
}

function Campo({ label, value }: { label: string; value: any }) {
  return (
    <div>
      <p className="text-zinc-500">{label}</p>
      <p className="font-medium">{value || "-"}</p>
    </div>
  );
}

function Bloque({ label, value }: { label: string; value: any }) {
  return (
    <div className="border-r border-b border-zinc-200">
      <div className="bg-zinc-100 px-4 py-2 text-xs font-medium uppercase text-zinc-600">
        {label}
      </div>

      <div className="bg-white px-4 py-3 text-sm">
        {value || "-"}
      </div>
    </div>
  );
}