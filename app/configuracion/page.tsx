"use client";

import React, { useEffect, useRef, useState } from "react";
import Sidebar from "../components/Sidebar";
import { createBrowserClient } from "@supabase/ssr";

const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

type Ejercicio = { Ejercicio: number; Activo: boolean };
type Tarifa = {
  IDCuota: string;
  CodigoCuota: string | null;
  Descripcion: string | null;
  Importe: number | string;
  Comision: string;
  ConLoteria: boolean | null;
  EsBanda: boolean | null;
  EsMayor70: boolean | null;
  EdadMin: number | null;
  EdadMax: number | null;
  NumMiembrosMin: number | null;
  NumMiembrosMax: number | null;
  SociosActivos: number;
  ImportesPersonalizados: number;
};
type Edicion = { tarifa: Tarifa | null; nombre: string; importe: string };

const btn = "border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-50 disabled:opacity-40";
const btnRojo = "bg-red-900 px-3 py-2 text-sm font-medium text-white hover:bg-red-950 disabled:opacity-40";
const campo = "w-full border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-red-900";
const celda = "border-t border-zinc-200 px-3 py-1.5";
const euros = (n: number | string) =>
  Number(n).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
function nombreTarifa(t: Tarifa) {
  return t.Descripcion?.trim() || t.CodigoCuota || t.IDCuota;
}
function rango(min: number | null, max: number | null) {
  if (min == null && max == null) return "—";
  if (min == null) return "≤ " + max;
  if (max == null) return "≥ " + min;
  return min === max ? String(min) : min + "–" + max;
}
function normalizar(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export default function ConfiguracionPage() {
  const [ejercicios, setEjercicios] = useState<Ejercicio[]>([]);
  const [ejercicio, setEjercicio] = useState<number | null>(null);
  const [tarifas, setTarifas] = useState<Tarifa[]>([]);
  const [editable, setEditable] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [errorModal, setErrorModal] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const consultaRef = useRef(0);

  async function cargarEjercicios() {
    setCargando(true);
    setError("");
    try {
      const { data, error: e } = await (supabase as any)
        .from("EJERCICIOS")
        .select("Ejercicio,Activo")
        .order("Ejercicio", { ascending: false });
      if (e) throw e;
      const lista: Ejercicio[] = data || [];
      setEjercicios(lista);
      const elegido = lista.find((x) => x.Activo)?.Ejercicio ?? lista[0]?.Ejercicio ?? null;
      setEjercicio(elegido);
      if (elegido === null) setCargando(false);
    } catch (e: any) {
      setError(e?.message || "No se han podido cargar los ejercicios.");
      setCargando(false);
    }
  }

  async function cargarTarifas(anio: number) {
    const consulta = ++consultaRef.current;
    setCargando(true);
    setEditable(false);
    setError("");
    try {
      const { data, error: e } = await (supabase as any).rpc(
        "contabilidad_v2_tarifas", { p_ejercicio: anio }
      );
      if (consulta !== consultaRef.current) return;
      if (e) throw e;
      setTarifas(data?.tarifas || []);
      setEditable(data?.editable === true);
    } catch (e: any) {
      if (consulta !== consultaRef.current) return;
      setTarifas([]);
      setError(e?.message || "No se han podido cargar las tarifas.");
    } finally {
      if (consulta === consultaRef.current) setCargando(false);
    }
  }

  useEffect(() => { void cargarEjercicios(); }, []);
  useEffect(() => {
    if (ejercicio !== null) void cargarTarifas(ejercicio);
    return () => { consultaRef.current++; };
  }, [ejercicio]);

  function abrir(t: Tarifa | null) {
    if (!editable || guardando || cargando) return;
    setMensaje("");
    setErrorModal("");
    setEdicion({
      tarifa: t,
      nombre: t ? nombreTarifa(t) : "",
      importe: t ? Number(t.Importe).toFixed(2) : "",
    });
  }

  const importe = edicion && edicion.importe.trim() !== ""
    ? Number(edicion.importe.replace(",", ".")) : NaN;
  const importeValido = Number.isFinite(importe) && importe >= 0
    && edicion !== null && /^\d+(?:[.,]\d{1,2})?$/.test(edicion.importe.trim());
  const cambioImporte = Boolean(edicion?.tarifa && importe !== Number(edicion.tarifa.Importe));

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!edicion || !editable || ejercicio === null || guardando) return;
    if (!edicion.nombre.trim() || !importeValido) {
      setErrorModal("Introduce un nombre y un importe válido con hasta dos decimales.");
      return;
    }
    const t = edicion.tarifa;
    if (t && cambioImporte) {
      const especiales = Number(t.ImportesPersonalizados);
      const aviso = especiales > 0
        ? `\n\n${especiales} socios tienen actualmente un importe distinto al de la tarifa. También se reemplazará por el nuevo importe.`
        : "";
      if (!confirm(
        `¿Cambiar ${euros(t.Importe)} por ${euros(importe)} para esta tarifa?\n\nSe actualizará la cuota anual de los ${t.SociosActivos} socios activos que la tienen asignada. No se modificarán sus pagos ni los recibos ya preparados.${aviso}`
      )) return;
    }
    setGuardando(true);
    setErrorModal("");
    setMensaje("");
    try {
      const { data, error: e2 } = await (supabase as any).rpc(
        "contabilidad_v2_guardar_tarifa",
        {
          p_ejercicio: ejercicio,
          p_id_tarifa: t?.IDCuota ?? null,
          p_descripcion: edicion.nombre.trim(),
          p_importe: importe,
          p_descripcion_anterior: t?.Descripcion ?? null,
          p_importe_anterior: t ? Number(t.Importe) : null,
          p_socios_esperados: t ? Number(t.SociosActivos) : null,
          p_personalizados_esperados: t ? Number(t.ImportesPersonalizados) : null,
          p_confirmar_importes: cambioImporte,
        }
      );
      if (e2) throw e2;
      setEdicion(null);
      setMensaje(data?.creada
        ? "Tarifa creada. Ya puedes asignarla desde Contabilidad → Cuotas."
        : cambioImporte
          ? `Tarifa guardada. ${data?.actualizados ?? 0} cuotas actualizadas en V2.`
          : "Nombre de la tarifa guardado.");
      await cargarTarifas(ejercicio);
    } catch (e2: any) {
      setErrorModal(e2?.message || "No se ha podido guardar la tarifa.");
    } finally {
      setGuardando(false);
    }
  }

  const visibles = tarifas.filter((t) =>
    normalizar(`${nombreTarifa(t)} ${t.CodigoCuota ?? ""} ${t.Comision}`)
      .includes(normalizar(busqueda.trim()))
  );

  return (
    <div className="flex min-h-screen bg-zinc-100">
      <Sidebar />
      <main className="min-w-0 flex-1 p-6">
        <div className="mx-auto max-w-7xl">
          <section className="mb-5 border border-zinc-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-l-4 border-red-900 px-5 py-4">
              <div>
                <h1 className="text-xl font-bold text-zinc-900">Configuración</h1>
                <p className="mt-1 text-sm text-zinc-600">Tarifas de socios</p>
              </div>
              <a className={btn} href="/contabilidad-v2?tab=cuotas">Ir a Cuotas</a>
            </div>
          </section>

          {error && <div role="alert" className="mb-3 border border-red-200 bg-red-50 p-3 text-sm text-red-900">{error}</div>}
          {mensaje && <div role="status" className="mb-3 border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{mensaje}</div>}

          <section className="border border-zinc-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-50 p-3">
              <h2 className="text-sm font-bold text-zinc-800">Tarifas ({visibles.length})</h2>
              <div className="flex flex-wrap items-center gap-2">
                <input className="border border-zinc-300 px-3 py-2 text-sm" placeholder="Buscar tarifa..." value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
                <select
                  aria-label="Ejercicio"
                  className="border border-zinc-300 bg-white px-3 py-2 text-sm"
                  value={ejercicio ?? ""}
                  disabled={guardando}
                  onChange={(e) => {
                    setTarifas([]);
                    setEditable(false);
                    setMensaje("");
                    setEjercicio(Number(e.target.value));
                  }}
                >
                  {ejercicio === null && <option value="">Ejercicio</option>}
                  {ejercicios.map((x) => <option key={x.Ejercicio} value={x.Ejercicio}>{x.Ejercicio}{x.Activo ? " · Activo" : ""}</option>)}
                </select>
                <button className={btn} disabled={guardando || cargando} onClick={() => ejercicio === null ? void cargarEjercicios() : void cargarTarifas(ejercicio)}>Actualizar</button>
                <button className={btnRojo} disabled={!editable || cargando || guardando} onClick={() => abrir(null)}>+ Añadir tarifa</button>
              </div>
            </div>
            {!cargando && !editable && !error && <p className="border-t border-zinc-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">Ejercicio de consulta. Solo se puede editar el ejercicio activo migrado a V2.</p>}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead className="bg-zinc-100 text-left text-xs text-zinc-700">
                  <tr>
                    <th className="px-3 py-2">Código</th>
                    <th className="px-3 py-2">Nombre de la tarifa</th>
                    <th className="px-3 py-2">Comisión</th>
                    <th className="px-3 py-2 text-center">Lotería</th>
                    <th className="px-3 py-2 text-center">Banda</th>
                    <th className="px-3 py-2 text-center">+70</th>
                    <th className="px-3 py-2 text-center">Edad</th>
                    <th className="px-3 py-2 text-center">Miembros</th>
                    <th className="px-3 py-2 text-right">Socios activos</th>
                    <th className="px-3 py-2 text-right">Importe</th>
                    <th className="px-3 py-2 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {cargando ? <tr><td colSpan={11} className="p-5 text-center text-zinc-500">Cargando tarifas...</td></tr>
                    : visibles.length === 0 ? <tr><td colSpan={11} className="p-5 text-center text-zinc-500">No hay tarifas para mostrar.</td></tr>
                    : visibles.map((t) => {
                      const manual = t.Comision?.trim().toUpperCase() === "MANUAL";
                      return <tr key={t.IDCuota} className="hover:bg-red-50">
                        <td className={celda + " text-xs text-zinc-600"} title={t.CodigoCuota || t.IDCuota}>{manual ? "Manual" : t.CodigoCuota || t.IDCuota}</td>
                        <td className={celda + " font-medium"}>{nombreTarifa(t)}</td>
                        <td className={celda}>{manual ? "Manual" : t.Comision}</td>
                        <td className={celda + " text-center"}>{t.ConLoteria ? "Sí" : "No"}</td>
                        <td className={celda + " text-center"}>{t.EsBanda ? "Sí" : "No"}</td>
                        <td className={celda + " text-center"}>{t.EsMayor70 ? "Sí" : "No"}</td>
                        <td className={celda + " text-center whitespace-nowrap"}>{rango(t.EdadMin,t.EdadMax)}</td>
                        <td className={celda + " text-center whitespace-nowrap"}>{rango(t.NumMiembrosMin,t.NumMiembrosMax)}</td>
                        <td className={celda + " text-right tabular-nums"}>{t.SociosActivos}</td>
                        <td className={celda + " text-right font-semibold whitespace-nowrap tabular-nums"}>{euros(t.Importe)}</td>
                        <td className={celda + " text-center"}>
                          <button
                            disabled={!editable || guardando}
                            className="text-sm font-medium text-red-900 hover:underline disabled:text-zinc-400 disabled:no-underline"
                            onClick={() => abrir(t)}
                          >Editar</button>
                        </td>
                      </tr>;
                    })}
                </tbody>
              </table>
            </div>
          </section>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border border-zinc-200 bg-white p-3 text-sm">
            <div>
              <p className="font-medium text-zinc-800">Asignar o cambiar tarifa a un socio</p>
              <p className="mt-1 text-xs text-zinc-600">También para tarifas especiales y de cargo.</p>
            </div>
            <a href="/contabilidad-v2?tab=cuotas" className={btn}>Gestionar cuotas</a>
          </div>
        </div>
      </main>

      {edicion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !guardando && setEdicion(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="titulo-tarifa" className="w-full max-w-lg border border-zinc-300 bg-white p-5 shadow-lg" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between gap-2 border-b border-zinc-200 pb-3">
              <h2 id="titulo-tarifa" className="text-base font-bold text-red-900">
                {edicion.tarifa ? "Editar tarifa" : "Añadir tarifa"} · {ejercicio}
              </h2>
              <button type="button" className={btn} disabled={guardando} onClick={() => setEdicion(null)}>Cerrar</button>
            </div>
            <form onSubmit={guardar} className="space-y-3">
              <label className="block text-sm font-medium text-zinc-700">
                Nombre de la tarifa
                <input autoFocus required maxLength={120} className={campo + " mt-1"} value={edicion.nombre} disabled={guardando} onChange={(e) => setEdicion({ ...edicion, nombre: e.target.value })} />
              </label>
              <label className="block text-sm font-medium text-zinc-700">
                Importe anual (€)
                <input required inputMode="decimal" className={campo + " mt-1"} value={edicion.importe} disabled={guardando} onChange={(e) => setEdicion({ ...edicion, importe: e.target.value })} placeholder="0,00" />
              </label>
              {!edicion.tarifa ? (
                <p className="bg-zinc-50 p-3 text-xs text-zinc-600">Se creará una tarifa de asignación manual. Podrás seleccionarla en la ficha del socio o en Cuotas. No se asignará automáticamente a ningún socio.</p>
              ) : (
                <div className="bg-zinc-50 p-3 text-sm text-zinc-700">
                  <p>Socios activos asignados: <strong>{edicion.tarifa.SociosActivos}</strong></p>
                  {cambioImporte && importeValido ? <>
                    <p className="mt-1 text-xs">Si guardas este importe, se actualizarán sus cuotas anuales. Los pagos anteriores y las remesas ya preparadas se mantendrán.</p>
                    {edicion.tarifa.ImportesPersonalizados > 0 && <p className="mt-2 text-xs font-medium text-amber-900">{edicion.tarifa.ImportesPersonalizados} cuotas tienen un importe distinto del catálogo y también se actualizarán.</p>}
                  </> : <p className="mt-1 text-xs">Cambiar únicamente el nombre no modifica los importes ni los cobros.</p>}
                </div>
              )}
              {errorModal && <p role="alert" className="border border-red-200 bg-red-50 p-3 text-sm text-red-900">{errorModal}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" className={btn} disabled={guardando} onClick={() => setEdicion(null)}>Cancelar</button>
                <button type="submit" className={btnRojo} disabled={guardando || !importeValido || !edicion.nombre.trim()}>{guardando ? "Guardando..." : "Guardar"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
