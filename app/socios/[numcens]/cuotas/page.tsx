import Link from "next/link";
import Sidebar from "@/app/components/Sidebar";
import { supabase } from "@/lib/supabaseClient";
import PrintButton from "@/app/components/PrintButton";
import { FichaSocioV2Provider, HistorialFichaV2 } from "@/app/components/FichaSocioV2";

export default async function CuotasSocioPage({
  params,
  searchParams,
}: {
  params: Promise<{ numcens: string }>;
  searchParams: Promise<{ anterior?: string }>;
}) {
  const { numcens } = await params;
  const { anterior } = await searchParams;

  const { data: socio } = await (supabase as any)

    .from("SOCIOS")
    .select("*")
    .eq("NUMCENS", Number(numcens))
    .single();

    const socioAny = socio as any;
    const esBaja = String(socioAny?.Estado || "").trim().toLowerCase() !== "activo";

  // La consulta del ejercicio migrado es V2 por defecto.
  if (!socioAny) {
    return <div className="flex min-h-screen bg-zinc-100"><Sidebar/><main className="flex-1 p-8">
      <Link href="/" className="text-sm text-red-900">← Volver al listado</Link>
      <p className="mt-4 text-sm">Socio no encontrado.</p>
    </main></div>;
  }
  if (anterior !== "1") {
    return <div className="flex min-h-screen bg-zinc-100">
      <div className="print:hidden"><Sidebar/></div>
      <main className="min-w-0 flex-1 p-8 print:p-0">
        <div className="mx-auto max-w-7xl">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
            <Link href={"/socios/"+numcens} className="text-sm font-medium text-red-900 hover:underline">← Volver a ficha socio</Link>
            <Link href={"/socios/"+numcens+"/cuotas?anterior=1"} className="text-xs text-zinc-600 underline">Consultar sistema anterior</Link>
          </div>
          <FichaSocioV2Provider numcens={Number(numcens)} historial>
            <HistorialFichaV2 nombre={[socioAny.Apellidos,socioAny.Nombre].filter(Boolean).join(", ")} esBaja={esBaja}/>
          </FichaSocioV2Provider>
        </div>
      </main>
    </div>;
  }

  // Solo consulta de la contabilidad original; no registrar ni modificar pagos aquí.


  const { data: cuotas } = await (supabase as any)
  .from("VISTA_CUOTAS_RESUMEN")
    .select("*")
    .eq("NUMCENS", Number(numcens))
    .order("Ejercicio", { ascending: false });

    const { data: formaPago } = await (supabase as any)
  .from("FORMAS_PAGO_SOCIOS")
  .select("*")
  .eq("NUMCENS", Number(numcens))
  .eq("Activo", true)
  .maybeSingle();

  const formaPagoAny = formaPago as any;

  const cuotasAny = (cuotas as any[]) || [];
  
const idsCuotas = cuotasAny.map((c) => c.IDCuotaSocio);

const { data: resumenCuotas } =
  idsCuotas.length > 0
    ? await (supabase as any)
        .from("VISTA_CUOTAS_RESUMEN")
        .select("*")
        .in("IDCuotaSocio", idsCuotas)
    : { data: [] };

const resumenCuotasAny = (resumenCuotas as any[]) || [];

  const { data: plazos } =
    idsCuotas.length > 0
    ? await (supabase as any)
          .from("CUOTAS_PLAZOS")
          .select("*")
          .in("IDCuotaSocio", idsCuotas)
          .order("NumeroPlazo", { ascending: true })
      : { data: [] };

      const plazosAny = (plazos as any[]) || [];

      const idsPlazos = plazosAny.map((p) => p.IDPlazo);

const { data: pagosManuales } =
  idsPlazos.length > 0
  ? await (supabase as any)
        .from("PAGOS_MANUALES_PLAZOS")
        .select(`
          ID,
          IDPlazo,
          ImporteAplicado,
          PAGOS_MANUALES (
            IDPagoManual,
            FechaPago,
            Metodo,
            Observaciones
          )
        `)
        .in("IDPlazo", idsPlazos)
        .order("ID", { ascending: false })
    : { data: [] };

    const pagosManualesAny = (pagosManuales as any[]) || [];

    const { data: aplicacionesRemesa } =
  idsPlazos.length > 0
    ? await (supabase as any)
        .from("REMESAS_APLICACIONES")
        .select("*")
        .in("IDPlazo", idsPlazos)
    : { data: [] };

const aplicacionesRemesaAny = (aplicacionesRemesa as any[]) || [];
const idsRemesas = [
  ...new Set(
    aplicacionesRemesaAny
      .map((r) => r.IDRemesa)
      .filter((id) => id != null)
  ),
];

const { data: fechasRemesas, error: errorFechasRemesas } =
  idsRemesas.length > 0
    ? await (supabase as any)
        .from("REMESAS")
        .select("IDRemesa, FechaVencimiento")
        .in("IDRemesa", idsRemesas)
    : { data: [], error: null };

if (errorFechasRemesas) {
  throw new Error(errorFechasRemesas.message);
}

const mapaFechasRemesas = new Map(
  (fechasRemesas || []).map((r: any) => [
    Number(r.IDRemesa),
    r.FechaVencimiento,
  ])
);
// Consultar si los recibos de las remesas están devueltos
const idsDetallesRemesa = [
  ...new Set(
    aplicacionesRemesaAny
      .map((r) => r.IDDetalleRemesa)
      .filter((id) => id != null)
  ),
];

const { data: detallesRemesa, error: errorDetallesRemesa } =
  idsDetallesRemesa.length > 0
    ? await (supabase as any)
        .from("REMESAS_DETALLE")
        .select("IDDetalleRemesa, Devuelto, Estado")
        .in("IDDetalleRemesa", idsDetallesRemesa)
    : { data: [], error: null };

if (errorDetallesRemesa) {
  throw new Error(errorDetallesRemesa.message);
}

const estadoDetallesRemesa = new Map(
  (detallesRemesa || []).map((d: any) => [
    Number(d.IDDetalleRemesa),
    d.Devuelto === true ||
      String(d.Estado || "").toLowerCase() === "devuelto",
  ])
);

const { data: gastosDevolucion } = await (supabase as any)
  .from("PAGOS_MANUALES")
  .select("*")
  .eq("NUMCENS", Number(numcens))
  .ilike("Observaciones", "%GASTOS DEVOLUCION%")
  .order("FechaPago", { ascending: true });

const gastosDevolucionAny = (gastosDevolucion as any[]) || [];

  function plazosDeCuota(idCuotaSocio: number) {
    return (
      plazosAny.filter(
        (p) => Number(p.IDCuotaSocio) === Number(idCuotaSocio)
      ) || []
    );
  }

  const totalImporte =
  resumenCuotasAny.reduce(
    (acc, cuota) => acc + Number(cuota.ImporteCuota || 0),
    0
  ) || 0;

const totalPagado =
  resumenCuotasAny.reduce(
    (acc, cuota) => acc + Number(cuota.TotalPagado || 0),
    0
  ) || 0;

const totalPendiente =
  resumenCuotasAny.reduce(
    (acc, cuota) => acc + Number(cuota.Pendiente || 0),
    0
  ) || 0;

    function formatearFecha(fecha: string | null) {
      if (!fecha) return "-";
    
      const [year, month, day] = fecha.split("-");
      return `${day}-${month}-${year}`;
    }
    
    function movimientosDePlazo(idPlazo: number) {
      const movimientos: any[] = [];
    
      aplicacionesRemesaAny
  .filter((r) => Number(r.IDPlazo) === Number(idPlazo))
  .forEach((r) => {
    const devuelto =
      estadoDetallesRemesa.get(Number(r.IDDetalleRemesa)) === true;

    movimientos.push({
      fecha: mapaFechasRemesas.get(Number(r.IDRemesa)) || r.FechaAplicacion,
      texto: `Remesa ${r.IDRemesa}`,
      importe: Number(r.ImporteAplicado || 0),
      tipo: "remesa",
      devuelto,
    });
  });
    
      pagosManualesAny
        .filter((p) => Number(p.IDPlazo) === Number(idPlazo))
        .forEach((p) => {
          movimientos.push({
            fecha: p.PAGOS_MANUALES?.FechaPago,
            texto: "Efectivo",
            importe: Number(p.ImporteAplicado || 0),
            tipo: "manual",
            idPagoManual: p.PAGOS_MANUALES?.IDPagoManual,
            observaciones: p.PAGOS_MANUALES?.Observaciones || "",
          });
        });
    
      return movimientos;
    }

    // Conservar todas las aplicaciones individuales en Supabase, pero mostrar
    // un único movimiento por cuota + remesa + estado (cobrado/devuelto).
    // Los pagos manuales, gastos de devolución e intentos sin cobro se mantienen.
    const movimientosSinAgrupar = [
      ...plazosAny.flatMap((plazo) => {
        const movimientos = movimientosDePlazo(plazo.IDPlazo);

        if (plazo.Estado === "Sin cobro") {
          movimientos.push({
            fecha: plazo.FechaVencimiento || plazo.FechaPago || null,
            texto: "Sin cobro",
            importe: 0,
          });
        }

        return movimientos.map((mov) => ({
          ...mov,
          idCuotaSocio: Number(plazo.IDCuotaSocio),
        }));
      }),
      ...gastosDevolucionAny.map((gasto) => ({
        fecha: gasto.FechaPago,
        texto: "Gastos devolución",
        importe: -Number(gasto.Importe || 0),
        tipo: "gasto-devolucion",
      })),
    ];

    const movimientosAgrupados: any[] = [];
    const posicionesRemesas = new Map<string, number>();

    for (const mov of movimientosSinAgrupar) {
      if (mov.tipo !== "remesa") {
        movimientosAgrupados.push(mov);
        continue;
      }

      const clave = `${mov.idCuotaSocio}-${mov.texto}-${mov.devuelto === true ? "devuelto" : "cobrado"}`;
      const posicion = posicionesRemesas.get(clave);

      if (posicion === undefined) {
        posicionesRemesas.set(clave, movimientosAgrupados.length);
        movimientosAgrupados.push({
          ...mov,
          importeCentimos: Math.round(Number(mov.importe || 0) * 100),
        });
      } else {
        movimientosAgrupados[posicion].importeCentimos +=
          Math.round(Number(mov.importe || 0) * 100);
      }
    }

    const movimientosHistorial = movimientosAgrupados
      .map((mov) => mov.tipo === "remesa"
        ? { ...mov, importe: mov.importeCentimos / 100 }
        : mov)
      .sort((a, b) => String(a.fecha || "").localeCompare(String(b.fecha || "")));

const plazosPendientes = plazosAny.filter(
  (plazo) =>
    Number(plazo.Pendiente || 0) > 0 &&
    plazo.Estado !== "Pagado"
);

const totalCuotasPendientes = plazosPendientes.length;

const resumenPendientes = Object.values(
  plazosPendientes.reduce((acc: any, plazo: any) => {
    const importe = Number(plazo.Pendiente || 0).toFixed(2);

    if (!acc[importe]) {
      acc[importe] = {
        importe: Number(plazo.Pendiente || 0),
        cantidad: 0,
      };
    }

    acc[importe].cantidad += 1;

    return acc;
  }, {})
) as any[];

  return (
    <div className="flex min-h-screen bg-zinc-100">
      <div className="print:hidden">
  <Sidebar />
</div>

<main className="min-w-0 flex-1 p-8 print:p-0">
        <div className="mx-auto max-w-7xl">
          <Link
            href={"/socios/" + numcens}
            className="mb-6 inline-block text-sm font-medium text-red-900 hover:text-red-950"
          >
            ← Volver a ficha socio
          </Link>

          <section className="mb-8 border border-zinc-200 bg-white shadow-sm print:mb-4">
  <div className="border-l-4 border-red-900 px-6 py-5 print:border-l-0 print:px-0">
    <div className="flex items-center justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold text-zinc-900">
          Contabilidad anterior · Solo consulta
        </h1>

        <p className="mt-2 text-sm text-zinc-600">
          {socioAny?.Apellidos}, {socioAny?.Nombre} · NUMCENS {numcens}
          <span className={`ml-3 inline-flex items-center gap-1.5 text-xs font-semibold ${esBaja ? "text-red-700" : "text-green-700"}`}>
            <span className={`inline-block h-2.5 w-2.5 rounded-full ${esBaja ? "bg-red-500" : "bg-green-600"}`} />
            {esBaja ? "Baja" : "Activo"}
          </span>
        </p>
      </div>

      <div className="flex gap-2 print:hidden">
        <Link href={"/socios/"+numcens+"/cuotas"} className="border border-zinc-300 px-3 py-2 text-sm font-medium text-red-900">Volver a V2</Link>
        <PrintButton />


      </div>
    </div>
  </div>
</section>

          <div className="mb-3 border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Histórico del sistema anterior, incluidos los datos de 2027 que existían antes de trabajar en paralelo. No refleja los cobros nuevos de V2. Para el saldo actual, vuelve a V2.</div>
          <section className="mb-8 border border-zinc-200 bg-white">
          <div className="grid grid-cols-2 lg:grid-cols-5">
          <Resumen
  label="Ejercicio"
  value={cuotasAny[0]?.Ejercicio || "-"}
/>
              <Resumen
                label="Total cuotas"
                value={esBaja ? "—" : `${totalImporte.toFixed(2)} €`}
              />
              <Resumen
                label="Total pagado"
                value={`${totalPagado.toFixed(2)} €`}
                color={esBaja ? undefined : "green"}
              />
              <Resumen
                label="Total pendiente"
                value={esBaja ? "—" : `${totalPendiente.toFixed(2)} €`}
                color={esBaja ? undefined : "red"}
              />
              <Resumen
  label="Método/plazos"
  value={
    formaPagoAny?.Metodo?.toLowerCase() === "efectivo"
      ? "Efectivo"
      : `${formaPagoAny?.Metodo || "-"} · ${
          formaPagoAny?.NumeroPlazos || "-"
        } plazo${Number(formaPagoAny?.NumeroPlazos || 0) === 1 ? "" : "s"}`
  }
/>
            </div>
          
          </section>
          <div className={`mb-8 grid gap-4 ${esBaja ? "" : "lg:grid-cols-5"}`}>
          <section className={`min-w-0 border border-zinc-200 bg-white ${esBaja ? "" : "lg:col-span-3"}`}>
  <div className="bg-zinc-100 px-4 py-3">
    <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-700">
      Pagos realizados
    </h2>
    <p className="text-xs text-zinc-500">
      Remesas, efectivo e intentos sin cobro
    </p>
  </div>

  <div className="overflow-x-auto">
    {movimientosHistorial.length === 0 ? (
      <p className="px-4 py-3 text-sm text-zinc-500">
        Todavía no hay movimientos registrados.
      </p>
    ) : (
      <table className="w-full min-w-[590px] border-collapse text-xs">
        <thead className="border-y border-zinc-200 bg-zinc-50 text-left uppercase text-zinc-600">
          <tr>
            <th className="whitespace-nowrap px-3 py-2 font-semibold">Fecha</th>
            <th className="px-3 py-2 font-semibold">Tipo</th>
            <th className="px-3 py-2 font-semibold">Referencia</th>
            <th className="whitespace-nowrap px-3 py-2 text-right font-semibold">Importe</th>
            <th className="px-3 py-2 text-center font-semibold">Estado</th>
            <th className="px-3 py-2 text-center font-semibold print:hidden">Acción</th>
          </tr>
        </thead>
        <tbody>
          {movimientosHistorial.map((mov, idx) => {
            const esSinCobro = mov.texto === "Sin cobro";
            const esDevuelto = mov.tipo === "remesa" && mov.devuelto;
            const esGasto = mov.tipo === "gasto-devolucion";
            const tipo =
              mov.tipo === "remesa"
                ? "Remesa"
                : mov.tipo === "manual"
                ? "Efectivo"
                : esGasto
                ? "Gasto"
                : "Intento";
            const referencia =
              mov.tipo === "manual"
                ? "Entrega a cuenta"
                : mov.texto;
            const estado = esDevuelto
              ? "Devuelto"
              : esSinCobro
              ? "Sin cobro"
              : esGasto
              ? "Registrado"
              : "Cobrado";
            const colorEstado = esBaja
              ? "text-zinc-500"
              : esDevuelto || esGasto
              ? "text-red-700"
              : esSinCobro
              ? "text-amber-700"
              : "text-green-700";

            return (
              <tr key={idx} className="border-b border-zinc-100 hover:bg-zinc-50">
                <td className="whitespace-nowrap px-3 py-2 text-zinc-700">
                  {formatearFecha(mov.fecha)}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-zinc-900">{tipo}</td>
                <td className="px-3 py-2 text-zinc-700">{referencia}</td>
                <td className={`whitespace-nowrap px-3 py-2 text-right font-medium ${colorEstado}`}>
                  {Number(mov.importe || 0).toFixed(2)} €
                </td>
                <td className={`whitespace-nowrap px-3 py-2 text-center font-medium ${colorEstado}`}>
                  {estado}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-center print:hidden">
                  <span className="text-zinc-400">Solo consulta</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    )}
  </div>
</section>

{!esBaja && (
<section className="min-w-0 border border-zinc-200 bg-white lg:col-span-2">
  <div className="bg-zinc-100 px-4 py-3">
    <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-700">
      Cuotas pendientes recalculadas
    </h2>
    <p className="text-xs text-zinc-500">
      Resumen actual según pagos realizados y cuotas pendientes
    </p>
  </div>

  <div className="p-4">
  {formaPagoAny?.Metodo?.toLowerCase() === "efectivo" ? (
    totalPendiente <= 0 ? (
      <p className="text-sm font-medium text-green-700">
        Cuota completamente pagada.
      </p>
    ) : (
      <p className="text-sm font-medium text-red-700">
        Pendiente de pago: {totalPendiente.toFixed(2)} €
      </p>
    )
  ) : totalCuotasPendientes === 0 ? (
    <p className="text-sm font-medium text-green-700">
      No quedan cuotas pendientes.
    </p>
  ) : (
    <div className="space-y-2 text-sm">
      {resumenPendientes.map((grupo) => (
        <p key={grupo.importe}>
          {grupo.cantidad} cuota
          {grupo.cantidad === 1 ? "" : "s"} pendiente
          {grupo.cantidad === 1 ? "" : "s"} de{" "}
          <span className="font-medium">
            {Number(grupo.importe || 0).toFixed(2)} €
          </span>
        </p>
      ))}
    </div>
  )}
</div>
</section>
)}
</div>

        </div>
      </main>
    </div>
  );
}

function Resumen({
  label,
  value,
  color,
}: {
  label: string;
  value: any;
  color?: "green" | "red";
}) {
  return (
    <div className="border-r border-b border-zinc-200">
      <div className="bg-zinc-100 px-4 py-2 text-xs font-medium uppercase text-zinc-600">
        {label}
      </div>

      <div
        className={
          "bg-white px-4 py-3 text-sm font-medium " +
          (color === "green"
            ? "text-green-700"
            : color === "red"
            ? "text-red-700"
            : "text-zinc-900")
        }
      >
        {value}
      </div>
    </div>
  );
}

function EstadoBadge({ estado }: { estado: string }) {
  const color =
    estado === "Pagada" || estado === "Pagado"
      ? "bg-green-500"
      : estado === "Parcial" || estado === "En remesa"
      ? "bg-yellow-500"
      : estado === "Devuelto"
      ? "bg-red-500"
      : "bg-zinc-300";

  return (
    <div
      className="flex items-center justify-center"
      title={estado || "Sin estado"}
    >
      <span className={`h-5 w-5 rounded-full ${color}`} />
    </div>
  );
}