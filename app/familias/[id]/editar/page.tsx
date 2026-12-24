"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import Sidebar from "../../../components/Sidebar";
import { createBrowserClient } from "@supabase/ssr";
const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

export default function EditarFamiliaPage() {
  const params = useParams();
  const router = useRouter();

  const id = params.id as string;

  const [familia, setFamilia] = useState<any>(null);
  const [nombre, setNombre] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    async function cargarFamilia() {
      const { data } = await (supabase as any)
        .from("FAMILIAS")
        .select("*")
        .eq("ID_Familia", Number(id))
        .single();

      if (data) {
        setFamilia(data);
        setNombre((data as any).Nombre_Familia || "");
      }
    }

    cargarFamilia();
  }, [id]);

  async function guardarCambios(
    e: React.FormEvent
  ) {
    e.preventDefault();
    if (guardando || !nombre.trim()) return;
    setGuardando(true);
    try {
      const {data:ejercicio,error:e} = await supabase.from("EJERCICIOS").select("Ejercicio").eq("Activo",true).single();
      if(e)throw e;
      const {error} = await (supabase as any).rpc("contabilidad_v2_renombrar_familia",{
        p_ejercicio:Number(ejercicio.Ejercicio),p_familia:Number(id),
        p_nombre_anterior:familia.Nombre_Familia??null,p_nombre:nombre
      });
      if(error)throw error;
      router.push("/familias/"+id);
      router.refresh();
    } catch (e:any) {
      alert(e?.message||"No se pudo guardar la familia.");
    } finally {setGuardando(false);}
  }

  if (!familia) {
    return (
      <div className="p-10">
        Cargando familia...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-zinc-100">
      <Sidebar />

      <main className="min-w-0 flex-1 p-8">
        <div className="mx-auto max-w-4xl">
          <Link
            href={`/familias/${id}`}
            className="mb-6 inline-block text-sm font-medium text-red-900 hover:text-red-950"
          >
            ← Volver a familia
          </Link>

          <section className="mb-8 border border-zinc-200 bg-white shadow-sm">
            <div className="border-l-4 border-red-900 px-6 py-5">
              <h1 className="text-2xl font-bold text-zinc-900">
                Editar familia
              </h1>

              <p className="mt-2 text-sm text-zinc-600">
                ID familia {id}
              </p>
            </div>
          </section>

          <form
            onSubmit={guardarCambios}
            className="border border-zinc-200 bg-white"
          >
            <div className="bg-zinc-100 px-4 py-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-700">
                Datos familia
              </h2>
            </div>

            <div className="p-4">
              <label className="mb-2 block text-xs font-medium uppercase text-zinc-500">
                Nombre familia
              </label>

              <input
                value={nombre}
                onChange={(e) =>
                  setNombre(e.target.value)
                }
                className="w-full border border-zinc-300 bg-white px-4 py-2 text-sm outline-none focus:border-red-900"
              />
            </div>

            <div className="flex justify-end gap-3 border-t border-zinc-200 p-4">
              <Link
                href={`/familias/${id}`}
                className="border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
              >
                Cancelar
              </Link>

              <button
                type="submit"
                disabled={guardando}
                className="bg-red-900 px-4 py-2 text-sm font-medium text-white hover:bg-red-950 disabled:opacity-50"
              >
                {guardando
                  ? "Guardando..."
                  : "Guardar cambios"}
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}