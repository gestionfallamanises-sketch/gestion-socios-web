import Link from "next/link";
import Sidebar from "@/app/components/Sidebar";
import { supabase } from "@/lib/supabaseClient";
import { FichaSocioV2Provider, HistorialFichaV2 } from "@/app/components/FichaSocioV2";

export default async function CuotasSocioPage({
  params,
}: {
  params: Promise<{ numcens: string }>;
}) {
  const { numcens } = await params;

  const { data: socio } = await (supabase as any)
    .from("SOCIOS")
    .select("*")
    .eq("NUMCENS", Number(numcens))
    .single();

  const socioAny = socio as any;
  const esBaja = String(socioAny?.Estado || "").trim().toLowerCase() !== "activo";

  // La ficha económica consulta exclusivamente Contabilidad V2.
  if (!socioAny) {
    return <div className="flex min-h-screen bg-zinc-100"><Sidebar/><main className="flex-1 p-8">
      <Link href="/" className="text-sm text-red-900">← Volver al listado</Link>
      <p className="mt-4 text-sm">Socio no encontrado.</p>
    </main></div>;
  }
  return <div className="flex min-h-screen bg-zinc-100">
    <div className="print:hidden"><Sidebar/></div>
    <main className="min-w-0 flex-1 p-8 print:p-0">
      <div className="mx-auto max-w-7xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <Link href={"/socios/"+numcens} className="text-sm font-medium text-red-900 hover:underline">← Volver a ficha socio</Link>
        </div>
        <FichaSocioV2Provider numcens={Number(numcens)} historial>
          <HistorialFichaV2 nombre={[socioAny.Apellidos,socioAny.Nombre].filter(Boolean).join(", ")} esBaja={esBaja}/>
        </FichaSocioV2Provider>
      </div>
    </main>
  </div>;
}
