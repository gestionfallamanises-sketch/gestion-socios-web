"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);
import { exportarExcel as descargarExcel } from "@/lib/excel";

type Intervalo = { desde: number; hasta: number };
type Tramo = Intervalo & { tipo: string; estado: string; socio: string; recibo: string; fecha: string; movimiento: string };

function extraerIntervalos(texto: unknown): Intervalo[] | null {
  const serie = String(texto ?? "").trim();
  if (!serie) return [];
  const resultado: Intervalo[] = [];
  for (const parte of serie.split(/[,/;]/)) {
    const match = parte.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) return null;
    const desde = Number(match[1]);
    const hasta = Number(match[2] ?? match[1]);
    if (!Number.isSafeInteger(desde) || !Number.isSafeInteger(hasta) || desde < 1 || hasta < desde || hasta > 2147483646) return null;
    resultado.push({ desde, hasta });
  }
  return resultado;
}

function unir(intervalos: Intervalo[]): Intervalo[] {
  const orden = [...intervalos].sort((a, b) => a.desde - b.desde || a.hasta - b.hasta);
  const salida: Intervalo[] = [];
  for (const actual of orden) {
    const previo = salida[salida.length - 1];
    if (previo && actual.desde <= previo.hasta + 1) previo.hasta = Math.max(previo.hasta, actual.hasta);
    else salida.push({ ...actual });
  }
  return salida;
}

function restar(base: Intervalo[], ocupados: Intervalo[]): Intervalo[] {
  const resultado: Intervalo[] = [];
  const ocupadosUnidos = unir(ocupados);
  for (const segmento of unir(base)) {
    let inicio = segmento.desde;
    for (const usado of ocupadosUnidos) {
      if (usado.hasta < inicio) continue;
      if (usado.desde > segmento.hasta) break;
      if (usado.desde > inicio) resultado.push({ desde: inicio, hasta: Math.min(segmento.hasta, usado.desde - 1) });
      inicio = Math.max(inicio, usado.hasta + 1);
      if (inicio > segmento.hasta) break;
    }
    if (inicio <= segmento.hasta) resultado.push({ desde: inicio, hasta: segmento.hasta });
  }
  return resultado;
}

const cantidad = (tramos: Intervalo[]) => tramos.reduce((s, t) => s + t.hasta - t.desde + 1, 0);

type Rota = {
  ID: number;
  Ejercicio: number;
  Tipo: "FALLA" | "VIRGEN";
  SerieDesde: number;
  SerieHasta: number;
  Observaciones: string | null;
};

export default function ControlSeriesModal({ abierto, onClose, sorteo, ejercicio, compras, movimientos, entregas, socios }: {
  abierto: boolean;
  onClose: () => void;
  sorteo: string;
  ejercicio: number | null;
  compras: any[];
  movimientos: any[];
  entregas: any[];
  socios: any[];
}) {
  const esNino = sorteo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() === "nino";
  const tablaRotas = esNino ? "LOTERIA_NINO_ROTAS" : "LOTERIA_NAVIDAD_ROTAS";
  const rpcMarcar = esNino ? "nino_marcar_rotas" : "navidad_marcar_rotas";
  const rpcDesmarcar = esNino ? "nino_desmarcar_rotas" : "navidad_desmarcar_rotas";
  const [tipo, setTipo] = useState<"FALLA" | "VIRGEN">("FALLA");
  const [rotas, setRotas] = useState<Rota[]>([]);
  const [inicioRota, setInicioRota] = useState("");
  const [finRota, setFinRota] = useState("");
  const [observacionesRota, setObservacionesRota] = useState("");
  const [cargandoRotas, setCargandoRotas] = useState(false);
  const [guardandoRota, setGuardandoRota] = useState(false);
  const [errorRotas, setErrorRotas] = useState("");

  async function cargarRotas() {
    if (!ejercicio) return;
    setCargandoRotas(true);
    setErrorRotas("");
    const { data, error } = await (supabase as any)
      .from(tablaRotas)
      .select("ID, Ejercicio, Tipo, SerieDesde, SerieHasta, Observaciones")
      .eq("Ejercicio", ejercicio)
      .order("SerieDesde", { ascending: true });
    if (error) {
      setErrorRotas("No se pudo consultar la lista de rotas: " + error.message);
    } else {
      setRotas(data || []);
    }
    setCargandoRotas(false);
  }

  useEffect(() => {
    setRotas([]);
    if (abierto && ejercicio) void cargarRotas();
  }, [abierto, ejercicio, tablaRotas]);

  const datos = useMemo(() => {
    const emisiones: Intervalo[] = [];
    const avisos: string[] = [];
    for (const compra of compras.filter(c => c.Tipo === tipo)) {
      if (compra.SerieDesde == null || compra.SerieHasta == null) {
        avisos.push(`Compra de Administración ID ${compra.ID}: falta indicar serie desde/hasta.`);
        continue;
      }
      const desde = Number(compra.SerieDesde), hasta = Number(compra.SerieHasta);
      if (!Number.isSafeInteger(desde) || !Number.isSafeInteger(hasta) || desde < 1 || hasta < desde) {
        avisos.push(`Compra ID ${compra.ID}: numeración de emisión incorrecta.`);
        continue;
      }
      if (hasta - desde + 1 !== Number(compra.PapeletasEmitidas)) avisos.push(`Compra ID ${compra.ID}: cantidad de papeletas diferente de la numeración.`);
      emisiones.push({ desde, hasta });
    }
    const emitidas = unir(emisiones);
    const idAEntrega = new Map(entregas.map(e => [Number(e.ID), e]));
    const sociosPorId = new Map(socios.map(s => [Number(s.NUMCENS), s]));
    const asignados: Tramo[] = [];
    for (const mov of movimientos) {
      const serie = tipo === "FALLA" ? mov.SerieFalla : mov.SerieVirgen;
      const devuelta = tipo === "FALLA" ? mov.SerieDevueltaFalla : mov.SerieDevueltaVirgen;
      const intervalos = extraerIntervalos(serie);
      const devueltos = extraerIntervalos(devuelta);
      if (intervalos === null) {
        avisos.push(`Movimiento ID ${mov.ID}: serie ${tipo} no válida (${String(serie)}).`);
        continue;
      }
      if (devueltos === null) {
        avisos.push(`Movimiento ID ${mov.ID}: devolución ${tipo} no válida (${String(devuelta)}).`);
        continue;
      }
      if (restar(devueltos, intervalos).length) {
        avisos.push(`Movimiento ID ${mov.ID}: se devuelven números que no pertenecen a la entrega.`);
        continue;
      }
      const registro = idAEntrega.get(Number(mov.IDEntrega));
      const socio = sociosPorId.get(Number(registro?.NUMCENS));
      const nombre = registro?.NombreExterno || (socio ? `${socio.Apellidos || ""}, ${socio.Nombre || ""}` : `Ficha ID ${mov.IDEntrega}`);
      // Una devolución conserva el historial, pero sus números ya no están asignados.
      for (const tramo of restar(intervalos, devueltos)) {
        asignados.push({ ...tramo, tipo, estado: "Asignada", socio: nombre, recibo: String(mov.Recibo ?? ""), fecha: String(mov.FechaEntrega ?? ""), movimiento: String(mov.ID ?? "") });
      }
    }
    asignados.sort((a,b) => a.desde - b.desde || a.hasta - b.hasta);
    for (let i = 0; i < asignados.length; i++) for (let j = i + 1; j < asignados.length && asignados[j].desde <= asignados[i].hasta; j++) {
      avisos.push(`Numeración repetida activa: movimientos ${asignados[i].movimiento} y ${asignados[j].movimiento}, números ${Math.max(asignados[i].desde, asignados[j].desde)}–${Math.min(asignados[i].hasta, asignados[j].hasta)}.`);
    }
    const usados = unir(asignados);
    const rotasTipo = rotas.filter(r => r.Tipo === tipo).map(r => ({ desde:Number(r.SerieDesde), hasta:Number(r.SerieHasta) }));
    const huecosSinClasificar = restar(emitidas, usados);
    const rotasValidas = restar(unir(rotasTipo), usados);
    const disponibles = restar(huecosSinClasificar, rotasValidas);
    const huecos = disponibles.map(x => ({ ...x, tipo, estado: "Sin asignar", socio: "", recibo: "", fecha: "", movimiento: "" }));
    const tramosRotos = rotasValidas.map(x => ({ ...x, tipo, estado: "Rota", socio: "", recibo: "", fecha: "", movimiento: "" }));
    const fuera = restar(usados, emitidas).map(x => ({ ...x, tipo, estado: "Fuera de emisión", socio: "", recibo: "", fecha: "", movimiento: "" }));
    return { emitidas, asignados, huecos, tramosRotos, fuera, avisos,
      totalEmitidas: cantidad(emitidas), totalAsignadas: cantidad(restar(emitidas, huecosSinClasificar)),
      totalRotas: cantidad(tramosRotos), totalDisponibles: cantidad(disponibles) };
  }, [tipo, compras, movimientos, entregas, socios, rotas]);

  async function marcarRotas() {
    const desde = Number(inicioRota), hasta = finRota.trim() ? Number(finRota) : desde;
    if (!ejercicio || !inicioRota.trim() || !Number.isInteger(desde) || !Number.isInteger(hasta) || desde < 1 || hasta < desde) {
      alert("Introduce un intervalo válido de papeletas sin asignar.");
      return;
    }
    if (restar([{ desde, hasta }], datos.huecos).length) {
      alert("Solo puedes marcar como rotas papeletas que estén actualmente sin asignar.");
      return;
    }
    if (!window.confirm(`¿Marcar como rotas ${hasta-desde+1} papeletas ${tipo} (${desde}–${hasta})? No podrán volver a venderse.`)) return;
    setGuardandoRota(true);
    const { error } = await (supabase as any).rpc(rpcMarcar, {
      p_ejercicio: ejercicio, p_tipo: tipo, p_desde: desde, p_hasta: hasta,
      p_observaciones: observacionesRota.trim() || null,
    });
    setGuardandoRota(false);
    if (error) {
      alert("No se pudieron marcar como rotas: " + error.message);
      return;
    }
    setInicioRota(""); setFinRota(""); setObservacionesRota("");
    await cargarRotas();
  }

  async function desmarcarRota(id: number) {
    if (!window.confirm("¿Anular esta clasificación de papeletas rotas? Volverán a quedar sin asignar.")) return;
    setGuardandoRota(true);
    const { error } = await (supabase as any).rpc(rpcDesmarcar, { p_id: id });
    setGuardandoRota(false);
    if (error) { alert(error.message); return; }
    await cargarRotas();
  }

  if (!abierto) return null;
  const exportar = () => {
    const filas = [...datos.asignados, ...datos.huecos, ...datos.tramosRotos, ...datos.fuera].sort((a,b) => a.desde - b.desde || a.estado.localeCompare(b.estado));
    descargarExcel({
      nombreArchivo: `control-series-${sorteo.toLowerCase()}-${ejercicio || "ejercicio"}-${tipo.toLowerCase()}.xlsx`,
      nombreHoja: `Control ${tipo}`,
      columnas: [
        { titulo: "Estado", campo: "estado", ancho: 20, tipo: "texto" },
        { titulo: "Tipo", campo: "tipo", ancho: 10, tipo: "texto" },
        { titulo: "Desde", campo: "desde", ancho: 12, tipo: "numero" },
        { titulo: "Hasta", campo: "hasta", ancho: 12, tipo: "numero" },
        { titulo: "Cantidad", campo: "cantidad", ancho: 12, tipo: "numero" },
        { titulo: "Socio / externo", campo: "socio", ancho: 36, tipo: "texto" },
        { titulo: "Recibo", campo: "recibo", ancho: 14, tipo: "texto" },
        { titulo: "Fecha", campo: "fecha", ancho: 14, tipo: "texto" },
        { titulo: "Movimiento ID", campo: "movimiento", ancho: 16, tipo: "texto" },
      ],
      datos: filas.map(f => ({ ...f, cantidad: f.hasta - f.desde + 1 })),
    });
  };
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-3">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col bg-white shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
          <div><h2 className="font-bold text-lg">Control de series · {sorteo}</h2><p className="text-xs text-zinc-500">Ejercicio {ejercicio} · Se comprueba la emisión real de Administración, no solo el último número entregado.</p></div>
          <button type="button" onClick={onClose} className="rounded border px-3 py-1">Cerrar ×</button>
        </div>
        <div className="overflow-y-auto p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-sm font-semibold">Tipo</label>
            <select value={tipo} onChange={e => setTipo(e.target.value as "FALLA" | "VIRGEN")} className="border px-2 py-1 text-sm"><option value="FALLA">Falla</option><option value="VIRGEN">Virgen</option></select>
            <button type="button" onClick={exportar} className="ml-auto rounded bg-green-700 px-3 py-2 text-sm text-white">📗 Excel de control</button>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 text-sm">
            <div className="border p-3"><div className="text-zinc-500">Emitidas con serie</div><strong>{datos.totalEmitidas.toLocaleString("es-ES")}</strong></div>
            <div className="border p-3"><div className="text-zinc-500">Asignadas</div><strong>{datos.totalAsignadas.toLocaleString("es-ES")}</strong></div>
            <div className="border p-3"><div className="text-zinc-500">Sin asignar</div><strong>{datos.totalDisponibles.toLocaleString("es-ES")}</strong></div>
            <div className="border p-3"><div className="text-zinc-500">Rotas</div><strong>{datos.totalRotas.toLocaleString("es-ES")}</strong></div>
            <div className="border p-3"><div className="text-zinc-500">Fuera de emisión</div><strong>{cantidad(datos.fuera).toLocaleString("es-ES")}</strong></div>
          </div>
          {datos.avisos.length > 0 && <div className="border border-amber-400 bg-amber-50 p-3 text-sm"><strong>Revisar datos</strong>{datos.avisos.map((a,i) => <p key={i}>{a}</p>)}</div>}
          {errorRotas && <p className="text-xs text-red-700">{errorRotas}</p>}
          <p className="text-xs text-zinc-600">Las numeraciones devueltas y revendidas se cuentan únicamente en su asignación actual. Las rotas se conservan en la emisión pero dejan de estar disponibles.</p>
          <section className="space-y-2 rounded border border-zinc-200 p-3">
            <h3 className="text-sm font-semibold">Registrar papeletas rotas · {tipo}</h3>
            <p className="text-xs text-zinc-600">Solo números emitidos que actualmente están sin asignar. No afecta a las entregas ni a los pagos.</p>
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-xs">Desde<input value={inicioRota} onChange={e=>setInicioRota(e.target.value)} inputMode="numeric" placeholder="0001" className="mt-1 block w-28 border px-2 py-1.5" /></label>
              <label className="text-xs">Hasta (opcional)<input value={finRota} onChange={e=>setFinRota(e.target.value)} inputMode="numeric" placeholder="0001" className="mt-1 block w-28 border px-2 py-1.5" /></label>
              <label className="min-w-32 flex-1 text-xs">Observaciones<input value={observacionesRota} onChange={e=>setObservacionesRota(e.target.value)} placeholder="Motivo o cierre del sorteo" className="mt-1 block w-full border px-2 py-1.5" /></label>
              <button type="button" onClick={marcarRotas} disabled={guardandoRota || cargandoRotas || !!errorRotas}
                className="bg-red-900 px-3 py-2 text-xs font-medium text-white disabled:opacity-40">Marcar como rotas</button>
            </div>
            {cargandoRotas && <p className="text-xs text-zinc-500">Cargando registros de papeletas rotas…</p>}
            {rotas.filter(r=>r.Tipo===tipo).length>0 && <div className="max-h-32 overflow-auto border text-xs">
              {rotas.filter(r=>r.Tipo===tipo).map(r=><div key={r.ID} className="flex flex-wrap items-center justify-between gap-2 border-b px-2 py-1.5">
                <span>{r.SerieDesde}–{r.SerieHasta} · {r.SerieHasta-r.SerieDesde+1} papeletas {r.Observaciones ? `· ${r.Observaciones}` : ""}</span>
                <button type="button" disabled={guardandoRota} className="text-red-900 underline disabled:opacity-40" onClick={()=>desmarcarRota(r.ID)}>Anular clasificación</button>
              </div>)}
            </div>}
          </section>
          <h3 className="text-sm font-semibold">Tramos sin asignar disponibles ({datos.huecos.length})</h3>
          <div className="max-h-48 overflow-auto border"><table className="w-full text-sm"><thead className="sticky top-0 bg-zinc-100"><tr><th className="p-2 text-left">Desde</th><th className="p-2 text-left">Hasta</th><th className="p-2 text-right">Cantidad</th></tr></thead><tbody>{datos.huecos.length ? datos.huecos.map((h,i) => <tr className="border-t" key={i}><td className="p-2">{h.desde}</td><td className="p-2">{h.hasta}</td><td className="p-2 text-right">{h.hasta - h.desde + 1}</td></tr>) : <tr><td colSpan={3} className="p-3 text-zinc-500">No hay huecos dentro de las emisiones registradas.</td></tr>}</tbody></table></div>
          <h3 className="text-sm font-semibold">Tramos asignados ({datos.asignados.length})</h3>
          <div className="max-h-64 overflow-auto border"><table className="w-full text-sm"><thead className="sticky top-0 bg-zinc-100"><tr><th className="p-2 text-left">Desde</th><th className="p-2 text-left">Hasta</th><th className="p-2 text-left">Socio / externo</th><th className="p-2 text-left">Recibo</th></tr></thead><tbody>{datos.asignados.map((a,i) => <tr className="border-t" key={i}><td className="p-2">{a.desde}</td><td className="p-2">{a.hasta}</td><td className="p-2">{a.socio}</td><td className="p-2">{a.recibo || "—"}</td></tr>)}</tbody></table></div>
        </div>
      </div>
    </div>
  );
}
