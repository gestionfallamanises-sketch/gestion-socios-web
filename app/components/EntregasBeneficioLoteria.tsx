"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

type Sorteo = "Navidad" | "Niño";
type EntregaBeneficio = {
  ID: number;
  FechaEntrega: string;
  Importe: number | string;
  Observaciones: string | null;
  FechaAnulacion: string | null;
  MotivoAnulacion: string | null;
};
type HistorialBeneficio = {
  filas: EntregaBeneficio[];
  totalEntregado: number | string;
};

const euros = (importe: number) => new Intl.NumberFormat("es-ES", {
  style: "currency", currency: "EUR",
}).format(importe);
const hoyMadrid = () => new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());
const fechaVisible = (fecha: string) => fecha.slice(0,10).split("-").reverse().join("/");
const campo = "mt-1 w-full min-w-0 border border-zinc-300 bg-white px-2 py-2 text-sm outline-none focus:border-red-900";
const boton = "border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-zinc-50 disabled:opacity-40";

function leerImporte(valor: string): number | null {
  const texto = valor.trim();
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(texto)) return null;
  const n = Number(texto.replace(",", "."));
  return Number.isFinite(n) && n > 0 && n < 10000000000 ? n : null;
}

function nuevaOperacion(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // Permite también probar la aplicación por HTTP dentro de la red local.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, b=>b.toString(16).padStart(2,"0")).join("");
  return hex.slice(0,8)+"-"+hex.slice(8,12)+"-"+hex.slice(12,16)+"-"+hex.slice(16,20)+"-"+hex.slice(20);
}

export default function EntregasBeneficioLoteria({
  sorteo, ejercicio, beneficioTotal,
}: {
  sorteo: Sorteo;
  ejercicio: number;
  // Beneficio calculado por las ventas, no saldo disponible en efectivo.
  beneficioTotal: number | null;
}) {
  const panelId = useId();
  const [abierto, setAbierto] = useState(false);
  const [datos, setDatos] = useState<HistorialBeneficio | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorConsulta, setErrorConsulta] = useState("");
  const [revision, setRevision] = useState(0);
  const [fecha, setFecha] = useState(hoyMadrid);
  const [importeTexto, setImporteTexto] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [mostrarAnuladas, setMostrarAnuladas] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");
  const bloqueo = useRef(false);
  const operacionPendiente = useRef<{ clave: string; id: string } | null>(null);

  useEffect(() => {
    let activo = true;
    setCargando(true);
    setErrorConsulta("");
    setDatos(null);
    async function consultar() {
      try {
        const { data, error: err } = await (supabase as any).rpc("loteria_beneficio_historial", {
          p_sorteo: sorteo, p_ejercicio: ejercicio,
        });
        if (err) throw new Error(err.message);
        if (!data || !Array.isArray(data.filas) || data.totalEntregado == null ||
            !Number.isFinite(Number(data.totalEntregado))) {
          throw new Error("No se ha podido comprobar el historial de entregas.");
        }
        if (activo) setDatos(data as HistorialBeneficio);
      } catch (e) {
        if (activo) setErrorConsulta(e instanceof Error ? e.message : "Error consultando las entregas.");
      } finally {
        if (activo) setCargando(false);
      }
    }
    void consultar();
    return () => { activo = false; };
  }, [sorteo, ejercicio, revision]);

  const entregado = datos && !cargando ? Number(datos.totalEntregado) : null;
  const diferencia = entregado !== null && beneficioTotal !== null && Number.isFinite(beneficioTotal)
    ? (Math.round(beneficioTotal * 100) - Math.round(entregado * 100)) / 100 : null;
  const importe = leerImporte(importeTexto);
  const puedeRegistrar = !guardando && !cargando && !!datos && importe !== null &&
    !!fecha && fecha <= hoyMadrid() && observaciones.length <= 1000;
  const filas = (datos?.filas ?? []).filter(f => mostrarAnuladas || !f.FechaAnulacion);

  function actualizar() {
    setCargando(true);
    setRevision(r => r + 1);
  }

  async function registrar() {
    if (!puedeRegistrar || importe === null || bloqueo.current) return;
    if (!window.confirm("¿Confirmas que has entregado " + euros(importe) + " en efectivo a la falla el " +
      fechaVisible(fecha) + ", como beneficio de " + sorteo + "?")) return;
    bloqueo.current = true;
    setGuardando(true); setError(""); setMensaje("");
    try {
      // Si una conexión falla tras guardar, repetir los mismos datos usa la
      // misma clave y el servidor devuelve la entrega original sin duplicarla.
      const nota = observaciones.trim() || null;
      const clave = JSON.stringify([sorteo, ejercicio, fecha, importe, nota]);
      const anterior = operacionPendiente.current;
      const operacion = anterior && anterior.clave === clave ? anterior : { clave, id: nuevaOperacion() };
      operacionPendiente.current = operacion;
      const { data, error: err } = await (supabase as any).rpc("loteria_beneficio_registrar", {
        p_sorteo: sorteo, p_ejercicio: ejercicio, p_fecha: fecha,
        p_importe: importe, p_observaciones: nota,
        p_operacion: operacion.id,
      });
      if (err) throw new Error(err.message);
      if (data == null || !Number.isSafeInteger(Number(data)) || Number(data) <= 0) {
        throw new Error("No se ha podido comprobar el resultado.");
      }
      operacionPendiente.current = null;
      setImporteTexto(""); setObservaciones("");
      setMensaje("Entrega de " + euros(importe) + " registrada.");
      actualizar();
    } catch (e) {
      setError((e instanceof Error ? e.message : "No se ha podido registrar la entrega.") +
        " Actualiza el historial antes de repetir.");
    } finally {
      bloqueo.current = false;
      setGuardando(false);
    }
  }

  async function anular(fila: EntregaBeneficio) {
    if (bloqueo.current || guardando || cargando || fila.FechaAnulacion) return;
    const motivo = window.prompt("¿Anular el registro de " + euros(Number(fila.Importe)) +
      " del " + fechaVisible(fila.FechaEntrega) + "? Hazlo solo para corregir un registro erróneo o una entrega revertida. Indica el motivo:");
    if (motivo === null) return;
    if (!motivo.trim() || motivo.trim().length > 1000) {
      setError("Indica un motivo de anulación de 1 a 1.000 caracteres.");
      return;
    }
    bloqueo.current = true;
    setGuardando(true); setError(""); setMensaje("");
    try {
      const { error: err } = await (supabase as any).rpc("loteria_beneficio_anular", {
        p_sorteo: sorteo, p_ejercicio: ejercicio, p_id: fila.ID, p_motivo: motivo.trim(),
      });
      if (err) throw new Error(err.message);
      setMensaje("Entrega anulada. Se conserva en el historial.");
      actualizar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se ha podido anular la entrega.");
    } finally {
      bloqueo.current = false;
      setGuardando(false);
    }
  }

  return (
    <div className="border-t border-zinc-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <span className="text-sm font-semibold text-zinc-700">Beneficio entregado a la falla</span>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm">
          <span>Entregado en efectivo: <strong className="text-green-700">{entregado === null ? "—" : euros(entregado)}</strong></span>
          <span>{diferencia !== null && diferencia < 0 ? "Exceso sobre beneficio calculado: " : "Por entregar según ventas: "}
            <strong className={diferencia !== null && diferencia !== 0 ? "text-red-700" : "text-green-700"}>
              {diferencia === null ? "—" : euros(Math.abs(diferencia))}
            </strong>
          </span>
          <button type="button" aria-expanded={abierto} aria-controls={panelId}
            className={abierto ? boton : "bg-red-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-950"}
            onClick={()=>setAbierto(v=>!v)}>{abierto ? "Cerrar entregas" : "+ Entregas de beneficio"}</button>
        </div>
      </div>
      {errorConsulta && <div role="alert" className="flex flex-wrap items-center gap-2 px-4 pb-2 text-xs text-red-900">
        {errorConsulta}
        <button type="button" className={boton} disabled={cargando||guardando} onClick={actualizar}>Reintentar</button>
      </div>}
      {abierto && <div id={panelId} className="space-y-3 border-t border-zinc-200 px-4 py-3">
        <p className="text-xs text-zinc-500">El importe por entregar se calcula sobre el beneficio de las ventas, no sobre el efectivo disponible. Estas entregas no modifican las cuotas, los pagos de papeletas ni la administración.</p>
        <form className="space-y-2 border border-zinc-200 bg-zinc-50 p-3" onSubmit={e=>{e.preventDefault();void registrar();}}>
          <h3 className="text-sm font-semibold">Registrar entrega de beneficio en efectivo</h3>
          <div className="grid gap-2 sm:grid-cols-[minmax(0,160px)_minmax(0,150px)_minmax(0,1fr)]">
            <label className="block text-xs font-medium">Fecha de entrega
              <input type="date" required max={hoyMadrid()} value={fecha} disabled={guardando}
                onChange={e=>{setFecha(e.target.value);setMensaje("");}} className={campo}/>
            </label>
            <label className="block text-xs font-medium">Importe (€)
              <input type="text" inputMode="decimal" required placeholder="0,00" value={importeTexto} disabled={guardando}
                onChange={e=>{setImporteTexto(e.target.value);setMensaje("");}} className={campo}/>
            </label>
            <label className="block text-xs font-medium">Observaciones (opcional)
              <input type="text" maxLength={1000} value={observaciones} disabled={guardando}
                placeholder="Ej. Entregado al tesorero" onChange={e=>{setObservaciones(e.target.value);setMensaje("");}} className={campo}/>
            </label>
          </div>
          {importeTexto.trim() && importe === null && <p className="text-xs text-red-900">Introduce un importe positivo con un máximo de dos decimales.</p>}
          <div className="flex justify-end">
            <button type="submit" disabled={!puedeRegistrar}
              className="bg-red-900 px-4 py-2 text-sm font-semibold text-white hover:bg-red-950 disabled:opacity-40">{guardando ? "Guardando…" : "Guardar entrega de beneficio"}</button>
          </div>
        </form>
        {mensaje && <p role="status" className="text-sm text-green-700">{mensaje}</p>}
        {error && <p role="alert" className="text-sm text-red-900">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Historial de entregas de beneficio · {sorteo}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={mostrarAnuladas} onChange={e=>setMostrarAnuladas(e.target.checked)}/> Mostrar anuladas</label>
            <button type="button" className={boton} disabled={guardando||cargando} onClick={actualizar}>Actualizar</button>
          </div>
        </div>
        <div className="max-h-80 overflow-auto border border-zinc-200">
          <table className="w-full min-w-[560px] text-xs">
            <thead className="sticky top-0 bg-zinc-100"><tr>
              {["Fecha","Importe","Observaciones","Estado","Acción"].map(t=><th key={t} scope="col" className="px-2 py-2 text-left font-semibold">{t}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-zinc-200">
              {filas.map(f=><tr key={f.ID} className={f.FechaAnulacion ? "bg-zinc-50 text-zinc-500" : ""}>
                <td className="whitespace-nowrap px-2 py-2">{fechaVisible(f.FechaEntrega)}</td>
                <td className={"whitespace-nowrap px-2 py-2 tabular-nums "+(f.FechaAnulacion?"line-through":"font-semibold")}>{euros(Number(f.Importe))}</td>
                <td className="px-2 py-2 break-words">{f.Observaciones || "—"}{f.FechaAnulacion && f.MotivoAnulacion && <span className="block text-[11px]">Anulación: {f.MotivoAnulacion}</span>}</td>
                <td className="px-2 py-2">{f.FechaAnulacion ? "Anulada" : "Entregada"}</td>
                <td className="px-2 py-2">{!f.FechaAnulacion && <button type="button" className="text-red-900 underline disabled:opacity-40" disabled={guardando||cargando} onClick={()=>void anular(f)}>Anular</button>}</td>
              </tr>)}
              {cargando && <tr><td colSpan={5} className="p-3 text-center text-zinc-500">Cargando entregas…</td></tr>}
              {!cargando && !errorConsulta && !filas.length && <tr><td colSpan={5} className="p-3 text-center text-zinc-500">Todavía no hay entregas registradas.</td></tr>}
              {!cargando && errorConsulta && <tr><td colSpan={5} className="p-3 text-center text-red-900">No se ha podido consultar el historial.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>}
    </div>
  );
}
