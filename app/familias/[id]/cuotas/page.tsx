import Link from "next/link";
import Sidebar from "@/app/components/Sidebar";
import { CuotasFamiliaV2 } from "@/app/components/FichaSocioV2";

export default async function CuotasFamiliaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return <div className="flex min-h-screen bg-zinc-100">
    <div className="print:hidden"><Sidebar/></div>
    <main className="min-w-0 flex-1 p-8 print:p-0">
      <div className="mx-auto max-w-7xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <Link href={"/familias/"+id} className="text-sm font-medium text-red-900 hover:underline">← Volver a familia</Link>
        </div>
        <CuotasFamiliaV2 idFamilia={Number(id)}/>
      </div>
    </main>
  </div>;
}
