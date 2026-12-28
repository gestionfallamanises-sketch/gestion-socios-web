"use client";

import React, { useEffect, useRef, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

type Sorteo = "Navidad" | "Niño";
type Tipo = "FALLA" | "VIRGEN";
type CampoOrden = "fecha" | "serie";
type OrdenPremios = { campo: CampoOrden; direccion: "asc" | "desc" };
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

// El historial visible se pagina de 100 en 100. Para exportar, se vuelven a
// consultar todas las páginas con los mismos filtros y el mismo RPC de lectura.
async function consultarPremiosExcel(
  sorteo: Sorteo, ejercicio: number, tipo: Tipo, serie: number | null, mostrarAnuladas: boolean, orden: OrdenPremios
): Promise<RegistroPremio[]> {
  const tamanoPagina = 250; // Máximo admitido por loteria_premios_historial_ordenado.
  const filas: RegistroPremio[] = [];
  const ids = new Set<string>();
  let totalEsperado: number | null = null;
  do {
    const { data, error: err } = await (supabase as any).rpc("loteria_premios_historial_ordenado", {
      p_sorteo: sorteo, p_ejercicio: ejercicio, p_tipo: tipo,
      p_serie: serie, p_anuladas: mostrarAnuladas,
      p_offset: filas.length, p_limite: tamanoPagina,
      p_orden: orden.campo, p_direccion: orden.direccion,
    });
    if (err) throw new Error(err.message);
    const total = Number(data?.total);
    if (!data || !Array.isArray(data.filas) || data.total == null ||
        !Number.isSafeInteger(total) || total < 0 || total > 1048575) {
      throw new Error("No se ha podido obtener un historial válido para Excel.");
    }
    if (totalEsperado === null) totalEsperado = total;
    if (total !== totalEsperado || data.filas.length !== Math.min(tamanoPagina, total - filas.length)) {
      throw new Error("El historial ha cambiado durante la exportación. Actualiza y vuelve a exportar.");
    }
    for (const fila of data.filas as RegistroPremio[]) {
      const id = String(fila.ID);
      if (fila.ID == null || ids.has(id)) {
        throw new Error("El historial ha cambiado durante la exportación. Actualiza y vuelve a exportar.");
      }
      ids.add(id);
      filas.push(fila);
    }
  } while (filas.length < (totalEsperado ?? 0));
  return filas;
}

// Fechas reales de Excel, sin desplazarlas de día por la zona horaria del equipo.
function diaExcel(iso: string | null, esInstante = false): number | null {
  if (!iso) return null;
  const dia = esInstante
    ? new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso))
    : iso.slice(0, 10);
  const ms = Date.parse(dia + "T00:00:00Z");
  if (!Number.isFinite(ms)) throw new Error("Hay una fecha de premio inválida.");
  return ms / 86400000 + 25569;
}

async function descargarPremiosExcel(
  filas: RegistroPremio[], sorteo: Sorteo, ejercicio: number,
  tipo: Tipo, serie: number | null, mostrarAnuladas: boolean, orden: OrdenPremios
) {
  const XLSX = await import("xlsx-js-style");
  const tituloTipo = tipo === "FALLA" ? "Falla" : "Virgen";
  let pagadas = 0, anuladas = 0, totalCentimos = 0;
  const registros = filas.map(fila => {
    const importe = Number(fila.Importe);
    if (!Number.isFinite(importe)) throw new Error("Hay un importe de premio inválido.");
    if (fila.FechaAnulacion) anuladas++;
    else { pagadas++; totalCentimos += Math.round(importe * 100); }
    return [
      diaExcel(fila.FechaPago), fila.Serie, importe, fila.Observaciones ?? "",
      fila.FechaAnulacion ? "Anulada" : "Pagada",
      diaExcel(fila.FechaAnulacion, true), fila.MotivoAnulacion ?? "",
    ];
  });

  const columnas = ["Fecha de pago", "Serie", "Importe", "Observaciones", "Estado", "Fecha de anulación", "Motivo de anulación"];
  const hoja = XLSX.utils.aoa_to_sheet([columnas, ...registros]);
  hoja["!cols"] = [{wch:16},{wch:12},{wch:14},{wch:44},{wch:12},{wch:22},{wch:44}];
  hoja["!autofilter"] = {ref: "A1:G" + (registros.length + 1)};
  const estiloCabecera = {
    font: {bold:true, color:{rgb:"FFFFFF"}},
    fill: {patternType:"solid", fgColor:{rgb:"7F1D1D"}},
  };
  const formatoEuros = '#,##0.00 "€"';
  for (let c = 0; c < columnas.length; c++) {
    hoja[XLSX.utils.encode_cell({r:0,c})].s = estiloCabecera;
  }
  for (let i = 2; i <= registros.length + 1; i++) {
    if (hoja["A"+i]) hoja["A"+i].z = "dd/mm/yyyy";
    if (hoja["C"+i]) hoja["C"+i].z = formatoEuros;
    if (hoja["F"+i]) hoja["F"+i].z = "dd/mm/yyyy";
  }
  const hojaResumen = XLSX.utils.aoa_to_sheet([
    ["CONTROL PREMIOS", sorteo + " · " + tituloTipo],
    ["Ejercicio", ejercicio],
    ["Filtro de serie", serie === null ? "Todas" : serie],
    ["Incluir anuladas", mostrarAnuladas ? "Sí" : "No"],
    ["Registros exportados", filas.length],
    ["Papeletas pagadas", pagadas],
    ["Registros anulados incluidos", anuladas],
    ["Total pagado (sin anuladas)", totalCentimos / 100],
    ["Orden", (orden.campo === "fecha" ? "Fecha" : "Serie") + " · " + (orden.direccion === "asc" ? "ascendente" : "descendente")],
  ]);
  hojaResumen["!cols"] = [{wch:34},{wch:25}];
  hojaResumen["A1"].s = estiloCabecera;
  hojaResumen["B1"].s = estiloCabecera;
  hojaResumen["B8"].z = formatoEuros;
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, "Historial");
  XLSX.utils.book_append_sheet(libro, hojaResumen, "Resumen");
  const nombre = "premios_" + (sorteo === "Navidad" ? "navidad" : "nino") + "_" +
    tipo.toLowerCase() + "_" + ejercicio + (serie === null ? "" : "_serie_" + serie) +
    (mostrarAnuladas ? "_con_anuladas" : "") + ".xlsx";
  XLSX.writeFile(libro, nombre);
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
  const [orden, setOrden] = useState<OrdenPremios>({campo:"fecha", direccion:"desc"});
  const [pagina, setPagina] = useState(0);
  const [revision, setRevision] = useState(0);
  const [historial, setHistorial] = useState<RegistroPremio[]>([]);
  const [cantidadHistorial, setCantidadHistorial] = useState(0);
  const [cargandoHistorial, setCargandoHistorial] = useState(true);
  const [errorHistorial, setErrorHistorial] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [errorExcel, setErrorExcel] = useState("");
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
    fechaPago && fechaPago <= hoyMadrid() && !guardando && !exportando;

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
        const { data, error: err } = await (supabase as any).rpc("loteria_premios_historial_ordenado", {
          p_sorteo: sorteo, p_ejercicio: ejercicio, p_tipo: tipo,
          p_serie: serieBuscada, p_anuladas: mostrarAnuladas, p_offset: pagina * limite, p_limite: limite,
          p_orden: orden.campo, p_direccion: orden.direccion,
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
  }, [sorteo, ejercicio, tipo, serieBuscada, busquedaValida, mostrarAnuladas, orden.campo, orden.direccion, pagina, revision]);

  function cambiarTipo(nuevo: Tipo) {
    if (guardando || exportando || nuevo === tipo) return;
    if (texto.trim() && !window.confirm("¿Cambiar de tipo? Se borrarán las series todavía sin registrar.")) return;
    setTipo(nuevo); setTexto(""); setBusqueda(""); setPagina(0); setError(""); setMensaje(""); setErrorExcel("");
  }

  async function registrar() {
    if (!puedeRegistrar || !ejercicio || guardando || exportando) return;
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
    if (guardando || exportando || !ejercicio || fila.FechaAnulacion) return;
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

  function ordenarPor(campo: CampoOrden) {
    if (guardando || exportando) return;
    setOrden(anterior => ({
      campo,
      direccion: anterior.campo === campo
        ? (anterior.direccion === "asc" ? "desc" : "asc")
        : (campo === "fecha" ? "desc" : "asc"),
    }));
    setPagina(0);
    setErrorExcel("");
  }

  async function exportarExcel() {
    if (!ejercicio || !busquedaValida || guardando || exportando) return;
    setExportando(true);
    setErrorExcel("");
    try {
      const filas = await consultarPremiosExcel(sorteo, ejercicio, tipo, serieBuscada, mostrarAnuladas, orden);
      await descargarPremiosExcel(filas, sorteo, ejercicio, tipo, serieBuscada, mostrarAnuladas, orden);
    } catch (e) {
      setErrorExcel(e instanceof Error ? e.message : "No se ha podido exportar el Excel.");
    } finally {
      setExportando(false);
    }
  }

  const paginas = Math.max(1, Math.ceil(cantidadHistorial / limite));

  return (
    <dialog ref={dialogo} onCancel={e=>{ e.preventDefault(); if(!guardando)onClose(); }} className="fixed inset-0 m-auto max-h-[92vh] w-[96vw] max-w-5xl overflow-auto border-0 bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-black/50">
      <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-white p-3">
        <div><h2 className="text-base font-bold text-red-900">Control premios · {sorteo}</h2><p className="text-xs text-zinc-500">Ejercicio {ejercicio ?? "—"}</p></div>
        <div className="flex items-center gap-2"><button type="button" className={boton} disabled={guardando||exportando} onClick={()=>{onCambio();setRevision(v=>v+1);}}>Actualizar</button><button type="button" className={boton} disabled={guardando} onClick={onClose}>Cerrar</button></div>
      </div>
      <div className="space-y-3 p-3">
        <div className="flex flex-wrap items-center gap-2">
          {(["FALLA","VIRGEN"] as Tipo[]).map(t=><button type="button" key={t} disabled={guardando||exportando} className={"px-4 py-2 text-sm font-semibold "+(tipo===t?(t==="FALLA"?"bg-red-900 text-white":"bg-blue-900 text-white"):"border border-zinc-300 bg-white text-zinc-700")} onClick={()=>cambiarTipo(t)}>{t==="FALLA"?"Falla":"Virgen"}</button>)}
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
            <input type="text" inputMode="numeric" className={campo+" !w-44 !py-1.5"} aria-label="Buscar número de serie" placeholder="Buscar serie…" value={busqueda} disabled={exportando} onChange={e=>{setBusqueda(e.target.value);setPagina(0);setErrorExcel("");}}/>
            <label className="flex items-center gap-1 text-xs"><input type="checkbox" className="accent-red-900" checked={mostrarAnuladas} disabled={exportando} onChange={e=>{setMostrarAnuladas(e.target.checked);setPagina(0);setErrorExcel("");}}/> Mostrar anuladas</label>
            <button type="button" className={boton} title="Exporta todas las páginas de esta pestaña con los filtros actuales" disabled={!ejercicio||!busquedaValida||guardando||exportando} onClick={()=>void exportarExcel()}>{exportando?"Exportando…":"Exportar Excel"}</button>
          </div>
        </div>
        {!busquedaValida&&<p className="text-xs text-red-900">Introduce un número de serie válido.</p>}
        {errorHistorial&&<p role="alert" className="text-xs text-red-900">{errorHistorial}</p>}
        {errorExcel&&<p role="alert" className="text-xs text-red-900">{errorExcel}</p>}
        <div className="max-h-[42vh] overflow-auto border border-zinc-200">
          <table className="w-full text-xs">
            <thead className="sticky top-0"><tr>
              {(["fecha","serie"] as CampoOrden[]).map(campoOrden => (
                <th key={campoOrden} className={cab} scope="col" aria-sort={orden.campo === campoOrden ? (orden.direccion === "asc" ? "ascending" : "descending") : "none"}>
                  <button type="button" className="inline-flex items-center gap-1 font-semibold hover:text-red-900 disabled:opacity-40"
                    disabled={guardando||exportando} onClick={()=>ordenarPor(campoOrden)}
                    title={"Ordenar por " + campoOrden + (orden.campo === campoOrden ? (orden.direccion === "asc" ? " descendente" : " ascendente") : "")}>
                    {campoOrden === "fecha" ? "Fecha" : "Serie"}
                    <span aria-hidden="true">{orden.campo === campoOrden ? (orden.direccion === "asc" ? "↑" : "↓") : "↕"}</span>
                  </button>
                </th>
              ))}
              {["Importe","Observaciones","Estado","Acción"].map(t=><th key={t} className={cab} scope="col">{t}</th>)}
            </tr></thead>
            <tbody>{historial.map(x=><tr key={x.ID} className={x.FechaAnulacion?"bg-zinc-100 text-zinc-500":"hover:bg-zinc-50"}>
              <td className={celda}>{fecha(x.FechaPago)}</td>
              <td className={celda+" font-semibold tabular-nums"}>{x.Serie}</td>
              <td className={celda+" tabular-nums "+(x.FechaAnulacion?"line-through":"")}>{euros(x.Importe)}</td>
              <td className={celda}>{x.Observaciones||"—"}{x.FechaAnulacion&&x.MotivoAnulacion&&<span className="block text-[11px]">Anulación: {x.MotivoAnulacion}</span>}</td>
              <td className={celda}>{x.FechaAnulacion?"Anulada":"Pagada"}</td>
              <td className={celda}>{!x.FechaAnulacion&&<button type="button" className="text-red-900 underline disabled:opacity-40" disabled={guardando||exportando} onClick={()=>void anular(x)}>Anular</button>}</td>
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
