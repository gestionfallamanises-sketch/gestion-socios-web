"use client";

import React, { useEffect, useRef, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

type Sorteo = "Navidad" | "Niño";
type Tipo = "FALLA" | "VIRGEN";
type ResumenPremio = {
  Tipo: Tipo;
  PremioPorPapeleta: number | string;
  CantidadPagada: number;
  TotalPagado: number | string;
};
type RegistroPremio = {
  ID: number;
  Serie: number;
  Importe: number | string;
  FechaPago: string;
  FechaRegistro: string;
  Observaciones: string | null;
  FechaAnulacion: string | null;
  MotivoAnulacion: string | null;
};

const euros = (n: number | string) =>
  new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(Number(n));
const hoyMadrid = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const fecha = (s: string) => s.slice(0, 10).split("-").reverse().join("/");
const campo = "w-full border border-zinc-300 bg-white px-2 py-2 text-sm outline-none focus:border-red-900";
const boton = "border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-zinc-50 disabled:opacity-40";
const celda = "border-b border-zinc-200 px-2 py-1.5 align-middle text-xs";
const cab = "bg-zinc-100 px-2 py-2 text-left text-xs font-semibold";

function interpretarSeries(texto: string): { series: number[]; error: string | null } {
  const partes = texto.split(/[,/;\n]+/).map(x => x.trim()).filter(Boolean);
  if (!partes.length) return { series: [], error: null };
  const serie = new Set<number>();
  for (const parte of partes) {
    const m = parte.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) return { series: [], error: "Numeración incorrecta: " + parte };
    const a = Number(m[1]), b = Number(m[2] ?? m[1]);
    if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 1 || b < a || b > 2147483646)
      return { series: [], error: "Intervalo incorrecto: " + parte };
    if (b - a + 1 > 1000) return { series: [], error: "Registra como máximo 1.000 papeletas por operación." };
    for (let n = a; n <= b; n++) {
      if (serie.has(n)) return { series: [], error: "Número repetido en esta selección: " + n };
      serie.add(n);
      if (serie.size > 1000) return { series: [], error: "Registra como máximo 1.000 papeletas por operación." };
    }
  }
  return { series: [...serie].sort((a,b) => a-b), error: null };
}

// Totales calculados en la base de datos, no limitados a la página del historial.
export function useResumenPremios(sorteo: Sorteo, ejercicio: number | null) {
  const [datos, setDatos] = useState<ResumenPremio[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let activo = true;
    if (!ejercicio) {
      setDatos([]); setError(""); setCargando(false);
      return;
    }
    setCargando(true); setError(""); setDatos([]);
    async function consultar() {
      try {
        const { data, error: err } = await (supabase as any).rpc("loteria_premios_resumen", {
          p_sorteo: sorteo, p_ejercicio: ejercicio,
        });
        if (err) throw new Error(err.message);
        if (!Array.isArray(data)) throw new Error("No se han recibido los totales de premios.");
        if (activo) setDatos(data as ResumenPremio[]);
      } catch (e) {
        if (activo) setError(e instanceof Error ? e.message : "Error consultando los premios.");
      } finally {
        if (activo) setCargando(false);
      }
    }
    void consultar();
    return () => { activo = false; };
  }, [sorteo, ejercicio, revision]);
  return { datos, cargando, error, recargar: () => setRevision(v => v + 1) };
}

export default function ControlPremiosModal({
  sorteo, ejercicio, resumen, cargandoResumen, errorResumen, onClose, onCambio
}: {
  sorteo: Sorteo; ejercicio: number | null; resumen: ResumenPremio[];
  cargandoResumen: boolean; errorResumen: string;
  onClose: () => void; onCambio: () => void;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [tipo, setTipo] = useState<Tipo>("FALLA");
  const [texto, setTexto] = useState("");
  const [fechaPago, setFechaPago] = useState(hoyMadrid);
  const [observaciones, setObservaciones] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [mostrarAnuladas, setMostrarAnuladas] = useState(false);
  const [pagina, setPagina] = useState(0);
  const [revision, setRevision] = useState(0);
  const [historial, setHistorial] = useState<RegistroPremio[]>([]);
  const [cantidadHistorial, setCantidadHistorial] = useState(0);
  const [cargandoHistorial, setCargandoHistorial] = useState(true);
  const [errorHistorial, setErrorHistorial] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const limite = 100;
  const r = resumen.find(x => x.Tipo === tipo);
  const premio = Number(r?.PremioPorPapeleta ?? 0);
  const premioCent = Math.round(premio * 100);
  const lote = interpretarSeries(texto);
  const total = lote.series.length * premioCent / 100;
  const serieBuscada = busqueda.trim() ? Number(busqueda.trim()) : null;
  const busquedaValida = serieBuscada === null || (/^\d+$/.test(busqueda.trim()) && Number.isSafeInteger(serieBuscada) && serieBuscada > 0 && serieBuscada <= 2147483646);
  const puedeRegistrar = !!ejercicio && !!r && !cargandoResumen && !errorResumen &&
    Number.isFinite(premio) && premioCent > 0 && !lote.error && lote.series.length > 0 &&
    fechaPago && fechaPago <= hoyMadrid() && !guardando;

  useEffect(() => {
    const d = dialogo.current;
    d?.showModal();
    return () => { if (d?.open) d.close(); };
  }, []);

  useEffect(() => {
    let activo = true;
    if (!ejercicio || !busquedaValida) {
      setHistorial([]); setCantidadHistorial(0); setCargandoHistorial(false);
      return;
    }
    setCargandoHistorial(true); setErrorHistorial(""); setHistorial([]);
    async function consultar() {
      try {
        const { data, error: err } = await (supabase as any).rpc("loteria_premios_historial", {
          p_sorteo: sorteo, p_ejercicio: ejercicio, p_tipo: tipo,
          p_serie: serieBuscada, p_anuladas: mostrarAnuladas, p_offset: pagina * limite, p_limite: limite,
        });
        if (err) throw new Error(err.message);
        if (!data || !Array.isArray(data.filas)) throw new Error("No se ha podido consultar el historial.");
        if (activo) { setHistorial(data.filas); setCantidadHistorial(Number(data.total)); }
      } catch (e) {
        if (activo) { setErrorHistorial(e instanceof Error ? e.message : "Error consultando el historial."); setCantidadHistorial(0); }
      } finally {
        if (activo) setCargandoHistorial(false);
      }
    }
    void consultar();
    return () => { activo = false; };
  }, [sorteo, ejercicio, tipo, serieBuscada, busquedaValida, mostrarAnuladas, pagina, revision]);

  function cambiarTipo(nuevo: Tipo) {
    if (guardando || nuevo === tipo) return;
    if (texto.trim() && !window.confirm("¿Cambiar de tipo? Se borrarán las series todavía sin registrar.")) return;
    setTipo(nuevo); setTexto(""); setBusqueda(""); setPagina(0); setError(""); setMensaje("");
  }

  async function registrar() {
    if (!puedeRegistrar || !ejercicio || guardando) return;
    if (!window.confirm("¿Registrar " + lote.series.length + " papeleta(s) de " + tipo + " como pagadas por " + euros(total) + "? Confirma únicamente el dinero que has entregado.")) return;
    setGuardando(true); setError(""); setMensaje("");
    try {
      const { data, error: err } = await (supabase as any).rpc("loteria_premios_registrar", {
        p_sorteo: sorteo, p_ejercicio: ejercicio, p_tipo: tipo, p_series: lote.series,
        p_fecha: fechaPago, p_premio_esperado: premio, p_observaciones: observaciones.trim() || null,
        p_operacion: crypto.randomUUID(),
      });
      if (err) throw new Error(err.message);
      if (Number(data) !== lote.series.length) throw new Error("No se ha podido comprobar el resultado. Actualiza el historial antes de repetir.");
      setMensaje("Registradas " + data + " papeletas · " + euros(total) + " pagados.");
      setTexto(""); setObservaciones(""); setBusqueda(""); setPagina(0);
      onCambio(); setRevision(v => v+1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se ha podido registrar el pago. Actualiza antes de repetir.");
    } finally { setGuardando(false); }
  }

  async function anular(fila: RegistroPremio) {
    if (guardando || !ejercicio || fila.FechaAnulacion) return;
    const motivo = window.prompt("¿Anular el pago de la serie " + fila.Serie + " (" + euros(fila.Importe) + ")? Hazlo solo si el registro era erróneo o se ha recuperado el dinero. Escribe el motivo:");
    if (motivo === null) return;
    if (!motivo.trim()) { setError("Indica el motivo de la anulación."); return; }
    setGuardando(true); setError(""); setMensaje("");
    try {
      const { error: err } = await (supabase as any).rpc("loteria_premios_anular", {
        p_sorteo: sorteo, p_ejercicio: ejercicio, p_id: fila.ID, p_motivo: motivo.trim(),
      });
      if (err) throw new Error(err.message);
      setMensaje("Registro de la serie " + fila.Serie + " anulado.");
      setPagina(0); onCambio(); setRevision(v => v+1);
    } catch(e) { setError(e instanceof Error ? e.message : "No se pudo anular el registro."); }
    finally { setGuardando(false); }
  }

  const paginas = Math.max(1, Math.ceil(cantidadHistorial / limite));

  return (
    <dialog ref={dialogo} onCancel={e=>{ e.preventDefault(); if(!guardando)onClose(); }} className="fixed inset-0 m-auto max-h-[92vh] w-[96vw] max-w-5xl overflow-auto border-0 bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-black/50">
      <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-white p-3">
        <div><h2 className="text-base font-bold text-red-900">Control premios · {sorteo}</h2><p className="text-xs text-zinc-500">Ejercicio {ejercicio ?? "—"}</p></div>
        <div className="flex items-center gap-2"><button type="button" className={boton} disabled={guardando} onClick={()=>{onCambio();setRevision(v=>v+1);}}>Actualizar</button><button type="button" className={boton} disabled={guardando} onClick={onClose}>Cerrar</button></div>
      </div>
      <div className="space-y-3 p-3">
        <div className="flex flex-wrap items-center gap-2">
          {(["FALLA","VIRGEN"] as Tipo[]).map(t=><button type="button" key={t} disabled={guardando} className={"px-4 py-2 text-sm font-semibold "+(tipo===t?(t==="FALLA"?"bg-red-900 text-white":"bg-blue-900 text-white"):"border border-zinc-300 bg-white text-zinc-700")} onClick={()=>cambiarTipo(t)}>{t==="FALLA"?"Falla":"Virgen"}</button>)}
          <div className="ml-auto flex flex-wrap items-center gap-4 text-sm">
            <span>Papeletas cobradas: <strong>{r?.CantidadPagada ?? "—"}</strong></span>
            <span>Total pagado: <strong className="text-red-900">{r?euros(r.TotalPagado):"—"}</strong></span>
          </div>
        </div>
        {errorResumen&&<p role="alert" className="border border-red-200 bg-red-50 p-2 text-xs text-red-900">{errorResumen}</p>}

        <div className="space-y-2 border border-zinc-200 bg-zinc-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">Registrar pago de papeletas</h3>
            <span className="text-sm">Premio por papeleta: <strong>{cargandoResumen?"Consultando…":r?euros(premio):"—"}</strong></span>
          </div>
          {r&&premioCent<=0&&<p className="text-xs text-red-900">Guarda primero el premio por papeleta de este tipo en la configuración del sorteo.</p>}
          <div className="grid gap-2 sm:grid-cols-[1fr_150px]">
            <label className="block text-xs font-medium">Números de serie
              <textarea rows={2} className={campo+" mt-1 min-h-14"} placeholder="Ej. 0012, 0015-0020, 0031" value={texto} disabled={guardando} onChange={e=>{setTexto(e.target.value);setError("");setMensaje("");}}/>
            </label>
            <label className="block text-xs font-medium">Fecha de pago
              <input type="date" className={campo+" mt-1"} max={hoyMadrid()} value={fechaPago} disabled={guardando} onChange={e=>setFechaPago(e.target.value)}/>
            </label>
          </div>
          <label className="block text-xs font-medium">Observaciones (opcional)
            <input maxLength={1000} className={campo+" mt-1"} value={observaciones} disabled={guardando} onChange={e=>setObservaciones(e.target.value)}/>
          </label>
          {lote.error&&<p className="text-xs text-red-900">{lote.error}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-2">
            <strong className="text-sm">{lote.series.length} papeletas · {euros(total)} a entregar</strong>
            <button type="button" disabled={!puedeRegistrar||guardando} className="bg-red-900 px-4 py-2 text-sm font-semibold text-white hover:bg-red-950 disabled:opacity-40" onClick={()=>void registrar()}>{guardando?"Registrando…":"Registrar pago"}</button>
          </div>
        </div>
        {mensaje&&<p role="status" className="border border-emerald-200 bg-emerald-50 p-2 text-sm text-emerald-900">{mensaje}</p>}
        {error&&<p role="alert" className="border border-red-200 bg-red-50 p-2 text-sm text-red-900">{error}</p>}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Historial de premios</h3>
          <div className="flex flex-wrap items-center gap-2">
            <input type="text" inputMode="numeric" className={campo+" !w-44 !py-1.5"} aria-label="Buscar número de serie" placeholder="Buscar serie…" value={busqueda} onChange={e=>{setBusqueda(e.target.value);setPagina(0);}}/>
            <label className="flex items-center gap-1 text-xs"><input type="checkbox" className="accent-red-900" checked={mostrarAnuladas} onChange={e=>{setMostrarAnuladas(e.target.checked);setPagina(0);}}/> Mostrar anuladas</label>
          </div>
        </div>
        {!busquedaValida&&<p className="text-xs text-red-900">Introduce un número de serie válido.</p>}
        {errorHistorial&&<p role="alert" className="text-xs text-red-900">{errorHistorial}</p>}
        <div className="max-h-[42vh] overflow-auto border border-zinc-200">
          <table className="w-full text-xs">
            <thead className="sticky top-0"><tr>{["Fecha","Serie","Importe","Observaciones","Estado","Acción"].map(t=><th key={t} className={cab}>{t}</th>)}</tr></thead>
            <tbody>{historial.map(x=><tr key={x.ID} className={x.FechaAnulacion?"bg-zinc-100 text-zinc-500":"hover:bg-zinc-50"}>
              <td className={celda}>{fecha(x.FechaPago)}</td>
              <td className={celda+" font-semibold tabular-nums"}>{x.Serie}</td>
              <td className={celda+" tabular-nums "+(x.FechaAnulacion?"line-through":"")}>{euros(x.Importe)}</td>
              <td className={celda}>{x.Observaciones||"—"}{x.FechaAnulacion&&x.MotivoAnulacion&&<span className="block text-[11px]">Anulación: {x.MotivoAnulacion}</span>}</td>
              <td className={celda}>{x.FechaAnulacion?"Anulada":"Pagada"}</td>
              <td className={celda}>{!x.FechaAnulacion&&<button type="button" className="text-red-900 underline disabled:opacity-40" disabled={guardando} onClick={()=>void anular(x)}>Anular</button>}</td>
            </tr>)}
            {cargandoHistorial&&<tr><td colSpan={6} className="p-3 text-center text-zinc-500">Cargando historial…</td></tr>}
            {!cargandoHistorial&&!errorHistorial&&busquedaValida&&!historial.length&&<tr><td colSpan={6} className="p-3 text-center text-zinc-500">No hay registros.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span>{cantidadHistorial} registros · Página {Math.min(pagina+1,paginas)} de {paginas}</span>
          <div className="flex gap-2">
            <button type="button" className={boton} disabled={cargandoHistorial||pagina===0} onClick={()=>setPagina(v=>v-1)}>Anterior</button>
            <button type="button" className={boton} disabled={cargandoHistorial||pagina+1>=paginas} onClick={()=>setPagina(v=>v+1)}>Siguiente</button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
