import React from "react";
import Link from "next/link";

import { crearClienteServidorV2 } from "@/lib/supabaseServerV2";
import { consultarResumenV2 } from "@/lib/contabilidadV2";

import PrintButton from "../../components/PrintButton";
import { FamiliaV2Acciones, MiembroV2Acciones } from "../../components/GestionFamiliaV2";

export default async function FamiliaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await crearClienteServidorV2();

  const { data: ejercicioActivoData } = await supabase
  .from("EJERCICIOS")
  .select("Ejercicio")
  .eq("Activo", true)
  .maybeSingle();

const ejercicioActivo =
  (ejercicioActivoData as any)?.Ejercicio ?? null;


  const { data: familia, error } = await supabase
  .from("FAMILIAS")
  .select("*")
  .eq("ID_Familia", Number(id))
  .single();

  const familiaAny = familia as any;

const { data: miembros } = await supabase
  .from("SOCIOS")
  .select("*")
  .eq("ID_Familia", Number(id))
  .order("Apellidos", { ascending: true });

  const miembrosAny = (miembros || []) as any[];

  const { data: titular } = familiaAny?.Titular_NUMCENS != null ? await supabase
    .from("SOCIOS")
    .select("*")
    .eq("NUMCENS", (familia as any)?.Titular_NUMCENS)
    .single() : {data:null};

    const titularAny = titular as any;

  const ejercicioActual = ejercicioActivo;
  const { data: cuotasActuales, error: errorCuotas } = await consultarResumenV2(supabase, Number(ejercicioActual), { familia: Number(id) });
  const formasPagoFamiliaAny = cuotasActuales.map(c => ({...c, Activo:true}));
  // Solo enviar a los controles los datos necesarios, sin IBAN.
  const miembrosControl = miembrosAny.map(s=>({NUMCENS:Number(s.NUMCENS),Nombre:s.Nombre,Apellidos:s.Apellidos,Estado:s.Estado}));
  const cuotasControl = cuotasActuales.map(c=>({
    IDCuotaV2:Number(c.IDCuotaV2),NUMCENS:Number(c.NUMCENS),IDCuota:c.IDCuota,Importe:Number(c.Importe),
    Metodo:c.Metodo,NumeroPlazos:c.NumeroPlazos,NUMCENS_Pagador:c.NUMCENS_Pagador,
    IDPagadorExterno:c.IDPagadorExterno,PagadoresExtra:(c.PagadoresExtra||[]).map(()=>true),PagadorNombre:c.PagadorNombre,
    Descripcion:c.Descripcion
  }));
  const contextoControl = {ejercicio:Number(ejercicioActual),idFamilia:Number(id),
    titular:familiaAny?.Titular_NUMCENS==null?null:Number(familiaAny.Titular_NUMCENS),miembros:miembrosControl,cuotas:cuotasControl};

  function cuotaSocio(numcens: number) {
    return cuotasActuales.find(
      (c) => Number(c.NUMCENS) === Number(numcens)
    );
  }

  const totalPapeletas =
  miembrosAny.reduce(
    (total: number, socio: any) =>
      total + Number(socio.NumPapeletas || 0),
    0
  );

  // Los totales visibles corresponden únicamente a socios actualmente activos.
  // No se modifican cuotas, pagos ni movimientos guardados en Supabase.
  const numcensActivos = new Set(
    miembrosAny
      .filter((socio) => String(socio.Estado || "").trim().toLowerCase() === "activo")
      .map((socio) => Number(socio.NUMCENS))
  );

  const cuotasActualesActivos = cuotasActuales.filter((cuota) =>
    numcensActivos.has(Number(cuota.NUMCENS))
  );

  const totalCuotas = cuotasActualesActivos.reduce(
    (total, cuota) => total + Number(cuota.Importe || 0),
    0
  );

const resumenCuotasActivos = cuotasActualesActivos;

const totalPagado = resumenCuotasActivos.reduce(
  (total, cuota) => total + Number(cuota.TotalPagado || 0),
  0
);

const totalPendiente = resumenCuotasActivos.reduce(
  (total, cuota) => total + Number(cuota.Pendiente || 0),
  0
);

  if (errorCuotas && familia) {
    return <main className="p-8"><Link href="/familias">← Volver a familias</Link><p role="alert" className="mt-4 text-red-900">No se han podido consultar las cuotas V2: {errorCuotas.message}</p></main>;
  }

  if (error || !familia) {
    return (
      <div className="min-h-screen bg-zinc-100 p-8">
        <main className="mx-auto max-w-5xl border border-zinc-200 bg-white p-8">
        <div className="mb-6 flex items-center justify-between">
  
  <Link
    href="/familias"
    className="text-sm font-medium text-red-900 hover:text-red-950 print:hidden"
  >
    ← Volver a familias
  </Link>

  <div className="print:hidden">
    <PrintButton />
  </div>
</div>

          <h1 className="text-2xl font-bold">Familia no encontrada</h1>

          <p className="mt-2 text-sm text-zinc-500">ID buscado: {id}</p>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-100 p-8">
      <main className="mx-auto max-w-7xl">
      <div className="mb-6 flex items-center justify-between">
  <Link
    href="/familias"
    className="text-sm font-medium text-red-900 hover:text-red-950 print:hidden"
  >
    ← Volver a familias
  </Link>

  <div className="print:hidden">
    <PrintButton />
  </div>
</div>

        <section className="mb-5 border border-zinc-200 bg-white shadow-sm">
  <div className="border-l-4 border-red-900 px-5 py-4">
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-xl font-bold text-zinc-900">
            {familiaAny.Nombre_Familia || "Familia sin nombre"}
          </h1>

          <span className="text-xs text-zinc-400">
            ID {familiaAny.ID_Familia}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-zinc-600">
          <span>
            <span className="font-medium text-zinc-800">Titular:</span>{" "}
            {titularAny
              ? `${titularAny.Nombre} ${titularAny.Apellidos}`
              : "-"}
          </span>

          <span>
            <span className="font-medium text-zinc-800">Tel:</span>{" "}
            {titularAny?.["Teléfono 1"] || "-"}
          </span>

          <span>
            <span className="font-medium text-zinc-800">Miembros:</span>{" "}
            {miembros?.length || 0}
          </span>

          <span>
            <span className="font-medium text-zinc-800">Papeletas:</span>{" "}
            {totalPapeletas}
          </span>
        </div>

        <div className="mt-1 text-xs text-zinc-500">
          {titularAny?.Dirección || "-"}
          {(titularAny?.Poblacion || titularAny?.Ciudad) &&
            ` · ${titularAny?.Poblacion || titularAny?.Ciudad}`}
        </div>
      </div>

      <Link href={"/familias/"+id+"/editar"} className="border border-zinc-300 bg-white px-3 py-2 text-sm font-medium hover:bg-zinc-50">Editar familia</Link>

    </div>
  </div>
</section>

        <section className="mb-8 border border-zinc-200 bg-white">
          <div className="flex items-center justify-between bg-zinc-100 px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-700">
                Miembros de la familia
              </h2>

              <p className="text-xs text-zinc-500">
                Socios asignados a esta unidad familiar
              </p>
            </div>

            <div className="flex items-start gap-2">
  <FamiliaV2Acciones {...contextoControl}/>
</div>
          </div>

          {!miembros || miembros.length === 0 ? (
            <div className="p-6 text-sm text-zinc-500">
              Esta familia todavía no tiene socios asignados.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-zinc-50 text-left text-xs uppercase text-zinc-600">
                <tr>
                <th className="px-4 py-3">Socio</th>
<th className="px-3 py-3">Tipo cuota</th>
<th className="px-3 py-3">Forma pago</th>
<th className="px-3 py-3">Pagador</th>
<th className="px-4 py-3 text-right">Cuota</th>
<th className="px-4 py-3 text-right">Pagado</th>
<th className="px-4 py-3 text-right">Pendiente</th>
<th className="px-4 py-3 text-right">Acciones</th>
</tr>
                </thead>

                <tbody>
  {miembrosAny.map((socio) => {
    const cuota = cuotaSocio(socio.NUMCENS);
    const estaDeBaja = String(socio.Estado || "").trim().toLowerCase() === "baja";
    const estaActivo = String(socio.Estado || "").trim().toLowerCase() === "activo";


    return (
      <tr
        key={socio.NUMCENS}
        className="border-t border-zinc-200 hover:bg-red-50"
      >
        <td className="px-4 py-3">
  <div className="flex items-center gap-2">
    <span
      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${
        estaDeBaja ? "bg-red-600" : estaActivo ? "bg-green-600" : "bg-zinc-400"
      }`}
      title={estaDeBaja ? "Baja" : estaActivo ? "Alta" : String(socio.Estado || "Estado sin determinar")}
      aria-label={estaDeBaja ? "Socio de baja" : estaActivo ? "Socio de alta" : "Estado sin determinar"}
    />
    <Link
      href={`/socios/${socio.NUMCENS}?fromFamilia=${familiaAny.ID_Familia}`}
      className="font-medium text-zinc-900 hover:text-red-900 hover:underline"
    >
      {socio.Nombre} {socio.Apellidos}
    </Link>
  </div>

  <div className="mt-1 flex items-center gap-2 text-xs text-zinc-400">
    <span>Nº {socio.NUMCENS}</span>

    {socio.ConLoteria && (
      <span className="bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
        Lotería
      </span>
    )}
  </div>
</td>

        <td className="px-4 py-3 text-zinc-600">
  {cuota?.Tipo || cuota?.TipoCuota || cuota?.NombreCuota || cuota?.Descripcion || cuota?.IDCuota || "-"}
</td>

        <td className="px-3 py-3 text-zinc-600 whitespace-nowrap">
          {(() => {
            const fp = formasPagoFamiliaAny.find(
              (f) => Number(f.NUMCENS) === Number(socio.NUMCENS) && f.Activo === true
            );
            if (!fp?.Metodo) return "-";
            const esBanco = String(fp.Metodo).trim().toUpperCase() === "BANCO";
            return esBanco
              ? `Banco${Number(fp.NumeroPlazos) > 0 ? ` · ${fp.NumeroPlazos} plazos` : ""}`
              : "Efectivo";
          })()}
        </td>

        <td className="px-3 py-3 text-zinc-600">
  {(() => {
    const formaPago = formasPagoFamiliaAny.find(
      (fp) =>
        Number(fp.NUMCENS) === Number(socio.NUMCENS) &&
        fp.Activo === true
    );

    if (!formaPago) {
      return "-";
    }

    if (formaPago.PagadoresExtra?.length) {
      return formaPago.PagadoresExtra.map((p:any)=>p.Porcentaje+"% "+(p.TitularCuenta||"-")).join(" · ");
    }
    if (formaPago.IDPagadorExterno) {
      return `Externo · ${formaPago.PagadorNombre || "-"}`;
    }

    const numcensPagador = formaPago.NUMCENS_Pagador;

    if (!numcensPagador) {
      return "-";
    }

    if (Number(numcensPagador) === Number(socio.NUMCENS)) {
      return "Él mismo";
    }

    return `Nº ${numcensPagador}`;
  })()}
</td>

        <td className="px-4 py-3 text-right font-medium">
          {estaDeBaja || !cuota ? "—" : `${Number(cuota.Importe).toFixed(2)} €`}
        </td>

        <td
          className={`px-4 py-3 text-right font-medium ${
            estaDeBaja ? "text-zinc-400" : "text-green-700"
          }`}
          title={estaDeBaja ? "Importe pagado registrado antes de la baja (no incluido en el total activo)" : undefined}
        >
          {cuota
            ? `${Number(cuota.TotalPagado || 0).toFixed(2)} €`
            : "—"}
        </td>

<td
  className={`px-4 py-3 text-right font-medium ${
    Number(cuota?.Pendiente || 0) > 0
      ? "text-red-700"
      : "text-zinc-500"
  }`}
>
  {estaDeBaja || !cuota ? "—" : `${Number(cuota.Pendiente).toFixed(2)} €`}
</td>

        <td className="px-4 py-3 text-right">
          <MiembroV2Acciones {...contextoControl} socio={{NUMCENS:Number(socio.NUMCENS),Nombre:socio.Nombre,Apellidos:socio.Apellidos,Estado:socio.Estado}}
            cuota={cuotasControl.find(c=>c.NUMCENS===Number(socio.NUMCENS))||null}/>
        </td>
      </tr>
    );
  })}
</tbody>
              </table>
            </div>
          )}
        </section>

        <section className="border border-zinc-200 bg-white shadow-sm">
  <div className="flex flex-col xl:flex-row xl:items-stretch">

    <div className="grid flex-1 grid-cols-2 divide-x divide-zinc-200 md:grid-cols-4">
      <div className="px-5 py-4">
        <div className="text-xs uppercase text-zinc-500">Ejercicio</div>
        <div className="mt-1 text-lg font-semibold text-zinc-900">
          {ejercicioActual || "-"}
        </div>
      </div>

      <div className="px-5 py-4">
        <div className="text-xs uppercase text-zinc-500">Total cuotas</div>
        <div className="mt-1 text-lg font-semibold text-zinc-900">
          {totalCuotas.toFixed(2)} €
        </div>
      </div>

      <div className="px-5 py-4">
        <div className="text-xs uppercase text-zinc-500">Total pagado</div>
        <div className="mt-1 text-lg font-semibold text-green-700">
          {totalPagado.toFixed(2)} €
        </div>
      </div>

      <div className="px-5 py-4">
        <div className="text-xs uppercase text-zinc-500">Total pendiente</div>
        <div className="mt-1 text-lg font-semibold text-red-700">
          {totalPendiente.toFixed(2)} €
        </div>
      </div>
    </div>

    <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-zinc-200 p-4 xl:border-l xl:border-t-0">

      <Link
        href={`/familias/${familiaAny.ID_Familia}/cuotas`}
        className="whitespace-nowrap bg-red-900 px-4 py-2 text-sm font-medium text-white hover:bg-red-950"
      >
        Ver detalle económico
      </Link>
    </div>

  </div>
</section>
      </main>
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

function EstadoBadge({ estado }: { estado: string }) {
  return (
    <span
      className={
        estado === "Pagada"
          ? "bg-green-100 px-3 py-1 text-xs font-semibold text-green-700"
          : estado === "Parcial"
          ? "bg-yellow-100 px-3 py-1 text-xs font-semibold text-yellow-700"
          : "bg-red-100 px-3 py-1 text-xs font-semibold text-red-700"
      }
    >
      {estado || "-"}
    </span>
  );
}