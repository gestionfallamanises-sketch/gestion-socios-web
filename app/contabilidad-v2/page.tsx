"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { createPortal } from "react-dom";
import ExportarRemesaExcelButton from "@/app/components/ExportarRemesaExcelButton";
import PrintButton from "@/app/components/PrintButton";
import Sidebar from "@/app/components/Sidebar";

const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

const EJERCICIO = 2027; // Ejercicio migrado a V2.
type Id = number;
type Importe = number | string | null;
type Cuota = {
  IDCuota: Id; NUMCENS: Id; Ejercicio: number; ID_Familia: Id | null;
  IDTarifa:string|null; Tarifa:string|null; EstadoSocio:string|null;
  Familia: string | null; NUMCENS_Pagador: Id | null;
  IDPagadorExterno: Id | null; Pagador: string | null;
  Nombre: string | null; Apellidos: string | null; Metodo: string | null;
  NumeroPlazos: number | null; ImporteAnual: Importe; PagadoCuotaNeto: Importe;
  PendienteCuota: Importe; GastosPendientes: Importe; SaldoNeto: Importe;
  Pendiente: Importe; AFavor: Importe;
};
type Movimiento = {
  IDMovimiento: Id; IDCuota: Id; Operacion: string | null; Fecha: string;
  Tipo: string; Componente: string; Importe: Importe; Metodo: string | null;
  Concepto: string | null; Observaciones: string | null; Origen: string | null;
  IDMovimientoOriginal: Id | null; Redistribuido: boolean;
  IDRecibo: Id | null; IDRemesa: Id | null; IDRemesaAnterior: Id | null;
  NumeroPlazo: number | null; TipoRemesa: string | null; EtiquetaPlazo?: string | null;
};
type Remesa = {
  IDRemesa: Id; IDRemesaAnterior: Id | null; NumeroPlazo: number | null;
  Tipo: string; EtiquetaRemesa?:string|null; FechaRemesa: string | null; FechaVencimiento: string | null;
  FechaCobroOriginal: string | null; Estado: string; Recibos: number;
  Lineas: number; Total: Importe; Devueltos: number; GastosRegistrados: Importe;
  GastosIncluidos: Importe; BorradorRecobro: boolean;
};
type Recibo = {
  IDRecibo: Id; IDRemesa: Id; NUMCENS_Pagador: Id | null;
  IDPagadorExterno: Id | null; Pagador: string; Estado: string; Lineas: number;
  Total: Importe; GastosRegistrados: Importe; TieneDevueltos: boolean; Socios: string;
  GastosIncluidos: Importe; IDReciboOriginal: Id | null; RemesaOrigen: Id | null; TieneRecobro: boolean; EtiquetaPlazo?:string|null;
};
type Tarifa = {IDCuota:string;Descripcion:string|null;CodigoCuota:string|null;Importe:Importe};
type Datos = {
  ejercicio: number; cuotas: Cuota[]; movimientos: Movimiento[]; tarifas:Tarifa[];
  remesas: Remesa[]; recibos: Recibo[];
};
type Pestana = "resumen" | "banco" | "caja" | "cuotas" | "remesas";
type Filtro = "todos" | "pendientes" | "saldados" | "favor";
type Fila = { cuota: Cuota; plazos: number[]; pagos: {importe: number; fecha: string}[]; cobrado:number; gastos:number };
type Grupo = { id: string; nombre: string; filas: Fila[] };
const periodos = Array.from({length: 10}, (_, i) => i + 1);
const formato = new Intl.NumberFormat("es-ES", {style:"currency", currency:"EUR"});
const ordenNombre = new Intl.Collator("es", {sensitivity:"base", numeric:true});
const titulo = (c: Cuota) => [c.Apellidos, c.Nombre].filter(Boolean).join(", ") || "Socio " + c.NUMCENS;
const normalizar = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const esSocioActivo = (c: Cuota) => normalizar(c.EstadoSocio) === "activo";
const cent = (v: Importe | undefined) => Math.round(Number(v ?? 0) * 100);
const euros = (v: number) => formato.format(v / 100);
const suma = (v: number[]) => v.reduce((a,b) => a+b, 0);
const banco = (c: Cuota) => normalizar(c.Metodo) === "banco";
const caja = (c: Cuota) => normalizar(c.Metodo) === "efectivo";
const numRemesa = (r: Pick<Remesa,"IDRemesa"|"NumeroPlazo"|"Tipo"|"EtiquetaRemesa">) =>
  r.EtiquetaRemesa||(r.Tipo==="ORDINARIA"&&r.NumeroPlazo!=null?"P"+r.NumeroPlazo:"E"+r.IDRemesa);
const fecha = (v: string | null) => {
  if (!v) return "—";
  const partes = v.slice(0,10).split("-");
  return partes.length === 3 ? [partes[2], partes[1], partes[0]].join("/") : v;
};
const celda = "border-b border-r border-zinc-200 px-2 py-1 leading-4 align-middle whitespace-nowrap";
const cab = "border-b border-r border-zinc-300 bg-zinc-100 px-2 py-1.5 text-left text-xs font-semibold whitespace-nowrap";
const dineroCelda = celda + " text-right tabular-nums";
const pendienteCelda = dineroCelda + " sticky right-0 bg-white border-l border-zinc-300 font-semibold";
const esManual = (m:Movimiento)=>m.Tipo==="COBRO" && m.IDRecibo===null && !!m.Operacion &&
  (m.Origen?.startsWith("MANUAL:") || m.Origen?.startsWith("V2:MANUAL:"));
const esTraspaso=(m:Movimiento)=>m.Tipo==="AJUSTE"&&!!m.Operacion&&!!m.Origen?.startsWith("V2:TRASPASO:");
const esAnulacionTraspaso=(m:Movimiento)=>m.Tipo==="ANULACION"&&!!m.Origen?.startsWith("V2:ANULA_TRASPASO:");
const hoy = () => new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Madrid",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
type Pago = {cuotas:Cuota[];operacionOriginal?:string;montos?:Record<number,number>;fecha?:string;metodo?:string;observaciones?:string};

const boton = "border border-zinc-300 bg-white px-3 py-2 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50";
const campo = "border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-red-900";

function Totales({filas,cobradoEjercicio}: {filas: Fila[]; cobradoEjercicio?:number}) {
  const valor = (f: keyof Cuota) => suma(filas.map(x=>cent(x.cuota[f] as Importe)));
  const items = [
    {label:"Socios activos", value:filas.length.toLocaleString("es-ES"), style:"text-zinc-900"},
    {label:"Cuotas anuales", value:euros(valor("ImporteAnual")), style:"text-zinc-900"},
    {label:"Gastos añadidos", value:euros(suma(filas.map(f=>f.gastos))), style:"text-amber-800"},
    {label:cobradoEjercicio!=null?"Cobrado neto total":"Cobrado neto activos", value:euros(cobradoEjercicio??suma(filas.map(f=>f.cobrado))), style:"text-emerald-700"},
    {label:"Pendiente total", value:euros(valor("Pendiente")), style:"text-red-900"},
    {label:"Saldo a favor", value:euros(valor("AFavor")), style:"text-emerald-700"},
  ];
  return <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
    {items.map(i=><div key={i.label} className="border border-zinc-200 bg-white px-3 py-2">
      <div className="text-xs font-medium text-zinc-600">{i.label}</div>
      <div className={"text-base font-bold tabular-nums md:text-lg "+i.style}>{i.value}</div>
    </div>)}
  </div>;
}

function filaCuota(c: Cuota, ms: Movimiento[]): Fila {
  const plazos = Array<number>(10).fill(0);
  const operaciones = new Map<string,{importe:number;fecha:string}>();
  const porId = new Map(ms.map(m=>[m.IDMovimiento,m]));
  let gastosCobrados=0;
  for (const m of ms) {
    const original=m.IDMovimientoOriginal!=null?porId.get(m.IDMovimientoOriginal):undefined;
    // Solo se cuentan como cobro de gastos los abonos, recobros y sus
    // devoluciones/anulaciones; un cargo de gastos nunca es un cobro.
    const pagoGastos = m.Componente==="GASTOS" && (
      ["COBRO","RECOBRO","DEVOLUCION"].includes(m.Tipo)
      || (m.Tipo==="ANULACION" && !!original && ["COBRO","RECOBRO","DEVOLUCION"].includes(original.Tipo))
    );
    if (pagoGastos) gastosCobrados-=cent(m.Importe);
    if (m.Componente!=="CUOTA" && !pagoGastos) continue;
    const neto = -cent(m.Importe);
    const p = m.NumeroPlazo;
    if (m.TipoRemesa === "ORDINARIA" && p !== null && p >= 1 && p <= 10) plazos[p-1]+=neto;
    const origen = m.Tipo === "ANULACION" ? original : m;
    if (origen && esManual(origen)) {
      const clave = origen.Operacion!;
      const anterior = operaciones.get(clave);
      operaciones.set(clave, {importe:(anterior?.importe || 0)+neto, fecha:origen.Fecha});
    }
  }
  // Saldo autoritativo: la vista SQL V2. Aquí solo se agrupan importes para mostrarlos.
  return {
    cuota:c, plazos,
    pagos:[...operaciones.values()].filter(p=>p.importe!==0).sort((a,b)=>a.fecha.localeCompare(b.fecha)),
    cobrado:cent(c.PagadoCuotaNeto)+gastosCobrados,
    gastos:cent(c.GastosPendientes)+gastosCobrados,
  };
}

function agrupar(filas: Fila[], esBanco: boolean): Grupo[] {
  const grupos = new Map<string,Grupo>();
  for (const f of filas) {
    const c = f.cuota;
    const pagadorId = c.NUMCENS_Pagador ?? c.NUMCENS;
    const id = esBanco
      ? (c.IDPagadorExterno != null ? "externo:"+c.IDPagadorExterno : "pagador:"+pagadorId)
      : (c.ID_Familia != null ? "familia:"+c.ID_Familia : "socio:"+c.NUMCENS);
    const nombre = esBanco
      ? ((c.Pagador || titulo(c)) + (c.IDPagadorExterno != null ? " · Externo" : " · Socio "+pagadorId))
      : (c.Familia || (c.ID_Familia != null ? "Familia "+c.ID_Familia : titulo(c)));
    if (!grupos.has(id)) grupos.set(id, {id,nombre,filas:[]});
    grupos.get(id)!.filas.push(f);
  }
  return [...grupos.values()].map(g=>({...g,filas:g.filas.sort((a,b)=>ordenNombre.compare(titulo(a.cuota),titulo(b.cuota)))}))
    .sort((a,b)=>ordenNombre.compare(a.nombre,b.nombre));
}

function TablaCuotas({filas, esBanco, abrir, pagar}: {filas:Fila[];esBanco:boolean;abrir:(c:Cuota)=>void;pagar:(cs:Cuota[])=>void}) {
  const grupos = agrupar(filas, esBanco);
  const n = esBanco ? 10 : Math.max(1,...filas.map(f=>f.pagos.length));
  const indices = Array.from({length:n},(_,i)=>i);
  const columnas = esBanco ? periodos.map(p=>"P"+p) : indices.map(i=>"Pago "+(i+1));
  const valor = (f:Fila,i:number) => esBanco ? f.plazos[i] || 0 : f.pagos[i]?.importe || 0;
  const otros = (f:Fila) => f.cobrado - suma(indices.map(i=>valor(f,i)));
  const mostrarFavor=filas.some(f=>cent(f.cuota.AFavor)>0);
  const columnasTotal=n+8+(mostrarFavor?1:0);
  function subtotal(fs:Fila[], label:string) {
    const total = (key:keyof Cuota)=>suma(fs.map(f=>cent(f.cuota[key] as Importe)));
    return <tr className="bg-zinc-100 font-semibold text-zinc-800 text-xs">
      <td className={celda} colSpan={3}>{label} ({fs.length})</td>
      <td className={dineroCelda}>{euros(total("ImporteAnual"))}</td>
      <td className={dineroCelda}>{euros(suma(fs.map(f=>f.gastos)))}</td>
      {indices.map(i=><td key={i} className={dineroCelda}>{euros(suma(fs.map(f=>valor(f,i))))}</td>)}
      <td className={dineroCelda}>{euros(suma(fs.map(otros)))}</td>
      <td className={dineroCelda}>{euros(suma(fs.map(f=>f.cobrado)))}</td>
      {mostrarFavor&&<td className={dineroCelda}>{euros(total("AFavor"))}</td>}
      <td className={pendienteCelda+" !bg-zinc-100 text-red-900"}>{euros(total("Pendiente"))}</td>
    </tr>;
  }
  return <div className="overflow-auto border border-zinc-200 bg-white max-h-[76vh]">
    <table className="w-full border-separate border-spacing-0 text-xs">
      <thead className="sticky top-0 z-10"><tr>
        <th className={cab}>N.º socio</th><th className={cab}>Apellidos y nombre</th>
        <th className={cab} title="Número de plazos">Plazos</th><th className={cab+" text-right"}>Cuota</th>
        <th className={cab+" text-right"} title="Gastos añadidos, pagados o pendientes">Gastos</th>
        {columnas.map(x=><th key={x} className={cab+" text-right"} title={esBanco?"Plazo "+x.slice(1):undefined}>{x}</th>)}
        <th className={cab+" text-right"}>Otros pagos / ajustes</th>
        <th className={cab+" text-right"}>Cobrado</th>
        {mostrarFavor&&<th className={cab+" text-right"}>A favor</th>}
        <th className={cab+" text-right sticky right-0 border-l border-zinc-300"}>Pendiente</th>
      </tr></thead>
      {grupos.map(g=>{
        const primero=g.filas[0].cuota;
        const cabecera=g.filas.length>1 || (esBanco && (primero.IDPagadorExterno!=null || (primero.NUMCENS_Pagador!=null && primero.NUMCENS_Pagador!==primero.NUMCENS)));
        return <tbody key={g.id}>
        {cabecera&&<tr className="bg-red-50 text-red-950">
          <td colSpan={columnasTotal} className="border-b border-red-100 px-2 py-0.5 text-xs font-semibold leading-4">
            <span>{g.nombre} · {g.filas.length} {g.filas.length===1?"socio":"socios"}</span>
            {g.filas.length>1&&<button type="button" className="ml-3 text-xs font-medium underline disabled:opacity-40" disabled={!g.filas.some(f=>cent(f.cuota.Pendiente)>0)} onClick={()=>pagar(g.filas.map(f=>f.cuota))}>Pago grupo visible</button>}
          </td>
        </tr>}
        {g.filas.map(f=>{const c=f.cuota;return <tr key={c.IDCuota} className="hover:bg-zinc-50">
          <td className={celda+" tabular-nums"}>{c.NUMCENS}</td>
          <td className={celda}><div className="flex items-center justify-between gap-2">
            <button type="button" className="font-medium text-red-900 hover:underline text-left" onClick={()=>abrir(c)}>{titulo(c)}</button>
            {cent(c.Pendiente)>0&&<button type="button" className="shrink-0 text-[11px] font-medium text-red-900 underline" onClick={()=>pagar([c])} aria-label={"Registrar pago socio "+c.NUMCENS}>+ Pago</button>}
          </div></td>
          <td className={celda+" text-center"}>{c.NumeroPlazos ?? "—"}</td>
          <td className={dineroCelda}>{euros(cent(c.ImporteAnual))}</td>
          <td className={dineroCelda+(f.gastos?" text-amber-800":" text-zinc-400")} title={"Gastos pendientes: "+euros(cent(c.GastosPendientes))}>{f.gastos?euros(f.gastos):"—"}</td>
          {indices.map(i=>{const v=valor(f,i);return <td key={i} className={dineroCelda+(v<0?" text-red-700":v?" text-zinc-900":" text-zinc-400")} title={!esBanco && f.pagos[i]?fecha(f.pagos[i].fecha):undefined}>{v?euros(v):"—"}</td>;})}
          <td className={dineroCelda}>{otros(f)?euros(otros(f)):"—"}</td>
          <td className={dineroCelda+" font-semibold"}>{euros(f.cobrado)}</td>
          {mostrarFavor&&<td className={dineroCelda}>{cent(c.AFavor)?euros(cent(c.AFavor)):"—"}</td>}
          <td className={pendienteCelda+(cent(c.Pendiente)>0?" text-red-900":" text-emerald-700")}>{euros(cent(c.Pendiente))}</td>
        </tr>;})}
        {g.filas.length>1 && subtotal(g.filas,"Subtotal visible")}
      </tbody>;})}
      {!filas.length && <tbody><tr><td colSpan={columnasTotal} className="p-6 text-center text-zinc-500">No hay socios que coincidan con los filtros.</td></tr></tbody>}
      {!!filas.length && <tfoot>{subtotal(filas,"TOTAL VISIBLE")}</tfoot>}
    </table>
  </div>;
}

type FilaHistorial = {
  id:string;fecha:string;orden:number;label:string;metodo:string;importe:number;
  clase:"abono"|"cargo"|"anulado";operacion?:string;
  movimientos:Movimiento[];anulaciones:Movimiento[];
};
function historialAgrupado(ms:Movimiento[]):FilaHistorial[] {
  const manuales=new Map<string,Movimiento[]>();
  const otros=new Map<string,Movimiento[]>();
  const inversos=new Map<number,Movimiento[]>();
  for(const m of ms){
    if(m.Tipo==="ANULACION"&&m.IDMovimientoOriginal!=null){
      const arr=inversos.get(m.IDMovimientoOriginal)||[];
      arr.push(m);inversos.set(m.IDMovimientoOriginal,arr);
    }
    if(esManual(m)&&m.Operacion){
      const arr=manuales.get(m.Operacion)||[];arr.push(m);manuales.set(m.Operacion,arr);
    }
  }
  const manualIds=new Set([...manuales.values()].flat().map(m=>m.IDMovimiento));
  for(const m of ms){
    if(manualIds.has(m.IDMovimiento))continue;
    if(m.Tipo==="ANULACION"&&m.IDMovimientoOriginal!=null&&manualIds.has(m.IDMovimientoOriginal))continue;
    const k=m.IDRecibo!=null?"recibo:"+m.IDRecibo+":"+m.Tipo+":"+m.Fecha
      :"mov:"+m.IDMovimiento;
    const arr=otros.get(k)||[];arr.push(m);otros.set(k,arr);
  }
  const filas:FilaHistorial[]=[];
  for(const [op,arr] of manuales){
    const base=arr[0];
    const anulaciones=arr.flatMap(m=>inversos.get(m.IDMovimiento)||[]);
    const original=-suma(arr.map(m=>cent(m.Importe)));
    const restante=original-suma(anulaciones.map(m=>cent(m.Importe)));
    const anulado=anulaciones.length>0&&restante===0;
    const editado=anulado&&anulaciones.some(m=>normalizar(m.Observaciones).startsWith("edicion de pago"));
    filas.push({
      id:"manual:"+op,fecha:base.Fecha,orden:Math.max(...arr.map(m=>m.IDMovimiento)),
      label:anulado?(editado?"Pago sustituido":"Pago anulado"):anulaciones.length?"Pago parcialmente anulado":"Pago",
      metodo:base.Metodo||"—",importe:anulado?original:restante,
      clase:anulado?"anulado":restante<0?"cargo":"abono",operacion:op,movimientos:arr,anulaciones
    });
  }
  for(const [id,arr] of otros){
    const m=arr[0];
    const firmado=suma(arr.map(x=>cent(x.Importe)));
    const label=esTraspaso(m)?(firmado>0?"Traspaso de saldo enviado":"Traspaso de saldo recibido"):
      esAnulacionTraspaso(m)?"Anulación de traspaso":
      m.Tipo==="COBRO"?(m.IDRecibo!=null?(normalizar(m.Concepto).startsWith("recobro")?"Recobro":"Cobro banco"):"Pago"):
      m.Tipo==="DEVOLUCION"?"Recibo devuelto":m.Tipo==="GASTO"?"Gasto devolución":
      m.Tipo==="RECOBRO"?"Recobro":m.Tipo==="ANULACION"?"Anulación":
      firmado>=0?"Ajuste de deuda":"Abono de ajuste";
    const metodo=m.IDRemesa!=null
      ?[...new Set(arr.map(x=>x.EtiquetaPlazo||(x.TipoRemesa==="ORDINARIA"&&x.NumeroPlazo!=null?"P"+x.NumeroPlazo:"E"+x.IDRemesa)))].join(" · ")
      :(esTraspaso(m)||esAnulacionTraspaso(m)?"Traspaso familiar":m.Metodo||"—");
    filas.push({id,fecha:m.Fecha,orden:Math.max(...arr.map(x=>x.IDMovimiento)),label,metodo,
      importe:Math.abs(firmado),clase:firmado>0?"cargo":"abono",operacion:esTraspaso(m)?m.Operacion||undefined:undefined,movimientos:arr,anulaciones:[]});
  }
  return filas.sort((a,b)=>b.fecha.localeCompare(a.fecha)||b.orden-a.orden);
}
const notaMovimiento=(m:Movimiento)=>normalizar(m.Observaciones).startsWith("edicion de pago")
  ?"Pago sustituido al editarlo":m.Observaciones||"";

function Historial({cuota:c, movimientos, activos, traspasosActivos, cerrar, pagar, editar, anular, traspasar, anularTraspaso, ocupado}: {
  cuota:Cuota;movimientos:Movimiento[];activos:Set<string>;traspasosActivos:Set<string>;cerrar:()=>void;
  pagar:()=>void;editar:(op:string)=>void;anular:(op:string)=>void;traspasar:()=>void;anularTraspaso:(op:string)=>void;ocupado:boolean;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [mostrarAnulados,setMostrarAnulados]=useState(false);
  const [imprimirHistorial,setImprimirHistorial]=useState(false);
  useEffect(()=>{
    const d = dialogo.current;
    d?.showModal();
    return ()=>{ if(d?.open) d.close(); };
  },[]);
  const filas=historialAgrupado(movimientos);
  const visibles=filas.filter(f=>mostrarAnulados||f.clase!=="anulado");
  const anulados=filas.filter(f=>f.clase==="anulado").length;
  const total=filaCuota(c,movimientos);
  return <dialog ref={dialogo} onCancel={e=>{e.preventDefault();if(!ocupado)cerrar();}} className="fixed inset-0 m-auto max-h-[88vh] w-[95vw] max-w-4xl overflow-auto border-0 bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-black/40">
    <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-white px-3 py-2">
      <div><h2 className="text-base font-bold">{titulo(c)}</h2><p className="text-xs text-zinc-500">Socio {c.NUMCENS} · Historial</p></div>
      <div className="flex flex-wrap gap-2"><button type="button" className={boton+" !py-1.5"} onClick={()=>setImprimirHistorial(true)}>Imprimir</button><button type="button" className={boton+" !py-1.5"} onClick={()=>void descargarInforme(informeHistorial(c,movimientos,visibles))}>Excel</button><button className="bg-red-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-950 disabled:opacity-40" disabled={ocupado||cent(c.Pendiente)<=0} onClick={pagar}>Registrar pago</button>{cent(c.AFavor)>0&&c.ID_Familia!=null&&<button type="button" className={boton+" !py-1.5 text-emerald-800"} disabled={ocupado} onClick={traspasar}>Traspasar saldo</button>}<button className={boton+" !py-1.5"} disabled={ocupado} onClick={cerrar} autoFocus>Cerrar</button></div>
    </div>
    <div className="space-y-2 p-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs">
        {[
          {label:"Cuota anual",valor:cent(c.ImporteAnual),clase:""},
          {label:"Gastos añadidos",valor:total.gastos,clase:"text-amber-800"},
          {label:"Cobrado neto",valor:total.cobrado,clase:"text-emerald-700"},
          {label:cent(c.AFavor)>0?"A favor":"Pendiente",valor:cent(c.AFavor)>0?cent(c.AFavor):cent(c.Pendiente),clase:cent(c.AFavor)>0?"text-emerald-700":"text-red-900"}
        ].map(x=><div key={x.label}><div className="text-zinc-500">{x.label}</div><div className={"text-base font-bold tabular-nums "+x.clase}>{euros(x.valor)}</div></div>)}
      </div>
      {anulados>0&&<label className="flex items-center gap-2 text-xs text-zinc-600"><input type="checkbox" className="accent-red-900" checked={mostrarAnulados} onChange={e=>setMostrarAnulados(e.target.checked)}/> Mostrar pagos anulados o sustituidos ({anulados})</label>}
      <div className="overflow-x-auto border border-zinc-200">
        <table className="w-full text-xs"><thead><tr>{["Fecha","Movimiento","Método / remesa","Importe","Acciones"].map(t=><th key={t} className={cab}>{t}</th>)}</tr></thead>
          <tbody>{visibles.map(f=>{
            const detalle=[...f.movimientos,...f.anulaciones];
            const hayDetalle=detalle.length>1||detalle.some(m=>!!m.Observaciones||m.Redistribuido);
            return <tr key={f.id} className={f.clase==="anulado"?"bg-zinc-50 text-zinc-500":""}>
            <td className={celda}>{fecha(f.fecha)}</td>
            <td className="border-b border-r border-zinc-200 px-2 py-1 leading-4">
              <span className={f.clase==="anulado"?"":"font-medium"}>{f.label}</span>
              {hayDetalle&&<details className="inline-block ml-2 align-top text-zinc-500"><summary className="cursor-pointer text-[11px] underline">Detalle</summary>
                <div className="space-y-0.5 pt-1 text-[11px]">
                {detalle.map(m=><div key={m.IDMovimiento}>
                  {m.Tipo==="ANULACION"?"Anulación · ":""}{m.Componente==="GASTOS"?"Gastos":"Cuota"}: {euros(Math.abs(cent(m.Importe)))}
                  {m.Tipo==="ANULACION"&&" · "+fecha(m.Fecha)}
                  {m.Redistribuido&&" · Aplicación redistribuida"}
                  {notaMovimiento(m)&&" · "+notaMovimiento(m)}
                </div>)}
                </div></details>}
            </td>
            <td className={celda}>{f.metodo}</td>
            <td className={dineroCelda+(f.clase==="anulado"?" line-through text-zinc-500":f.clase==="cargo"?" text-red-900":" text-emerald-700")}>{euros(Math.abs(f.importe))}</td>
            <td className={celda}>{f.operacion&&traspasosActivos.has(f.operacion)&&<button type="button" className="text-red-900 underline disabled:opacity-40" disabled={ocupado} onClick={()=>anularTraspaso(f.operacion!)}>Anular traspaso</button>}{f.operacion&&activos.has(f.operacion)&&f.clase!=="anulado"&&
              <div className="flex gap-2"><button type="button" className="text-red-900 underline disabled:opacity-40" disabled={ocupado} onClick={()=>editar(f.operacion!)}>Editar</button><button type="button" className="text-red-900 underline disabled:opacity-40" disabled={ocupado} onClick={()=>anular(f.operacion!)}>Anular</button></div>}
            </td>
          </tr>;})}
          {!visibles.length&&<tr><td colSpan={5} className="p-4 text-center text-zinc-500">No hay movimientos visibles.</td></tr>}</tbody>
        </table>
      </div>
      <p className="text-[11px] text-zinc-500">Los pagos reducen la deuda; los recibos devueltos y los gastos la aumentan.</p>
    </div>
    {imprimirHistorial&&<VistaInforme informe={informeHistorial(c,movimientos,visibles)} cerrar={()=>setImprimirHistorial(false)}/>}
  </dialog>;
}

function PagoModal({pago, cerrar, guardado}: {pago:Pago;cerrar:()=>void;guardado:()=>void}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [operacion] = useState(()=>crypto.randomUUID());
  const [fechaPago,setFechaPago]=useState(pago.fecha?.slice(0,10)||hoy());
  const met=normalizar(pago.metodo);
  const [metodo,setMetodo]=useState(!pago.operacionOriginal?"EFECTIVO":met==="transferencia"?"TRANSFERENCIA":met==="bizum"?"BIZUM":["efectivo","metalico"].includes(met)?"EFECTIVO":"");
  const [obs,setObs]=useState(pago.observaciones||"");
  const [montos,setMontos]=useState<Record<number,string>>(()=>Object.fromEntries(pago.cuotas.map(c=>[c.IDCuota,pago.montos?.[c.IDCuota]!=null?((pago.montos[c.IDCuota])/100).toFixed(2):""])));
  const [cobrando,setCobrando]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    const d=ref.current;d?.showModal();
    return()=>{if(d?.open)d.close();};
  },[]);
  const aCentimos=(texto:string)=>{
    const t=texto.trim().replace(",",".");
    if(!t)return 0;
    if(!/^\d+(?:\.\d{1,2})?$/.test(t))return NaN;
    const c=Math.round(Number(t)*100);
    return Number.isSafeInteger(c)&&c<=100000000?c:NaN;
  };
  const importes=pago.cuotas.map(c=>({idcuota:c.IDCuota,centimos:aCentimos(montos[c.IDCuota]||"")}));
  const valido=importes.every(x=>Number.isFinite(x.centimos)&&x.centimos>=0);
  const total=valido?suma(importes.map(x=>x.centimos)):0;
  async function guardar(){
    if(cobrando)return;
    if(!valido||total<=0||!fechaPago||!metodo){setError("Introduce los importes, el método y una fecha válida.");return;}
    setCobrando(true);setError("");
    try {
      const {error:err}=await (supabase as any).rpc("contabilidad_v2_guardar_pago",{
        p_ejercicio:EJERCICIO,p_operacion:operacion,p_fecha:fechaPago,p_metodo:metodo,
        p_observaciones:obs,p_lineas:importes.filter(x=>x.centimos>0).map(x=>({idcuota:x.idcuota,importe:(x.centimos/100).toFixed(2)})),
        p_sustituye:pago.operacionOriginal||null
      });
      if(err)throw new Error(err.message);
      guardado();
    } catch(e){setError(e instanceof Error?e.message:"No se ha podido guardar el pago.");}
    finally{setCobrando(false);}
  }
  return <dialog ref={ref} onCancel={e=>{e.preventDefault();if(!cobrando)cerrar();}} className="fixed inset-0 m-auto max-h-[90vh] w-[95vw] max-w-3xl overflow-auto border-0 bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-black/40">
    <div className="flex items-center justify-between border-b border-zinc-200 p-4"><div><h2 className="text-lg font-bold text-red-900">{pago.operacionOriginal?"Editar pago manual":"Registrar pago"}</h2><p className="text-xs text-zinc-500">Contabilidad V2 · {pago.cuotas.length} socio(s)</p></div><button className={boton} disabled={cobrando} onClick={cerrar}>Cerrar</button></div>
    <div className="space-y-3 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">Fecha<input type="date" className={campo+" mt-1 block w-full"} max={hoy()} value={fechaPago} disabled={cobrando} onChange={e=>setFechaPago(e.target.value)}/></label>
        <label className="text-sm font-medium">Método<select className={campo+" mt-1 block w-full"} disabled={cobrando} value={metodo} onChange={e=>setMetodo(e.target.value)}><option value="" disabled>Seleccionar método</option><option value="EFECTIVO">Efectivo</option><option value="TRANSFERENCIA">Transferencia</option><option value="BIZUM">Bizum</option></select></label>
      </div>
      {pago.operacionOriginal&&<p className="text-xs text-zinc-600">Se anulará la operación original completa y se registrará este pago en su lugar. El saldo mostrado es el actual, antes de anularla.</p>}
      <div className="overflow-x-auto border border-zinc-200"><table className="w-full text-sm"><thead><tr>{["Socio","Nombre","Pendiente","Gastos pendientes","Importe a pagar"].map(t=><th key={t} className={cab}>{t}</th>)}</tr></thead><tbody>
        {pago.cuotas.map(c=><tr key={c.IDCuota}><td className={celda}>{c.NUMCENS}</td><td className="border-b border-r border-zinc-200 p-2">{titulo(c)}</td><td className={dineroCelda}>{euros(cent(c.Pendiente))}</td><td className={dineroCelda}>{euros(cent(c.GastosPendientes))}</td>
          <td className={celda}><div className="flex items-center gap-1"><input aria-label={"Importe socio "+c.NUMCENS} inputMode="decimal" placeholder="0,00" className={campo+" w-24 text-right"} disabled={cobrando} value={montos[c.IDCuota]||""} onChange={e=>setMontos(prev=>({...prev,[c.IDCuota]:e.target.value}))}/>{!pago.operacionOriginal&&<button type="button" disabled={cobrando} className="text-xs text-red-900 underline" onClick={()=>setMontos(prev=>({...prev,[c.IDCuota]:(cent(c.Pendiente)/100).toFixed(2)}))}>Todo</button>}</div></td>
        </tr>)}
      </tbody><tfoot><tr className="bg-zinc-100 font-semibold"><td colSpan={4} className={celda}>Total de la operación</td><td className={dineroCelda}>{valido?euros(total):"Importe inválido"}</td></tr></tfoot></table></div>
      <label className="block text-sm font-medium">Observaciones<textarea className={campo+" mt-1 block w-full"} rows={2} maxLength={500} disabled={cobrando} value={obs} onChange={e=>setObs(e.target.value)}/></label>
      <p className="text-xs text-zinc-600">Los pagos nuevos o con importe modificado abonan primero los gastos pendientes y después la cuota. No se permite pagar por encima de la deuda. Solo se modificará V2.</p>
      {error&&<div role="alert" className="border border-red-200 bg-red-50 p-3 text-sm text-red-900">{error}</div>}
      <div className="flex justify-end gap-2"><button className={boton} disabled={cobrando} onClick={cerrar}>Cancelar</button><button type="button" className="bg-red-900 px-4 py-2 text-sm font-semibold text-white hover:bg-red-950 disabled:opacity-40" disabled={cobrando||!valido||total<=0||!metodo} onClick={()=>void guardar()}>{cobrando?"Guardando…":pago.operacionOriginal?"Guardar cambios":"Registrar "+euros(total)}</button></div>
    </div>
  </dialog>;
}

type LineaRecobro = {
  IDDetalle:Id; IDRecibo:Id; IDCuota:Id; RemesaOrigen:Id;
  NUMCENS:Id;Socio:string;CuentaFinal:string;Cuota:Importe;GastosOrigen:Importe;
  Gastos:Importe;Total:Importe;Pendiente:Importe;Error:string|null;
};
type PrevisionRecobro = {lineas:LineaRecobro[];valido:boolean;cuota:Importe;gastos:Importe;total:Importe;huella:string};
const puedeRecobrar=(b:Recibo,r:Remesa|undefined)=>!!r&&r.Estado==="COBRADA"&&
  (b.Estado==="DEVUELTO"||b.Estado==="DEVUELTA")&&!b.TieneRecobro;

function PrevisualizarRecobro({ids,recibos,cerrar,creado}:{
  ids:Id[];recibos:Recibo[];cerrar:()=>void;creado:(id:Id)=>void;
}){
  const dialogo=useRef<HTMLDialogElement>(null);
  const [operacion]=useState(()=>crypto.randomUUID());
  const [prev,setPrev]=useState<PrevisionRecobro|null>(null);
  const [cargando,setCargando]=useState(true);
  const [generando,setGenerando]=useState(false);
  const [vencimiento,setVencimiento]=useState("");
  const [error,setError]=useState("");
  useEffect(()=>{
    const d=dialogo.current;d?.showModal();
    return()=>{if(d?.open)d.close();};
  },[]);
  useEffect(()=>{
    let activo=true;
    async function consultar(){
      try{
        const {data,error:err}=await (supabase as any).rpc("contabilidad_v2_previsualizar_recobro",{
          p_ejercicio:EJERCICIO,p_recibos:ids
        });
        if(err)throw new Error(err.message);
        if(!data||!Array.isArray(data.lineas)||!data.huella)throw new Error("No se ha podido obtener el reparto del recobro.");
        if(activo)setPrev(data as PrevisionRecobro);
      }catch(e){if(activo)setError(e instanceof Error?e.message:"Error preparando el recobro.");}
      finally{if(activo)setCargando(false);}
    }
    void consultar();
    return()=>{activo=false;};
  },[ids]);
  async function generar(){
    if(!prev?.valido||generando||!vencimiento||cent(prev.total)<=0)return;
    setGenerando(true);setError("");
    try{
      const {data,error:err}=await (supabase as any).rpc("contabilidad_v2_generar_recobro",{
        p_ejercicio:EJERCICIO,p_recibos:ids,p_vencimiento:vencimiento,
        p_operacion:operacion,p_huella:prev.huella
      });
      if(err)throw new Error(err.message);
      const id=Number(data);
      if(!Number.isSafeInteger(id)||id<=0)throw new Error("Actualiza el listado para comprobar si se ha generado.");
      creado(id);
    }catch(e){setError(e instanceof Error?e.message:"Error generando el borrador.");}
    finally{setGenerando(false);}
  }
  const grupos=prev?ids.map(id=>({recibo:recibos.find(b=>b.IDRecibo===id),id,lineas:prev.lineas.filter(l=>l.IDRecibo===id)})):[];
  return <dialog ref={dialogo} onCancel={e=>{e.preventDefault();if(!generando)cerrar();}} className="fixed inset-0 m-auto max-h-[88vh] w-[95vw] max-w-5xl overflow-auto border-0 bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-black/40">
    <div className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-200 bg-white px-3 py-2">
      <div><h2 className="text-base font-bold text-red-900">Volver a cobrar · Remesa extraordinaria</h2><p className="text-xs text-zinc-500">{ids.length} recibo(s) seleccionado(s)</p></div>
      <button className={boton+" !py-1.5"} disabled={generando} onClick={cerrar}>Cerrar</button>
    </div>
    <div className="space-y-3 p-3">
      {cargando&&<p className="p-3 text-center text-sm text-zinc-500">Comprobando reparto, gastos y deuda pendiente…</p>}
      {prev&&<>
        <div className="grid grid-cols-3 gap-2 border border-zinc-200 bg-zinc-50 p-2 text-xs">
          <div>Cuota a recobrar<div className="text-lg font-bold">{euros(cent(prev.cuota))}</div></div>
          <div>Gastos a recobrar<div className="text-lg font-bold text-amber-800">{euros(cent(prev.gastos))}</div></div>
          <div>Total remesa<div className="text-lg font-bold text-red-900">{euros(cent(prev.total))}</div></div>
        </div>
        <div className="overflow-auto border border-zinc-200">
          <table className="w-full text-xs"><thead><tr>{["N.º","Socio","Cuota original","Gastos a cobrar","Total","Comprobación"].map(t=><th key={t} className={cab}>{t}</th>)}</tr></thead>
          {grupos.map(g=><tbody key={g.id}>
            <tr className="bg-red-50 text-red-950"><td colSpan={6} className="border-b border-red-100 px-2 py-1 font-semibold">Remesa {g.recibo?.EtiquetaPlazo??"—"} · {g.recibo?.Pagador||"Recibo"} · Cuenta terminada en {g.lineas[0]?.CuentaFinal||"—"}</td></tr>
            {g.lineas.map(l=><tr key={l.IDDetalle}>
              <td className={celda}>{l.NUMCENS}</td><td className="border-b border-r border-zinc-200 px-2 py-1">{l.Socio}</td>
              <td className={dineroCelda}>{euros(cent(l.Cuota))}</td>
              <td className={dineroCelda}>{euros(cent(l.Gastos))}{cent(l.Gastos)!==cent(l.GastosOrigen)&&<span className="block text-[10px] text-zinc-500">de {euros(cent(l.GastosOrigen))}</span>}</td>
              <td className={dineroCelda+" font-semibold"}>{euros(cent(l.Total))}</td>
              <td className="border-b border-r border-zinc-200 px-2 py-1">{l.Error?<span className="text-red-800">{l.Error}</span>:<span className="text-emerald-700">Correcto</span>}</td>
            </tr>)}
            <tr className="bg-zinc-100 font-semibold"><td colSpan={2} className={celda}>Total del recibo</td><td className={dineroCelda}>{euros(suma(g.lineas.map(l=>cent(l.Cuota))))}</td><td className={dineroCelda}>{euros(suma(g.lineas.map(l=>cent(l.Gastos))))}</td><td className={dineroCelda}>{euros(suma(g.lineas.map(l=>cent(l.Total))))}</td><td className={celda}/></tr>
          </tbody>)}</table>
        </div>
        {!prev.valido&&<p className="border border-red-200 bg-red-50 p-2 text-xs text-red-900">Hay líneas que necesitan revisión. No se generará una remesa parcial automáticamente.</p>}
        <label className="block text-sm font-medium">Fecha de vencimiento<input type="date" className={campo+" mt-1 block w-56"} value={vencimiento} disabled={generando} onChange={e=>setVencimiento(e.target.value)}/></label>
        <p className="text-xs text-zinc-600">Borrador interno: no se enviará al banco ni se contabilizará como pagado. Si la remesa ya se envió, indica su vencimiento real. Comprueba los importes y las referencias.</p>
      </>}
      {error&&<div role="alert" className="border border-red-200 bg-red-50 p-2 text-sm text-red-900">{error}</div>}
      <div className="flex justify-end gap-2"><button className={boton} disabled={generando} onClick={cerrar}>Cancelar</button>
        <button type="button" className="bg-red-900 px-4 py-2 text-sm font-semibold text-white hover:bg-red-950 disabled:opacity-40" disabled={generando||cargando||!prev?.valido||!vencimiento||cent(prev?.total)<=0} onClick={()=>void generar()}>{generando?"Generando…":"Generar borrador"+(prev?" · "+euros(cent(prev.total)):"")}</button>
      </div>
    </div>
  </dialog>;
}

type LineaExportacion={
  IDDetalle:Id;NUMCENS:Id;Nombre:string|null;Apellidos:string|null;
  FechaPrimerAlta:string|null;NUMCENS_Pagador:Id|null;
  IDPlazoAnterior:Id|null;NumeroPlazoAnterior:number|null;
  NombrePagador:string|null;ApellidosPagador:string|null;
  ImporteCuota:Importe;ImporteGastos:Importe;EtiquetaPlazo?:string|null;
};
type ReciboExportacion={
  IDRecibo:Id;IDReciboOriginal:Id|null;Estado:string;NUMCENS_Pagador:Id|null;
  TitularCuenta:string|null;IBAN:string|null;
  NombrePagador:string|null;ApellidosPagador:string|null;
  NombreExterno:string|null;ApellidosExterno:string|null;
  ReferenciaAdeudo:string|null;ReferenciaMandato:string|null;FechaMandato:string|null;
  RemesaOrigen:Id|null;RemesaAnteriorOrigen:Id|null;EjercicioOrigen:number;
  PlazoOrigen:number|null;OrigenCompleto:boolean;
  Lineas:LineaExportacion[];LineasOrigen:LineaExportacion[];
  Importe:Importe;GastosIncluidos:Importe;EtiquetaPlazo?:string|null;
};
type RemesaExportacion={
  IDRemesa:Id;IDRemesaAnterior:Id|null;Ejercicio:number;NumeroPlazo:number|null;
  Tipo:string;EtiquetaRemesa?:string|null;FechaRemesa:string|null;FechaVencimiento:string|null;Estado:string;Total:Importe;
};
type DatosExportacion={remesa:RemesaExportacion;recibos:ReciboExportacion[]};
type FilaExcel={
  IDRecibo:Id;NombreDeudor:string;ReferenciaMandato:string;IBAN:string;
  Concepto:string;FechaMandato:string|null;ReferenciaAdeudo:string;
  Importe:number;Gastos:number;RemesaOrigen:Id|null;Estado:string;EtiquetaPlazo?:string|null;
  Lineas:LineaExportacion[];Incidencias:string[];
};
const ordenLineaAntigua=(a:LineaExportacion,b:LineaExportacion)=>{
  const na=(a.Apellidos||"")+" "+(a.Nombre||"");
  const nb=(b.Apellidos||"")+" "+(b.Nombre||"");
  return na.localeCompare(nb,"es")||
    (a.NUMCENS_Pagador??Number.MAX_SAFE_INTEGER)-(b.NUMCENS_Pagador??Number.MAX_SAFE_INTEGER)||
    a.NUMCENS-b.NUMCENS||a.IDDetalle-b.IDDetalle;
};
const fechaISOValida=(v:string|null|undefined)=>!!v&&/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(v);
function adaptarExportacion(data:DatosExportacion):FilaExcel[]{
  const r=data.remesa;
  return data.recibos.map(b=>{
    const origen=[...(b.LineasOrigen||[])].sort(ordenLineaAntigua);
    const lineas=[...(b.Lineas||[])].sort(ordenLineaAntigua);
    const primera=origen[0];
    const pagador=primera?.NUMCENS_Pagador??b.NUMCENS_Pagador??primera?.NUMCENS;
    const nombrePagador=primera?.NombrePagador||primera?.ApellidosPagador
      ? (primera.ApellidosPagador||"")+", "+(primera.NombrePagador||"")
      : b.NombrePagador||b.ApellidosPagador
      ? (b.ApellidosPagador||"")+", "+(b.NombrePagador||"")
      : b.NombreExterno||b.ApellidosExterno
      ? (b.ApellidosExterno||"")+", "+(b.NombreExterno||"")
      : "";
    const nombre=b.TitularCuenta?.trim()?b.TitularCuenta:nombrePagador.trim()===","?"":nombrePagador;
    // En los recibos históricos se respeta el mandato que producía el
    // exportador anterior (incluidas las excepciones de plazo).
    const plazoHistorico=primera?.NumeroPlazoAnterior??b.PlazoOrigen;
    const mandato=b.ReferenciaMandato||
      (b.RemesaAnteriorOrigen!=null&&pagador!=null&&plazoHistorico!=null
        ? pagador+"-"+b.EjercicioOrigen+"-"+plazoHistorico : "");
    const fechaMandato=b.FechaMandato||(b.RemesaAnteriorOrigen!=null?primera?.FechaPrimerAlta||null:null);
    const adeudo=b.ReferenciaAdeudo||
      (b.IDReciboOriginal==null&&r.IDRemesaAnterior!=null&&primera?.IDPlazoAnterior!=null
        ? "R"+r.IDRemesaAnterior+"-P"+primera.IDPlazoAnterior:"");
    const concepto=lineas.map(l=>l.NUMCENS).join("-")+"/"+r.Ejercicio+"/"+(plazoHistorico??r.NumeroPlazo??"");
    const incidencias:string[]=[];
    if(!nombre.trim())incidencias.push("Falta nombre deudor");
    if(!b.IBAN?.trim())incidencias.push("Falta cuenta");
    if(!mandato)incidencias.push("Falta referencia de mandato");
    if(!fechaISOValida(fechaMandato))incidencias.push("Falta fecha de mandato válida");
    if(!adeudo)incidencias.push("Falta referencia de adeudo");
    if(!fechaISOValida(r.FechaVencimiento))incidencias.push("Falta vencimiento");
    if(!b.OrigenCompleto)incidencias.push("Origen del recibo incompleto");
    if(!lineas.length)incidencias.push("Recibo sin líneas");
    if(!cent(b.Importe)||cent(b.Importe)<0)incidencias.push("Importe no positivo");
    if(b.RemesaAnteriorOrigen!=null&&primera?.NumeroPlazoAnterior==null)incidencias.push("Plazo histórico no conservado");
    if(suma(lineas.map(l=>cent(l.ImporteCuota)+cent(l.ImporteGastos)))!==cent(b.Importe))incidencias.push("Las líneas no coinciden con el importe");
    return {IDRecibo:b.IDRecibo,NombreDeudor:nombre,ReferenciaMandato:mandato,
      IBAN:b.IBAN||"",Concepto:concepto,FechaMandato:fechaMandato,
      ReferenciaAdeudo:adeudo,Importe:cent(b.Importe)/100,Gastos:cent(b.GastosIncluidos)/100,
      RemesaOrigen:b.IDReciboOriginal==null?null:b.RemesaOrigen,Estado:b.Estado,Lineas:lineas,EtiquetaPlazo:b.EtiquetaPlazo,
      Incidencias:incidencias};
  }).sort((a,b)=>a.NombreDeudor.localeCompare(b.NombreDeudor,"es")||a.IDRecibo-b.IDRecibo);
}

function VistaExportacion({id,cerrar}: {id:Id;cerrar:()=>void}){
  const dialogo=useRef<HTMLDialogElement>(null);
  const [datos,setDatos]=useState<DatosExportacion|null>(null);
  const [cargando,setCargando]=useState(true);
  const [error,setError]=useState("");
  useEffect(()=>{
    const d=dialogo.current;d?.showModal();
    return()=>{if(d?.open)d.close();};
  },[]);
  useEffect(()=>{
    let activo=true;
    async function consultar(){
      try{
        const {data,error:err}=await (supabase as any).rpc("contabilidad_v2_datos_exportacion",{
          p_ejercicio:EJERCICIO,p_remesa:id
        });
        if(err)throw new Error(err.message);
        if(!data?.remesa||!Array.isArray(data.recibos))throw new Error("No se han recibido los datos de la remesa.");
        if(activo)setDatos(data as DatosExportacion);
      }catch(e){if(activo)setError(e instanceof Error?e.message:"Error consultando los recibos.");}
      finally{if(activo)setCargando(false);}
    }
    void consultar();
    return()=>{activo=false;};
  },[id]);
  const filas=useMemo(()=>datos?adaptarExportacion(datos):[],[datos]);
  const r=datos?.remesa;
  const total=suma(filas.map(f=>cent(f.Importe)));
  const gastos=suma(filas.map(f=>cent(f.Gastos)));
  const referencias=new Set<string>();
  const repetidas=new Set<string>();
  for(const f of filas){
    if(f.ReferenciaAdeudo&&referencias.has(f.ReferenciaAdeudo))repetidas.add(f.ReferenciaAdeudo);
    referencias.add(f.ReferenciaAdeudo);
  }
  const conIncidencia=filas.filter(f=>f.Incidencias.length||repetidas.has(f.ReferenciaAdeudo));
  const coincide=!!r&&total===cent(r.Total);
  const historica=r?.Estado==="COBRADA";
  const anulada=r?.Estado==="ANULADA";
  const puedeExportar=!!r&&filas.length>0&&coincide&&!anulada&&
    (historica||conIncidencia.length===0);
  const numero=r?numRemesa(r):"E"+id;
  return createPortal(<dialog id="v2-impresion-remesa" ref={dialogo} onCancel={e=>{e.preventDefault();cerrar();}} className="fixed inset-0 m-auto max-h-[92vh] w-[96vw] max-w-[1250px] overflow-auto border-0 bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-black/40">
    <style>{`
      @page { size: A4 landscape; margin: 10mm; }
      @media print {
        body > :not(#v2-impresion-remesa) { display:none !important; }
        html, body { height:auto !important; overflow:visible !important; background:white !important; }
        #v2-impresion-remesa {
          position:static !important; inset:auto !important; margin:0 !important;
          min-width:0 !important; max-width:none !important; width:100% !important;
          height:auto !important; max-height:none !important; overflow:visible !important;
          padding:0 !important; box-shadow:none !important; border:0 !important;
        }
        #v2-impresion-remesa::backdrop { display:none !important; background:transparent !important; }
        #v2-impresion-remesa .no-imprimir { display:none !important; }
        #v2-impresion-remesa .tabla-imprimir { max-height:none !important; overflow:visible !important; }
        #v2-impresion-remesa thead { display:table-header-group; position:static !important; }
        #v2-impresion-remesa tr { break-inside:avoid; page-break-inside:avoid; }
        #v2-impresion-remesa th,#v2-impresion-remesa td { font-size:9pt !important; white-space:normal !important; padding:3px 4px !important; }
        #v2-impresion-remesa table { width:100%; border-collapse:collapse; }
      }
    `}</style>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 p-3">
      <div>
        <h2 className="text-xl font-bold text-red-900">Remesa {numero}{r?.Tipo==="EXTRAORDINARIA"?" · Extraordinaria":""}</h2>
        {r&&<p className="text-xs text-zinc-600">Ejercicio {r.Ejercicio} · {r.Estado} · Vencimiento {fecha(r.FechaVencimiento)}</p>}
      </div>
      <div className="no-imprimir flex flex-wrap items-center gap-2">
        {r&&filas.length>0&&<PrintButton/>}
        {puedeExportar&&r&&<ExportarRemesaExcelButton filas={filas} idRemesa={numero} ejercicio={r.Ejercicio} fechaVencimiento={r.FechaVencimiento}/>}
        <button className={boton} onClick={cerrar}>Cerrar</button>
      </div>
    </div>
    <div className="space-y-3 p-3">
      {cargando&&<p className="p-3 text-center text-sm text-zinc-500">Cargando el listado de la remesa…</p>}
      {error&&<p role="alert" className="border border-red-200 bg-red-50 p-2 text-sm text-red-900">{error}</p>}
      {r&&<>
        <div className="flex flex-wrap items-center gap-5 border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs">
          <span>Recibos: <strong>{filas.length}</strong></span>
          {r.Tipo==="EXTRAORDINARIA"&&<span>Gastos incluidos: <strong>{euros(gastos)}</strong></span>}
          <span>Total remesa: <strong className="text-base text-red-900">{euros(total)}</strong></span>
        </div>
        {historica&&<p className="no-imprimir text-xs text-zinc-600">Remesa histórica ya cobrada. El Excel sirve para consulta, no para volver a girar los recibos.</p>}
        {anulada&&<p className="text-xs text-red-900">Remesa anulada. Solo se permite imprimir para consulta.</p>}
        {r.Tipo==="EXTRAORDINARIA"&&!anulada&&<p className="no-imprimir text-xs text-zinc-600">Remesa extraordinaria: comprueba las cuentas y referencias antes de usar el Excel. La descarga no confirma el cobro.</p>}
        {!coincide&&<p role="alert" className="border border-red-200 bg-red-50 p-2 text-xs text-red-900">La suma de los recibos no coincide con el total de la remesa. Exportación desactivada.</p>}
        {!!conIncidencia.length&&<p className="border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">{conIncidencia.length} recibo(s) con datos que revisar.{historica?" Se conserva su exportación histórica para consulta.":" Revisa los datos antes de exportar."}</p>}
        <div className="tabla-imprimir overflow-auto max-h-[66vh] border border-zinc-200">
          <table className="w-full text-xs">
            <thead className="sticky top-0"><tr>
              {["Nombre deudor","Referencia mandato","Cuenta cargo","Concepto","Referencia adeudo",...(r.Tipo==="EXTRAORDINARIA"?["Gastos incluidos","Plazo / recobro"]:[]),"Importe"].map(t=><th key={t} className={cab}>{t}</th>)}
            </tr></thead>
            <tbody>{filas.map(f=>{
              const problemas=[...f.Incidencias,...(repetidas.has(f.ReferenciaAdeudo)?["Referencia de adeudo repetida"]:[])];
              return <tr key={f.IDRecibo} className={problemas.length?"bg-amber-50":""}>
                <td className="border-b border-r border-zinc-200 px-2 py-1"><span className="font-medium">{f.NombreDeudor||"—"}</span>
                  {problemas.length>0&&<div className="text-[11px] text-amber-900">{problemas.join("; ")}</div>}
                  {r.Tipo==="EXTRAORDINARIA"&&<div className="text-[10px] text-zinc-500">{f.Lineas.map(l=>l.NUMCENS+": "+euros(cent(l.ImporteCuota)+cent(l.ImporteGastos))).join(" · ")}</div>}
                </td>
                <td className={celda}>{f.ReferenciaMandato||"—"}</td>
                <td className={celda}>{f.IBAN||"—"}</td>
                <td className="border-b border-r border-zinc-200 px-2 py-1">{f.Concepto}</td>
                <td className={celda}>{f.ReferenciaAdeudo||"—"}</td>
                {r.Tipo==="EXTRAORDINARIA"&&<><td className={dineroCelda}>{euros(cent(f.Gastos))}</td><td className={celda}>{f.EtiquetaPlazo??"—"}</td></>}
                <td className={dineroCelda+" font-semibold"}>{euros(cent(f.Importe))}</td>
              </tr>;
            })}
            {!filas.length&&<tr><td colSpan={r.Tipo==="EXTRAORDINARIA"?8:6} className="p-4 text-center text-zinc-500">No hay recibos en esta remesa.</td></tr>}
            </tbody>
            <tfoot><tr className="bg-zinc-100 font-semibold"><td colSpan={r.Tipo==="EXTRAORDINARIA"?7:5} className={celda}>TOTAL · {filas.length} recibos</td><td className={dineroCelda}>{euros(total)}</td></tr></tfoot>
          </table>
        </div>
      </>}
    </div>
  </dialog>,document.body);
}

// Solo se consulta al desplegar un recibo. Se usa el mismo adaptador que
// el Excel, para respetar sus referencias históricas y las de recobro.
function DetalleRecibo({recibo}: {recibo:Recibo}){
  const [fila,setFila]=useState<FilaExcel|null>(null);
  const [cargando,setCargando]=useState(true);
  const [error,setError]=useState("");
  useEffect(()=>{
    let activo=true;
    async function consultar(){
      try{
        const {data,error:err}=await (supabase as any).rpc("contabilidad_v2_datos_exportacion",{
          p_ejercicio:EJERCICIO,p_remesa:recibo.IDRemesa
        });
        if(err)throw new Error(err.message);
        if(!data?.remesa||!Array.isArray(data.recibos))throw new Error("No se han recibido los datos de la remesa.");
        const datos=data as DatosExportacion;
        const original=datos.recibos.find(b=>b.IDRecibo===recibo.IDRecibo);
        if(!original)throw new Error("No se ha encontrado el recibo.");
        const detalle=adaptarExportacion({remesa:datos.remesa,recibos:[original]})[0];
        if(activo)setFila(detalle);
      }catch(e){if(activo)setError(e instanceof Error?e.message:"No se ha podido consultar el detalle.");}
      finally{if(activo)setCargando(false);}
    }
    void consultar();
    return()=>{activo=false;};
  },[recibo.IDRecibo,recibo.IDRemesa]);

  if(cargando)return <p role="status" className="px-3 py-2 text-zinc-500">Cargando detalle…</p>;
  if(error)return <p role="alert" className="px-3 py-2 text-red-900">{error}</p>;
  if(!fila)return null;
  const totalCuota=suma(fila.Lineas.map(l=>cent(l.ImporteCuota)));
  const totalGastos=suma(fila.Lineas.map(l=>cent(l.ImporteGastos)));
  return <div className="space-y-2 border-l-2 border-red-900 px-3 py-2 text-xs">
    <div className="flex flex-wrap gap-x-6 gap-y-1">
      <span><span className="text-zinc-500">Referencia mandato:</span> <strong>{fila.ReferenciaMandato||"—"}</strong></span>
      <span><span className="text-zinc-500">Referencia adeudo:</span> <strong>{fila.ReferenciaAdeudo||"—"}</strong></span>
      <span><span className="text-zinc-500">Plazo / recobro:</span> <strong>{fila.EtiquetaPlazo??recibo.EtiquetaPlazo??"—"}</strong></span>
      <span><span className="text-zinc-500">Gastos por devolución:</span> <strong>{euros(cent(recibo.GastosRegistrados))}</strong></span>
    </div>
    <div className="max-w-3xl overflow-x-auto border border-zinc-200 bg-white">
      <table className="w-full text-xs" aria-label="Reparto del recibo entre socios">
        <thead><tr>{["N.º socio","Socio","Cuota del recibo",...(totalGastos?["Gastos incluidos"]:[]),"Importe"].map(t=><th key={t} className={cab}>{t}</th>)}</tr></thead>
        <tbody>
          {fila.Lineas.map(l=><tr key={l.IDDetalle}>
            <td className={celda}>{l.NUMCENS}</td>
            <td className={celda}>{[l.Apellidos,l.Nombre].filter(Boolean).join(", ")||"—"}{l.EtiquetaPlazo&&<span className="ml-2 text-zinc-500">{l.EtiquetaPlazo}</span>}</td>
            <td className={dineroCelda}>{euros(cent(l.ImporteCuota))}</td>
            {!!totalGastos&&<td className={dineroCelda}>{euros(cent(l.ImporteGastos))}</td>}
            <td className={dineroCelda}>{euros(cent(l.ImporteCuota)+cent(l.ImporteGastos))}</td>
          </tr>)}
          {!fila.Lineas.length&&<tr><td colSpan={totalGastos?5:4} className="px-2 py-1 text-zinc-500">No hay líneas en este recibo.</td></tr>}
        </tbody>
        <tfoot><tr className="bg-zinc-100 font-semibold">
          <td colSpan={2} className={celda}>Total del recibo</td>
          <td className={dineroCelda}>{euros(totalCuota)}</td>
          {!!totalGastos&&<td className={dineroCelda}>{euros(totalGastos)}</td>}
          <td className={dineroCelda}>{euros(cent(fila.Importe))}</td>
        </tr></tfoot>
      </table>
    </div>
    {!!cent(recibo.GastosRegistrados)&&<p className="text-[11px] text-zinc-500">Los gastos registrados por devolución son posteriores al recibo original; no se suman al importe que se giró.</p>}
  </div>;
}

type CuotaOrdinariaSimulada={
  IDCuota:Id;NUMCENS:Id;Socio:string;PendienteCuota:Importe;GastosPendientes:Importe;
  ReservaCuota:Importe;CuotaApartada:Importe;Libre:Importe;Importe:Importe;
};
type LineaOrdinariaSimulada={
  IDCuota:Id;NUMCENS:Id;Socio:string;IDExtra:Id;Pagador:string;CuentaFinal:string;
  ClaveRecibo:string;Porcentaje:Importe;ImporteCuota:Importe;Importe:Importe;Error:string|null;
};
type SimulacionOrdinaria={
  ejercicio:number;plazo:number;socios:number;total:Importe;totalLineas:Importe;
  recibos:number;incidencias:number;cuotaRecobro:Importe;gastosRecobro:Importe;
  totalRecobro:Importe;reservaCuota:Importe;cuotas:CuotaOrdinariaSimulada[];
  lineas:LineaOrdinariaSimulada[];
};

function SimularOrdinaria({datos,cerrar,plazoInicial,cargado}:{datos:Datos;cerrar:()=>void;plazoInicial:number|null;cargado:(id:Id)=>void}){
  const dialogo=useRef<HTMLDialogElement>(null);
  const ordinarias=datos.remesas.filter(r=>r.Tipo==="ORDINARIA"&&r.Estado==="COBRADA");
  const ultimoPlazo=Math.max(0,...ordinarias.map(r=>r.NumeroPlazo??0));
  const [plazo,setPlazo]=useState(plazoInicial??Math.min(10,ultimoPlazo+1));
  const [ids,setIds]=useState<Id[]>([]);
  const [prev,setPrev]=useState<SimulacionOrdinaria|null>(null);
  const [cargando,setCargando]=useState(false);
  const [error,setError]=useState("");
  const [buscar,setBuscar]=useState("");
  const [vista,setVista]=useState<"socios"|"recibos">("socios");
  const [imprimir,setImprimir]=useState<Informe|null>(null);
  const porRemesa=new Map(datos.remesas.map(r=>[r.IDRemesa,r]));
  const elegibles=datos.recibos.filter(b=>puedeRecobrar(b,porRemesa.get(b.IDRemesa)))
    .sort((a,b)=>(b.IDRemesa-a.IDRemesa)||ordenNombre.compare(a.Pagador,b.Pagador));
  const anterior=ordinarias.filter(r=>(r.NumeroPlazo??0)<plazo).sort((a,b)=>(b.NumeroPlazo??0)-(a.NumeroPlazo??0))[0];
  const anteriores=elegibles.filter(b=>b.IDRemesa===anterior?.IDRemesa).map(b=>b.IDRecibo);
  const existente=datos.remesas.find(r=>r.Tipo==="ORDINARIA"&&r.NumeroPlazo===plazo&&r.Estado!=="ANULADA"&&r.Recibos>0);
  const destino=datos.remesas.find(r=>r.Tipo==="ORDINARIA"&&r.NumeroPlazo===plazo&&r.Estado==="GENERADA"&&!r.BorradorRecobro&&r.Recibos===0);
  const [vencimiento,setVencimiento]=useState(destino?.FechaVencimiento&&destino.FechaVencimiento.slice(0,10)>=hoy()?destino.FechaVencimiento.slice(0,10):"");
  const [guardando,setGuardando]=useState(false);
  const ocupado=cargando||guardando;
  const especiales=datos.cuotas.filter(c=>esSocioActivo(c)&&banco(c)&&c.NumeroPlazos!==10&&cent(c.PendienteCuota)>0);
  useEffect(()=>{
    const d=destino?.FechaVencimiento?.slice(0,10);
    setVencimiento(d&&d>=hoy()?d:"");
  },[destino?.IDRemesa,destino?.FechaVencimiento]);
  useEffect(()=>{
    const d=dialogo.current;d?.showModal();
    return()=>{if(d?.open)d.close();};
  },[]);
  function cambiarIds(nuevos:Id[]){setIds(nuevos);setPrev(null);setError("");}
  async function consultar(){
    if(ocupado)return;
    setCargando(true);setPrev(null);setError("");setBuscar("");
    try{
      const {data,error:err}=await (supabase as any).rpc("contabilidad_v2_simular_ordinaria",{
        p_ejercicio:EJERCICIO,p_numero_plazo:plazo,p_recobros:ids
      });
      if(err)throw new Error(err.message);
      if(!data||!Array.isArray(data.cuotas)||!Array.isArray(data.lineas))throw new Error("No se ha podido obtener la simulación.");
      setPrev(data as SimulacionOrdinaria);
    }catch(e){setError(e instanceof Error?e.message:"Error calculando la simulación.");}
    finally{setCargando(false);}
  }
  async function cargar(){
    if(!destino||existente||!prev||ids.length||prev.incidencias||cent(prev.total)<=0
        ||cent(prev.total)!==cent(prev.totalLineas)||!vencimiento||vencimiento<hoy()||ocupado)return;
    if(!window.confirm("¿Añadir "+prev.recibos+" recibos por "+euros(cent(prev.total))+
      " a la remesa "+numRemesa(destino)+"? No se registrará ningún cobro."))return;
    setGuardando(true);setError("");
    try{
      const {error:err}=await (supabase as any).rpc("contabilidad_v2_cargar_ordinaria",{
        p_ejercicio:EJERCICIO,p_remesa:destino.IDRemesa,p_vencimiento:vencimiento,
        p_prevision:prev,p_operacion:crypto.randomUUID()
      });
      if(err)throw new Error(err.message);
      cargado(destino.IDRemesa);
    }catch(e){setError(e instanceof Error?e.message:"No se han podido incorporar los recibos.");}
    finally{setGuardando(false);}
  }
  const q=(v:unknown)=>normalizar(v).includes(normalizar(buscar));
  const cuotas=(prev?.cuotas||[]).filter(c=>q([c.NUMCENS,c.Socio].join(" ")));
  const grupos=new Map<string,LineaOrdinariaSimulada[]>();
  for(const l of prev?.lineas||[]){const g=grupos.get(l.ClaveRecibo)||[];g.push(l);grupos.set(l.ClaveRecibo,g);}
  // Mantener siempre las líneas de un mismo recibo juntas, incluso al buscar.
  const recibos=[...grupos.values()].filter(g=>g.some(l=>q([l.NUMCENS,l.Socio,l.Pagador,l.CuentaFinal,l.Error].join(" "))));
  function informeSimulacion():Informe{
    const tituloInforme="SIMULACIÓN · Remesa ordinaria P"+plazo+" · "+EJERCICIO;
    if(vista==="socios")return {titulo:tituloInforme,archivo:"simulacion_plazo_"+plazo+"_socios_"+EJERCICIO,
      columnas:["N.º socio","Socio","Cuota pendiente","Recobro apartado","Reservado","Saldo libre","Propuesta"],
      moneda:[2,3,4,5,6],filas:[...cuotas.map(c=>({valores:[c.NUMCENS,c.Socio,
        cent(c.PendienteCuota)/100,cent(c.CuotaApartada)/100,cent(c.ReservaCuota)/100,cent(c.Libre)/100,cent(c.Importe)/100]})),
        {tipo:"total",valores:["","TOTAL VISIBLE","","","","",suma(cuotas.map(c=>cent(c.Importe)))/100]}]};
    const visibles=recibos.flat();
    return {titulo:tituloInforme,archivo:"simulacion_plazo_"+plazo+"_recibos_"+EJERCICIO,
      columnas:["N.º socio","Socio","Pagador","Cuenta final","Porcentaje","Importe","Incidencia"],
      moneda:[5],filas:[...visibles.map(l=>({valores:[l.NUMCENS,l.Socio,l.Pagador,l.CuentaFinal,Number(l.Porcentaje??0),cent(l.Importe)/100,l.Error||""]})),
        {tipo:"total",valores:["","TOTAL VISIBLE","","","",suma(visibles.map(l=>cent(l.Importe)))/100,""]}]};
  }
  return <dialog ref={dialogo} onCancel={e=>{e.preventDefault();if(!ocupado)cerrar();}} className="fixed inset-0 m-auto max-h-[92vh] w-[96vw] max-w-6xl overflow-auto border-0 bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-black/40">
    <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-white p-3">
      <div><h2 className="text-base font-bold text-red-900">Simular remesa ordinaria</h2><p className="text-xs text-zinc-500">Ejercicio {EJERCICIO} · 10 plazos · Comprobar antes de cargar</p></div>
      <button className={boton} disabled={ocupado} onClick={cerrar}>Cerrar</button>
    </div>
    <div className="space-y-3 p-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-medium">Plazo ordinario<select className={campo+" mt-1 block w-28"} value={plazo} disabled={ocupado} onChange={e=>{setPlazo(Number(e.target.value));setPrev(null);setError("");setIds([]);}}>{periodos.map(p=><option key={p} value={p}>{p}</option>)}</select></label>
        <button type="button" className="bg-red-900 px-4 py-2 text-sm font-medium text-white hover:bg-red-950 disabled:opacity-40" disabled={ocupado} onClick={()=>void consultar()}>{cargando?"Calculando…":"Calcular simulación"}</button>
      </div>
      {existente&&<p className="border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">Ya existe una remesa ordinaria con recibos en el plazo {plazo}. Esta simulación solo sirve para consulta; no se puede generar desde aquí.</p>}
      <details className="border border-zinc-200">
        <summary className="cursor-pointer bg-zinc-50 px-3 py-2 text-sm font-medium">Recibos devueltos que se cobrarían por separado ({ids.length} seleccionados)</summary>
        <div className="space-y-2 p-2 text-xs">
          <p>Selecciona los recibos que no deben incorporarse a la cuota ordinaria. Esta selección no genera ni reserva ningún importe.</p>
          <div className="flex flex-wrap gap-2">
            {!!anteriores.length&&<button type="button" className={boton+" !py-1 !text-xs"} disabled={ocupado} onClick={()=>cambiarIds([...new Set([...ids,...anteriores])])}>Seleccionar devueltos de remesa {anterior?numRemesa(anterior):""} ({anteriores.length})</button>}
            {!!ids.length&&<button type="button" className={boton+" !py-1 !text-xs"} disabled={ocupado} onClick={()=>cambiarIds([])}>Limpiar selección</button>}
          </div>
          <div className="max-h-44 overflow-auto border border-zinc-200">
            <table className="w-full text-xs"><thead><tr>{["","Remesa","Pagador","Importe original","Gastos registrados"].map((t,i)=><th key={i} className={cab}>{t}</th>)}</tr></thead>
              <tbody>{elegibles.map(b=><tr key={b.IDRecibo}>
                <td className={celda}><input type="checkbox" className="accent-red-900" aria-label={"Separar recibo "+b.Pagador} disabled={ocupado} checked={ids.includes(b.IDRecibo)} onChange={e=>cambiarIds(e.target.checked?[...ids,b.IDRecibo]:ids.filter(x=>x!==b.IDRecibo))}/></td>
                <td className={celda}>{numRemesa(porRemesa.get(b.IDRemesa)!)}</td><td className={celda}>{b.Pagador}</td>
                <td className={dineroCelda}>{euros(cent(b.Total))}</td><td className={dineroCelda}>{euros(cent(b.GastosRegistrados))}</td>
              </tr>)}
              {!elegibles.length&&<tr><td colSpan={5} className="p-2 text-zinc-500">No hay recibos disponibles para recobro.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </details>
      <p className="text-xs text-zinc-600">El saldo libre de cuota se reparte entre los plazos que quedan, dejando los céntimos sobrantes para el último. Los gastos se gestionan por separado. Los socios con otros números de plazos se pueden añadir después, individualmente, al borrador.</p>
      {error&&<div role="alert" className="border border-red-200 bg-red-50 p-2 text-sm text-red-900">{error}</div>}
      {prev&&<>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          {[
            ["Socios",String(prev.socios)],["Recibos sin incidencias",String(prev.recibos)],
            ["Remesa ordinaria",euros(cent(prev.total))],["Recobros separados (simulados)",euros(cent(prev.totalRecobro))],
            ["Cuota ya reservada",euros(cent(prev.reservaCuota))]
          ].map(([label,v])=><div key={label} className="border border-zinc-200 bg-zinc-50 p-2"><p className="text-xs text-zinc-500">{label}</p><p className="text-base font-bold tabular-nums text-red-900">{v}</p></div>)}
        </div>
        {(prev.incidencias>0||cent(prev.total)!==cent(prev.totalLineas))&&<p role="alert" className="border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">{prev.incidencias} línea(s) con incidencias bancarias o de reparto. Importe distribuido: {euros(cent(prev.totalLineas))}. Revisa la pestaña Recibos antes de generar.</p>}
        <div className="flex flex-wrap items-center gap-2">
          {(["socios","recibos"] as const).map(v=><button key={v} className={"px-3 py-1.5 text-xs font-medium "+(vista===v?"bg-red-900 text-white":"border border-zinc-200 bg-white")} onClick={()=>setVista(v)}>{v==="socios"?"Por socio":"Recibos agrupados"}</button>)}
          <input className={campo+" !py-1.5"} aria-label="Buscar en la simulación" placeholder="Buscar socio o pagador…" value={buscar} onChange={e=>setBuscar(e.target.value)}/>
          <div className="ml-auto flex gap-2"><button className={boton+" !py-1.5"} onClick={()=>setImprimir(informeSimulacion())}>Imprimir</button><button className={boton+" !py-1.5"} onClick={()=>void descargarInforme(informeSimulacion())}>Excel</button></div>
        </div>
        <div className="max-h-[45vh] overflow-auto border border-zinc-200">
          {vista==="socios"?<table className="w-full text-xs">
            <thead className="sticky top-0"><tr>{["N.º socio","Socio","Cuota pendiente","Recobro apartado","Reservado","Saldo libre","Propuesta P"+plazo].map(t=><th key={t} className={cab}>{t}</th>)}</tr></thead>
            <tbody>{cuotas.map(c=><tr key={c.IDCuota}><td className={celda}>{c.NUMCENS}</td><td className={celda}>{c.Socio}</td>
              {[c.PendienteCuota,c.CuotaApartada,c.ReservaCuota,c.Libre,c.Importe].map((v,i)=><td key={i} className={dineroCelda+(i===4?" font-semibold":"")}>{euros(cent(v))}</td>)}
            </tr>)}{!cuotas.length&&<tr><td colSpan={7} className="p-3 text-center text-zinc-500">Sin socios visibles.</td></tr>}</tbody>
            <tfoot><tr className="bg-zinc-100 font-semibold"><td colSpan={6} className={celda}>TOTAL VISIBLE ({cuotas.length} socios)</td><td className={dineroCelda}>{euros(suma(cuotas.map(c=>cent(c.Importe))))}</td></tr></tfoot>
          </table>:<table className="w-full text-xs">
            <thead className="sticky top-0"><tr>{["N.º socio","Socio","Porcentaje","Importe","Incidencia"].map(t=><th key={t} className={cab}>{t}</th>)}</tr></thead>
            {recibos.map(g=><tbody key={g[0].ClaveRecibo}>
              <tr className="bg-red-50 font-semibold"><td colSpan={3} className={celda}>{g[0].Pagador||"Pagador sin identificar"} · Cuenta …{g[0].CuentaFinal||"—"}</td><td className={dineroCelda}>{euros(suma(g.map(l=>cent(l.Importe))))}</td><td className={celda}/></tr>
              {g.map(l=><tr key={l.IDCuota+":"+l.IDExtra} className={l.Error?"bg-amber-50":""}><td className={celda}>{l.NUMCENS}</td><td className={celda}>{l.Socio}</td><td className={dineroCelda}>{Number(l.Porcentaje??0)} %</td><td className={dineroCelda}>{euros(cent(l.Importe))}</td><td className={celda}>{l.Error||"—"}</td></tr>)}
            </tbody>)}
            {!recibos.length&&<tbody><tr><td colSpan={5} className="p-3 text-center text-zinc-500">Sin recibos visibles.</td></tr></tbody>}
            <tfoot><tr className="bg-zinc-100 font-semibold"><td colSpan={3} className={celda}>TOTAL VISIBLE ({recibos.length} grupos)</td><td className={dineroCelda}>{euros(suma(recibos.flat().map(l=>cent(l.Importe))))}</td><td className={celda}/></tr></tfoot>
          </table>}
        </div>
        <p className="text-xs font-medium text-zinc-600">El Excel de la simulación sirve para comprobar los importes. El Excel bancario se obtiene desde Imprimir / Excel al seleccionar la remesa cargada.</p>
        {destino&&!existente&&<div className="space-y-2 border border-red-200 bg-red-50 p-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1">
              <p className="text-sm font-semibold">Remesa {numRemesa(destino)} · {prev.recibos} recibos · {euros(cent(prev.total))}</p>
              <p className="text-xs text-zinc-600">Carga el borrador existente. No cobra ni envía los recibos.</p>
              <label className="block text-xs font-medium">Fecha de vencimiento prevista
                <input type="date" min={hoy()} value={vencimiento} disabled={ocupado} onChange={e=>setVencimiento(e.target.value)} className={campo+" mt-1 block"}/>
              </label>
            </div>
            <button type="button" className="bg-red-900 px-4 py-2 text-sm font-semibold text-white hover:bg-red-950 disabled:opacity-40"
              disabled={ocupado||!!ids.length||prev.incidencias>0||cent(prev.total)<=0||cent(prev.total)!==cent(prev.totalLineas)||!vencimiento||vencimiento<hoy()}
              onClick={()=>void cargar()}>{guardando?"Añadiendo…":"Añadir recibos a remesa "+numRemesa(destino)}</button>
          </div>
          {!!ids.length&&<p className="text-xs text-red-900">Para excluir estos devueltos realmente, genera primero sus borradores de recobro. Después limpia esta selección y calcula otra vez. La simulación por sí sola no reserva importes.</p>}
          {!!especiales.length&&<p className="text-xs text-zinc-700">Pendientes con plazos especiales (revisar después de cargar): {especiales.map(c=>c.NUMCENS+" ("+c.NumeroPlazos+" plazos)").join(", ")}.</p>}
        </div>}
      </>}
    </div>
    {imprimir&&<VistaInforme informe={imprimir} cerrar={()=>setImprimir(null)}/>}
  </dialog>;
}

const importeCentro=(s:string):number|null=>{
  const t=s.trim().replace(",",".");
  if(!/^\d+(?:\.\d{1,2})?$/.test(t))return null;
  const n=Math.round(Number(t)*100);
  return Number.isSafeInteger(n)&&n>=0?n:null;
};
const borradorEditable=(r:Remesa|undefined)=>!!r&&r.BorradorRecobro&&r.Estado==="GENERADA";
const ordinariaVacia=(r:Remesa)=>r.Tipo==="ORDINARIA"&&r.Estado==="GENERADA"&&!r.BorradorRecobro&&r.Recibos===0&&r.NumeroPlazo!==null;

type PlazoEspecialDisponible={
  IDCuota:Id;NUMCENS:Id;Socio:string;NumeroPlazos:number;Pendiente:Importe;
  Maximo:Importe;PlazosDisponibles:number[];Incidencia:string|null;ImportePropuesto:Importe;
};

type PlazoEspecialEdicion={importe:string;plazo:number;mandato:string;adeudo:string};

function AgregarPlazosEspecialesModal({remesa,cerrar,guardado}:{
  remesa:Remesa;cerrar:()=>void;guardado:(cantidad:number)=>void;
}){
  const dialogo=useRef<HTMLDialogElement>(null);
  const [especiales,setEspeciales]=useState<PlazoEspecialDisponible[]>([]);
  const [ediciones,setEdiciones]=useState<Record<number,PlazoEspecialEdicion>>({});
  const [seleccion,setSeleccion]=useState<Id[]>([]);
  const [buscar,setBuscar]=useState("");
  const [consultando,setConsultando]=useState(true);
  const [guardando,setGuardando]=useState(false);
  const [error,setError]=useState("");
  const [errorConsulta,setErrorConsulta]=useState("");
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    const d=dialogo.current;d?.showModal();
    return()=>{if(d?.open)d.close();};
  },[]);
  useEffect(()=>{
    let activo=true;
    async function consultar(){
      setConsultando(true);setErrorConsulta("");setError("");
      try{
        const {data,error:err}=await (supabase as any).rpc("contabilidad_v2_socios_disponibles_borrador",{
          p_ejercicio:EJERCICIO,p_remesa:remesa.IDRemesa
        });
        if(err)throw new Error(err.message);
        if(!Array.isArray(data))throw new Error("No se ha podido consultar el listado de socios.");
        if(activo){
          const filas=data as PlazoEspecialDisponible[];
          setEspeciales(filas);
          setEdiciones(Object.fromEntries(filas.filter(c=>!c.Incidencia).map(c=>[
            c.IDCuota,{importe:(cent(c.ImportePropuesto)/100).toFixed(2),plazo:c.PlazosDisponibles[0]??0,mandato:"",adeudo:""}
          ])));
          setSeleccion([]);
        }
      }catch(e){if(activo)setErrorConsulta(e instanceof Error?e.message:"Error consultando los socios pendientes.");}
      finally{if(activo)setConsultando(false);}
    }
    void consultar();
    return()=>{activo=false;};
  },[remesa.IDRemesa,revision]);

  const disponibles=especiales.filter(c=>!c.Incidencia);
  const incidencias=especiales.filter(c=>!!c.Incidencia);
  const visibles=disponibles.filter(c=>normalizar(c.NUMCENS+" "+c.Socio).includes(normalizar(buscar)));
  const elegidas=disponibles.filter(c=>seleccion.includes(c.IDCuota));
  const importe=(c:PlazoEspecialDisponible)=>importeCentro(ediciones[c.IDCuota]?.importe??"");
  const invalida=(c:PlazoEspecialDisponible)=>{
    const e=ediciones[c.IDCuota],n=importe(c);
    return !e||n===null||n<=0||n>cent(c.Maximo)||!c.PlazosDisponibles.includes(e.plazo);
  };
  const erroneas=elegidas.filter(invalida);
  const total=suma(elegidas.map(c=>importe(c)??0));
  const seleccionadasVisibles=visibles.filter(c=>seleccion.includes(c.IDCuota)).length;
  const todasVisibles=visibles.length>0&&seleccionadasVisibles===visibles.length;
  const cambiar=(id:Id,valor:Partial<PlazoEspecialEdicion>)=>{
    setEdiciones(prev=>({...prev,[id]:{...prev[id],...valor}}));
  };
  const marcar=(id:Id,valor:boolean)=>{
    setSeleccion(prev=>valor?[...new Set([...prev,id])]:prev.filter(x=>x!==id));
  };
  function marcarVisibles(){
    const ids=visibles.map(c=>c.IDCuota);
    setSeleccion(prev=>todasVisibles?prev.filter(id=>!ids.includes(id)):[...new Set([...prev,...ids])]);
  }
  async function guardar(){
    if(!elegidas.length||erroneas.length||consultando||guardando||errorConsulta)return;
    if(!window.confirm("¿Añadir "+elegidas.length+" socio(s) al borrador? Si ya enviaste la remesa al banco, cancela. Si solo la exportaste, vuelve a exportarla después."))return;
    const items=elegidas.map(c=>{
      const e=ediciones[c.IDCuota];
      return {IDCuota:c.IDCuota,Importe:importe(c)!/100,NumeroPlazo:e.plazo,
        ReferenciaMandato:e.mandato.trim()||null,ReferenciaAdeudo:e.adeudo.trim()||null};
    });
    setGuardando(true);setError("");
    try{
      const {data,error:err}=await (supabase as any).rpc("contabilidad_v2_anadir_socios_borrador",{
        p_ejercicio:EJERCICIO,p_remesa:remesa.IDRemesa,p_items:items
      });
      if(err)throw new Error(err.message);
      if(Number(data)!==items.length)throw new Error("No se ha podido comprobar el resultado. Actualiza la lista antes de volver a intentarlo.");
      guardado(items.length);
    }catch(e){setError(e instanceof Error?e.message:"No se ha podido comprobar el resultado. Actualiza la lista antes de volver a intentarlo.");}
    finally{setGuardando(false);}
  }
  function recargar(){
    if(seleccion.length&&!window.confirm("¿Volver a consultar la lista? Se perderán las selecciones y los importes sin guardar."))return;
    setRevision(v=>v+1);
  }
  const bloqueado=consultando||guardando||!!errorConsulta;
  return <dialog ref={dialogo} onCancel={e=>{e.preventDefault();if(!guardando)cerrar();}} className="fixed inset-0 m-auto max-h-[92vh] w-[96vw] max-w-5xl overflow-auto border-0 bg-white p-3 text-zinc-900 shadow-xl backdrop:bg-black/40">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-2">
      <div><h2 className="text-base font-bold text-red-900">Añadir socios · Remesa {numRemesa(remesa)}</h2><p className="text-xs text-zinc-500">{disponibles.length} socios disponibles · Selecciona los que correspondan a esta remesa</p></div>
      <button className={boton} disabled={guardando} onClick={cerrar}>Cerrar</button>
    </div>
    <div className="space-y-3 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <input autoFocus className={campo+" min-w-48 !py-1.5"} aria-label="Buscar socio" placeholder="Buscar número o nombre…" value={buscar} onChange={e=>setBuscar(e.target.value)}/>
        <button type="button" className={boton+" !py-1.5 !text-xs"} disabled={bloqueado||!visibles.length} onClick={marcarVisibles}>{todasVisibles?"Desmarcar visibles":"Seleccionar visibles"} ({visibles.length})</button>
        {!!seleccion.length&&<button type="button" className={boton+" !py-1.5 !text-xs"} disabled={guardando} onClick={()=>setSeleccion([])}>Limpiar selección</button>}
        <button type="button" className={boton+" !py-1.5 !text-xs ml-auto"} disabled={consultando||guardando} onClick={recargar}>Actualizar lista</button>
      </div>
      <p className="text-xs text-zinc-600">El importe y el plazo se proponen automáticamente. Puedes modificarlos antes de marcar cada socio. Los socios de diez plazos se incorporan al recibo de su pagador automáticamente. Las referencias de plazos especiales son opcionales.</p>
      {consultando&&<p className="text-xs text-zinc-500">Comprobando los recibos anteriores y las reservas…</p>}
      {errorConsulta&&<p role="alert" className="border border-red-200 bg-red-50 p-2 text-sm text-red-900">{errorConsulta}</p>}
      {!!incidencias.length&&<details className="border border-amber-200 bg-amber-50 p-2 text-xs">
        <summary className="cursor-pointer font-medium text-amber-900">{incidencias.length} socio(s) necesitan revisión</summary>
        <ul className="mt-1 space-y-1">{incidencias.map(c=><li key={c.IDCuota}>{c.NUMCENS} · {c.Socio}: {c.Incidencia}</li>)}</ul>
      </details>}
      <div className="max-h-[55vh] overflow-auto border border-zinc-200">
        <table className="w-full text-xs">
          <thead className="sticky top-0 z-10"><tr>{["","N.º socio","Socio","Plazos libres","Saldo disponible","Plazo a girar","Importe (€)","Referencias"].map((t,i)=><th key={i} className={cab}>{t}</th>)}</tr></thead>
          <tbody>{visibles.map(c=>{
            const e=ediciones[c.IDCuota];
            if(!e)return null;
            const marcada=seleccion.includes(c.IDCuota);
            return <tr key={c.IDCuota} className={marcada?"bg-red-50":"hover:bg-zinc-50"}>
              <td className={celda}><input type="checkbox" className="accent-red-900" aria-label={"Seleccionar socio "+c.NUMCENS} checked={marcada} disabled={bloqueado} onChange={ev=>marcar(c.IDCuota,ev.target.checked)}/></td>
              <td className={celda}>{c.NUMCENS}</td>
              <td className={celda}>{c.Socio}</td>
              <td className={celda}>{c.PlazosDisponibles.join(", ")} de {c.NumeroPlazos}</td>
              <td className={dineroCelda}>{euros(cent(c.Maximo))}</td>
              <td className={celda}><select aria-label={"Plazo socio "+c.NUMCENS} className="w-full min-w-16 border border-zinc-300 bg-white px-2 py-1" value={e.plazo} disabled={bloqueado} onChange={ev=>cambiar(c.IDCuota,{plazo:Number(ev.target.value)})}>{c.PlazosDisponibles.map(n=><option key={n} value={n}>{n}</option>)}</select></td>
              <td className={dineroCelda}><input aria-label={"Importe socio "+c.NUMCENS} inputMode="decimal" className={"w-24 border px-2 py-1 text-right tabular-nums "+(marcada&&invalida(c)?"border-red-600":"border-zinc-300")} value={e.importe} disabled={bloqueado} onChange={ev=>cambiar(c.IDCuota,{importe:ev.target.value})}/></td>
              <td className={celda}>{c.NumeroPlazos===10?<span className="text-zinc-500">Automáticas</span>:<details>
                <summary className="cursor-pointer text-zinc-600">Opcional</summary>
                <div className="mt-1 space-y-1">
                  <label className="block">Mandato<input className="block w-36 border border-zinc-300 px-1 py-1" maxLength={35} value={e.mandato} disabled={bloqueado} onChange={ev=>cambiar(c.IDCuota,{mandato:ev.target.value})}/></label>
                  <label className="block">Adeudo<input className="block w-36 border border-zinc-300 px-1 py-1" maxLength={35} value={e.adeudo} disabled={bloqueado} onChange={ev=>cambiar(c.IDCuota,{adeudo:ev.target.value})}/></label>
                </div>
              </details>}</td>
            </tr>;
          })}
          {!consultando&&!errorConsulta&&!visibles.length&&<tr><td colSpan={8} className="p-3 text-center text-zinc-500">{disponibles.length?"No hay socios que coincidan con tu búsqueda.":"No quedan socios disponibles fuera del borrador."}</td></tr>}
          </tbody>
        </table>
      </div>
      {!!erroneas.length&&<p className="text-xs text-red-900">Revisa {erroneas.length} selección(es): el importe debe ser positivo, tener hasta dos decimales y no superar el saldo libre.</p>}
      {error&&<p role="alert" className="border border-red-200 bg-red-50 p-2 text-sm text-red-900">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-2">
        <div><strong>{elegidas.length} socios seleccionados · {euros(total)}</strong><p className="text-xs text-zinc-500">Añadir al borrador no confirma ningún cobro.</p></div>
        <div className="flex gap-2">
          <button type="button" className={boton} disabled={guardando} onClick={cerrar}>Cancelar</button>
          <button type="button" className="bg-red-900 px-4 py-2 text-sm font-medium text-white hover:bg-red-950 disabled:opacity-40" disabled={bloqueado||!elegidas.length||!!erroneas.length} onClick={()=>void guardar()}>{guardando?"Añadiendo…":"Añadir seleccionados ("+elegidas.length+")"}</button>
        </div>
      </div>
    </div>
  </dialog>;
}

function AgregarCuotaExtraModal({remesa,cuotas,cerrar,guardado}:{
  remesa:Remesa;cuotas:Cuota[];cerrar:()=>void;guardado:()=>void;
}){
  const dialogo=useRef<HTMLDialogElement>(null);
  const ordinaria=remesa.Tipo==="ORDINARIA";
  const [numero,setNumero]=useState("");
  const [especiales,setEspeciales]=useState<PlazoEspecialDisponible[]>([]);
  const [consultando,setConsultando]=useState(ordinaria);
  const [errorConsulta,setErrorConsulta]=useState("");
  const [importe,setImporte]=useState("");
  const [plazo,setPlazo]=useState(ordinaria?0:1);
  const [mandato,setMandato]=useState("");
  const [adeudo,setAdeudo]=useState("");
  const [guardando,setGuardando]=useState(false);
  const [error,setError]=useState("");
  const especial=especiales.find(c=>String(c.IDCuota)===numero);
  const cuota=ordinaria?cuotas.find(c=>c.IDCuota===especial?.IDCuota):cuotas.find(c=>String(c.NUMCENS)===numero.trim());
  const idCuota=ordinaria?especial?.IDCuota:cuota?.IDCuota;
  const monto=importeCentro(importe);
  const plazos=ordinaria?(especial?.PlazosDisponibles??[]):Array.from({length:Math.max(1,Math.min(10,cuota?.NumeroPlazos??1))},(_,i)=>i+1);
  const maximo=cent(ordinaria?especial?.Maximo:cuota?.PendienteCuota);
  const valido=idCuota!=null&&(ordinaria?!consultando&&!errorConsulta&&!!especial&&!especial.Incidencia:!!cuota&&banco(cuota))&&monto!=null&&monto>0&&monto<=maximo
    &&plazos.includes(plazo);
  const disponibles=especiales.filter(c=>!c.Incidencia);
  const incidencias=especiales.filter(c=>!!c.Incidencia);
  useEffect(()=>{
    const d=dialogo.current;d?.showModal();
    return()=>{if(d?.open)d.close();};
  },[]);
  useEffect(()=>{
    if(!ordinaria)return;
    let activo=true;
    async function consultar(){
      setConsultando(true);setErrorConsulta("");
      try{
        const {data,error:err}=await (supabase as any).rpc("contabilidad_v2_plazos_especiales_disponibles",{
          p_ejercicio:EJERCICIO,p_remesa:remesa.IDRemesa
        });
        if(err)throw new Error(err.message);
        if(!Array.isArray(data))throw new Error("No se ha podido consultar el listado de plazos especiales.");
        if(activo)setEspeciales(data as PlazoEspecialDisponible[]);
      }catch(e){if(activo)setErrorConsulta(e instanceof Error?e.message:"Error consultando los socios pendientes.");}
      finally{if(activo)setConsultando(false);}
    }
    void consultar();
    return()=>{activo=false;};
  },[ordinaria,remesa.IDRemesa]);
  useEffect(()=>{
    if(ordinaria){
      setImporte(especial&&!especial.Incidencia?(cent(especial.ImportePropuesto)/100).toFixed(2):"");
      setPlazo(especial?.PlazosDisponibles?.[0]??0);
    }else if(cuota){
      setImporte((Math.floor(cent(cuota.PendienteCuota)/Math.max(1,cuota.NumeroPlazos??1))/100).toFixed(2));
      setPlazo(1);
    }else setImporte("");
    setMandato("");setAdeudo("");setError("");
  },[ordinaria,especial,cuota]);
  async function guardar(){
    if(idCuota==null||monto===null||!valido||guardando)return;
    setGuardando(true);setError("");
    try{
      const {error:err}=await (supabase as any).rpc("contabilidad_v2_anadir_cuota_extra",{
        p_ejercicio:EJERCICIO,p_remesa:remesa.IDRemesa,p_id_cuota:idCuota,
        p_importe:monto/100,p_numero_plazo:plazo,p_referencia_mandato:mandato.trim()||null,
        p_referencia_adeudo:adeudo.trim()||null
      });
      if(err)throw new Error(err.message);
      guardado();
    }catch(e){setError(e instanceof Error?e.message:"No se ha podido añadir el recibo.");}
    finally{setGuardando(false);}
  }
  return <dialog ref={dialogo} onCancel={e=>{e.preventDefault();if(!guardando)cerrar();}} className="fixed inset-0 m-auto max-h-[88vh] w-[95vw] max-w-lg overflow-auto border-0 bg-white p-3 text-zinc-900 shadow-xl backdrop:bg-black/40">
    <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-2">
      <div><h2 className="text-base font-bold text-red-900">Añadir cuota a remesa {numRemesa(remesa)}</h2><p className="text-xs text-zinc-500">{remesa.Tipo==="ORDINARIA"?"Plazo especial · Borrador":"Recibo extraordinario · Borrador"}</p></div>
      <button className={boton+" !py-1.5"} disabled={guardando} onClick={cerrar}>Cerrar</button>
    </div>
    <div className="space-y-3 pt-3">
      {ordinaria?<div className="space-y-1">
        <label className="block text-xs font-medium">Socio pendiente de incluir ({disponibles.length} disponibles)
          <select autoFocus className={campo+" mt-1 block w-full"} value={numero} disabled={guardando||consultando||!!errorConsulta||!disponibles.length} onChange={e=>setNumero(e.target.value)}>
            <option value="">{consultando?"Buscando socios pendientes…":disponibles.length?"Seleccionar socio…":"No hay socios disponibles"}</option>
            {disponibles.map(c=><option key={c.IDCuota} value={c.IDCuota}>{c.NUMCENS} · {c.Socio} · {c.PlazosDisponibles.length}/{c.NumeroPlazos} plazos · {euros(cent(c.Maximo))} libre</option>)}
          </select>
        </label>
        {consultando&&<p className="text-xs text-zinc-500">Comprobando los recibos anteriores y las reservas…</p>}
        {errorConsulta&&<p role="alert" className="text-xs text-red-900">{errorConsulta}</p>}
        {!consultando&&!errorConsulta&&!disponibles.length&&!incidencias.length&&<p className="text-xs text-zinc-600">No quedan cuotas bancarias con plazos especiales pendientes fuera de este borrador.</p>}
        {!!incidencias.length&&<details className="border border-amber-200 bg-amber-50 p-2 text-xs">
          <summary className="cursor-pointer font-medium text-amber-900">{incidencias.length} socio(s) necesitan revisión</summary>
          <ul className="mt-1 space-y-1">{incidencias.map(c=><li key={c.IDCuota}>{c.NUMCENS} · {c.Socio}: {c.Incidencia}</li>)}</ul>
        </details>}
        {especial&&<div className="space-y-1 border border-zinc-200 bg-zinc-50 p-2 text-sm">
          <p className="font-semibold">{especial.Socio}</p>
          <p>Pendiente: {euros(cent(especial.Pendiente))} · Disponible: <strong>{euros(cent(especial.Maximo))}</strong></p>
          <p className="text-xs text-zinc-600">Plazos sin recibo vigente: {especial.PlazosDisponibles.join(", ")} de {especial.NumeroPlazos}.</p>
          <p className="text-xs text-zinc-600">Importe orientativo calculado del saldo libre. Comprueba qué plazo corresponde a esta remesa y modifica el importe si hace falta.</p>
        </div>}
      </div>:<label className="block text-xs font-medium">Número de socio
        <input autoFocus className={campo+" mt-1 block w-full"} inputMode="numeric" placeholder="N.º socio" value={numero} disabled={guardando} onChange={e=>setNumero(e.target.value)}/>
      </label>}
      {!ordinaria&&numero.trim()&&!cuota&&<p className="text-xs text-red-900">No se encuentra el socio en este ejercicio de V2.</p>}
      {!ordinaria&&cuota&&<div className="space-y-1 border border-zinc-200 bg-zinc-50 p-2 text-sm">
        <p className="font-semibold">{titulo(cuota)}</p>
        <p>{cuota.Metodo||"Sin forma de pago"} · {cuota.NumeroPlazos??0} plazos</p>
        <p>Cuota anual: {euros(cent(cuota.ImporteAnual))} · Pendiente: <strong>{euros(cent(cuota.PendienteCuota))}</strong></p>
        {remesa.Tipo==="ORDINARIA"&&cuota.NumeroPlazos===10&&<p className="text-xs text-red-900">Los socios de diez plazos se cargan automáticamente en la remesa ordinaria.</p>}
        {!banco(cuota)&&<p className="text-xs font-medium text-red-900">La forma de pago debe estar configurada como Banco en V2.</p>}
      </div>}
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs font-medium">Importe de cuota (€)<input className={campo+" mt-1 block w-full"} inputMode="decimal" value={importe} disabled={guardando||idCuota==null} onChange={e=>setImporte(e.target.value)}/></label>
        <label className="text-xs font-medium">Número de plazo<select className={campo+" mt-1 block w-full"} value={plazo} disabled={guardando||idCuota==null} onChange={e=>setPlazo(Number(e.target.value))}>{ordinaria&&!plazos.length&&<option value={0}>Seleccionar plazo</option>}{plazos.map(p=><option value={p} key={p}>{p}</option>)}</select></label>
      </div>
      <details className="border border-zinc-200 p-2 text-xs">
        <summary className="cursor-pointer font-medium">Referencias bancarias (opcional)</summary>
        <p className="mt-2 text-zinc-500">Si ya se envió al banco y conoces sus referencias exactas, puedes conservarlas. En blanco se generan según el formato del programa.</p>
        <label className="mt-2 block">Mandato<input maxLength={35} className={campo+" mt-1 block w-full"} value={mandato} disabled={guardando} onChange={e=>setMandato(e.target.value)}/></label>
        <label className="mt-2 block">Adeudo<input maxLength={35} className={campo+" mt-1 block w-full"} value={adeudo} disabled={guardando} onChange={e=>setAdeudo(e.target.value)}/></label>
      </details>
      <p className="text-xs text-zinc-600">El programa comprobará la cuenta bancaria activa, el saldo disponible y las reservas. Añadir el recibo no contabiliza todavía ningún cobro.</p>
      {error&&<p role="alert" className="border border-red-200 bg-red-50 p-2 text-xs text-red-900">{error}</p>}
      <div className="flex justify-end gap-2">
        <button className={boton} disabled={guardando} onClick={cerrar}>Cancelar</button>
        <button type="button" className="bg-red-900 px-4 py-2 text-sm font-medium text-white hover:bg-red-950 disabled:opacity-40" disabled={!valido||guardando} onClick={()=>void guardar()}>{guardando?"Añadiendo…":"Añadir"+(monto!=null&&monto>0?" · "+euros(monto):"")}</button>
      </div>
    </div>
  </dialog>;
}

type ImporteBorrador={IDCuota:Id;NUMCENS:Id;Socio:string;Importe:Importe;Maximo:Importe;Pagadores:number;Recibos:Id[]};

function EditarImportesBorrador({remesa,reciboId,cerrar,guardado}:{remesa:Remesa;reciboId?:Id;cerrar:()=>void;guardado:()=>void}){
  const dialogo=useRef<HTMLDialogElement>(null);
  const seleccionTodos=useRef<HTMLInputElement>(null);
  const [filas,setFilas]=useState<ImporteBorrador[]>([]);
  const [valores,setValores]=useState<Record<number,string>>({});
  const [buscar,setBuscar]=useState("");
  const [verTodos,setVerTodos]=useState(reciboId==null);
  const [cargando,setCargando]=useState(true);
  const [guardando,setGuardando]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    const d=dialogo.current;d?.showModal();return()=>{if(d?.open)d.close();};
  },[]);
  useEffect(()=>{
    let activo=true;
    async function consultar(){
      try{
        const {data,error:err}=await (supabase as any).rpc("contabilidad_v2_importes_borrador",{p_ejercicio:EJERCICIO,p_remesa:remesa.IDRemesa});
        if(err)throw new Error(err.message);
        if(!Array.isArray(data))throw new Error("No se han podido consultar los importes.");
        if(reciboId!=null&&data.some((f:ImporteBorrador)=>!Array.isArray(f.Recibos)))throw new Error("Ejecuta primero el SQL de plazos especiales y edición para localizar los socios del recibo.");
        if(activo){const f=data as ImporteBorrador[];setFilas(f);setValores(Object.fromEntries(f.map(x=>[x.IDCuota,(cent(x.Importe)/100).toFixed(2)])));}
      }catch(e){if(activo)setError(e instanceof Error?e.message:"Error consultando los importes.");}
      finally{if(activo)setCargando(false);}
    }
    void consultar();return()=>{activo=false;};
  },[remesa.IDRemesa,reciboId]);
  const visibles=filas.filter(f=>(verTodos||reciboId==null||f.Recibos?.includes(reciboId))&&normalizar(f.NUMCENS+" "+f.Socio).includes(normalizar(buscar)));
  const nuevo=(f:ImporteBorrador)=>importeCentro(valores[f.IDCuota]??"");
  const visiblesMarcados=visibles.filter(f=>nuevo(f)===0).length;
  const todosMarcados=visibles.length>0&&visiblesMarcados===visibles.length;
  const algunosMarcados=visiblesMarcados>0&&!todosMarcados;
  const todaRemesaVisible=visibles.length===filas.length;
  useEffect(()=>{
    if(seleccionTodos.current)seleccionTodos.current.indeterminate=algunosMarcados;
  },[algunosMarcados]);
  function marcarVisibles(marcado:boolean){
    setValores(prev=>{
      const siguientes={...prev};
      for(const f of visibles){
        if(marcado)siguientes[f.IDCuota]="0.00";
        else if(importeCentro(prev[f.IDCuota]??"")===0)siguientes[f.IDCuota]=(cent(f.Importe)/100).toFixed(2);
      }
      return siguientes;
    });
  }
  const cambiado=(f:ImporteBorrador)=>nuevo(f)!==cent(f.Importe);
  const invalido=(f:ImporteBorrador)=>{const n=nuevo(f);return n===null||n<0||n>cent(f.Maximo);};
  const cambios=filas.filter(cambiado);
  const errores=cambios.some(invalido);
  const retirados=cambios.filter(f=>nuevo(f)===0);
  const totalNuevo=suma(filas.map(f=>nuevo(f)??cent(f.Importe)));
  async function guardar(){
    if(!cambios.length||errores||guardando)return;
    if(retirados.length&&!window.confirm("¿Quitar "+retirados.length+" socio(s) del borrador?\nSe retirarán únicamente sus líneas; los demás miembros del recibo se conservan. No se modificarán sus cobros ni sus cuotas. Si ya enviaste el archivo al banco, cancela. Si lo exportaste pero no lo enviaste, vuelve a exportarlo después de guardar."))return;
    setGuardando(true);setError("");
    try{
      const {error:err}=await (supabase as any).rpc("contabilidad_v2_editar_importes_borrador",{
        p_ejercicio:EJERCICIO,p_remesa:remesa.IDRemesa,
        p_ajustes:cambios.map(f=>({IDCuota:f.IDCuota,Anterior:cent(f.Importe)/100,Importe:nuevo(f)!/100}))
      });
      if(err)throw new Error(err.message);
      guardado();
    }catch(e){setError(e instanceof Error?e.message:"No se han podido guardar los cambios.");}
    finally{setGuardando(false);}
  }
  return <dialog ref={dialogo} onCancel={e=>{e.preventDefault();if(!guardando)cerrar();}} className="fixed inset-0 m-auto max-h-[92vh] w-[96vw] max-w-4xl overflow-auto border-0 bg-white p-3 text-zinc-900 shadow-xl backdrop:bg-black/40">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-2">
      <div><h2 className="text-base font-bold text-red-900">Editar importes · Remesa {numRemesa(remesa)}</h2><p className="text-xs text-zinc-600">Borrador · Los saldos no cambian hasta confirmar el cobro</p></div>
      <button className={boton} disabled={guardando} onClick={cerrar}>Cerrar</button>
    </div>
    <div className="space-y-2 pt-3">
      <div className="flex flex-wrap items-center gap-3">
        <input autoFocus className={campo+" !py-1.5"} placeholder="Buscar socio…" value={buscar} disabled={guardando} onChange={e=>setBuscar(e.target.value)}/>
        {reciboId!=null&&<button type="button" className={boton+" !py-1.5 !text-xs"} onClick={()=>{setVerTodos(v=>!v);setBuscar("");}}>{verTodos?"Solo este recibo":"Ver todos los socios"} </button>}
        <span className="text-xs">{cambios.length} socio(s) modificados{retirados.length>0&&<strong className="ml-2 text-red-900">{retirados.length} para quitar</strong>}</span>
        <span className="ml-auto text-sm">Total remesa: <strong className="text-red-900">{euros(totalNuevo)}</strong></span>
      </div>
      {reciboId!=null&&!verTodos&&<p className="text-xs font-medium">Mostrando los socios de este recibo.</p>}
      <p className="text-xs text-zinc-600">Modifica el importe total del socio en esta remesa. Si tiene varios pagadores, se conserva su porcentaje y se actualizan sus recibos. El máximo es su saldo disponible. Marca Quitar o usa la casilla de la cabecera para quitar todos los socios visibles. Si buscas un socio o filtras un recibo, solo se seleccionan los visibles. Los cambios se aplican al guardar.</p>
      {cargando&&<p className="text-sm text-zinc-500">Cargando importes…</p>}
      {error&&<p role="alert" className="border border-red-200 bg-red-50 p-2 text-sm text-red-900">{error}</p>}
      <div className="max-h-[55vh] overflow-auto border border-zinc-200">
        <table className="w-full text-xs"><thead className="sticky top-0"><tr>{["N.º socio","Socio","Propuesto","Máximo","Importe a girar"].map(t=><th key={t} className={cab}>{t}</th>)}
          <th className={cab+" text-center"}><label className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap text-red-900">
            <input ref={seleccionTodos} type="checkbox" checked={todosMarcados} disabled={cargando||guardando||visibles.length===0} onChange={e=>marcarVisibles(e.target.checked)} aria-label={todaRemesaVisible?"Quitar todos los socios de la remesa":"Quitar todos los socios visibles"}/>
            <span>{todaRemesaVisible?"Quitar todos":"Quitar visibles"} ({visibles.length})</span>
          </label></th></tr></thead>
          <tbody>{visibles.map(f=><tr key={f.IDCuota} className={nuevo(f)===0?"bg-red-50":cambiado(f)?"bg-amber-50":""}>
            <td className={celda}>{f.NUMCENS}</td><td className={celda}>{f.Socio}{f.Pagadores>1&&<span className="ml-1 text-[10px] text-zinc-500">({f.Pagadores} pagadores)</span>}</td>
            <td className={dineroCelda}>{euros(cent(f.Importe))}</td><td className={dineroCelda}>{euros(cent(f.Maximo))}</td>
            <td className={celda+" text-right"}><input className={"w-24 border px-2 py-0.5 text-right tabular-nums "+(invalido(f)&&cambiado(f)?"border-red-600":"border-zinc-300")} aria-label={"Importe socio "+f.NUMCENS} inputMode="decimal" value={valores[f.IDCuota]??""} disabled={guardando} onChange={e=>setValores(v=>({...v,[f.IDCuota]:e.target.value}))}/></td>
            <td className={celda+" text-center"}><label className="inline-flex cursor-pointer items-center gap-1 text-xs text-red-900"><input type="checkbox" checked={nuevo(f)===0} disabled={guardando} onChange={e=>setValores(v=>({...v,[f.IDCuota]:e.target.checked?"0.00":(cent(f.Importe)/100).toFixed(2)}))} aria-label={"Quitar socio "+f.NUMCENS}/><span>Quitar</span></label></td>
          </tr>)}
          {!cargando&&!visibles.length&&<tr><td colSpan={6} className="p-3 text-center text-zinc-500">No hay socios visibles.</td></tr>}
          </tbody>
        </table>
      </div>
      {errores&&<p className="text-xs text-red-900">Revisa los importes modificados: deben tener hasta dos decimales, no ser negativos ni superar el máximo disponible.</p>}
      <div className="flex justify-end gap-2">
        <button className={boton} disabled={guardando} onClick={cerrar}>Cancelar</button>
        <button type="button" className="bg-red-900 px-4 py-2 text-sm font-semibold text-white hover:bg-red-950 disabled:opacity-40" disabled={cargando||guardando||!cambios.length||errores} onClick={()=>void guardar()}>{guardando?"Guardando…":"Guardar cambios"}</button>
      </div>
    </div>
  </dialog>;
}

type AccionBanco={
  tipo:"gastos"|"confirmar"|"devolver";remesa:Remesa;recibo?:Recibo;
};
function OperacionBancoModal({accion,cerrar,guardado}:{
  accion:AccionBanco;cerrar:()=>void;guardado:(mensaje:string)=>void;
}){
  const dialogo=useRef<HTMLDialogElement>(null);
  const [operacion]=useState(()=>crypto.randomUUID());
  const [fechaOperacion,setFechaOperacion]=useState(hoy());
  const [importe,setImporte]=useState(accion.tipo==="devolver"?"0":"");
  const [motivo,setMotivo]=useState("");
  const [comprobado,setComprobado]=useState(false);
  const [guardando,setGuardando]=useState(false);
  const [error,setError]=useState("");
  const esGasto=accion.tipo==="gastos",esCobro=accion.tipo==="confirmar";
  const recibo=accion.recibo;
  const total=cent(esCobro?accion.remesa.Total:recibo?.Total);
  const gastosPrevios=cent(recibo?.GastosRegistrados);
  const adicionales=importeCentro(importe);
  const tituloAccion=esGasto?"Añadir gastos de devolución":esCobro?"Confirmar cobro de la remesa":"Marcar recibo devuelto";
  const valido=!!fechaOperacion&&fechaOperacion<=hoy()&&comprobado&&
    (esCobro?total>0:!!recibo&&adicionales!==null&&(esGasto?adicionales>0:total>0));
  useEffect(()=>{
    const d=dialogo.current;d?.showModal();
    return()=>{if(d?.open)d.close();};
  },[]);
  async function guardar(){
    if(!valido||guardando)return;
    setGuardando(true);setError("");
    try{
      let nombre:string,params:Record<string,unknown>,mensaje:string;
      if(esCobro){
        nombre="contabilidad_v2_confirmar_remesa";
        params={p_ejercicio:EJERCICIO,p_remesa:accion.remesa.IDRemesa,p_fecha:fechaOperacion,p_total_esperado:total/100,p_operacion:operacion};
        mensaje="Remesa "+numRemesa(accion.remesa)+" cobrada: "+euros(total)+".";
      }else if(esGasto){
        nombre="contabilidad_v2_anadir_gastos_recibo";
        params={p_ejercicio:EJERCICIO,p_recibo:recibo!.IDRecibo,p_importe:adicionales!/100,p_fecha:fechaOperacion,p_operacion:operacion,p_motivo:motivo};
        mensaje="Gastos adicionales registrados: "+euros(adicionales!)+".";
      }else{
        nombre="contabilidad_v2_devolver_recibo";
        params={p_ejercicio:EJERCICIO,p_recibo:recibo!.IDRecibo,p_fecha:fechaOperacion,p_gastos:adicionales!/100,p_total_esperado:total/100,p_operacion:operacion,p_motivo:motivo};
        mensaje="Recibo devuelto: "+euros(total)+". El resto de la remesa no cambia.";
      }
      const {error:err}=await (supabase as any).rpc(nombre,params);
      if(err)throw new Error(err.message);
      guardado(mensaje);
    }catch(e){setError(e instanceof Error?e.message:"No se ha podido completar la operación.");}
    finally{setGuardando(false);}
  }
  return <dialog ref={dialogo} onCancel={e=>{e.preventDefault();if(!guardando)cerrar();}} className="fixed inset-0 m-auto max-h-[88vh] w-[95vw] max-w-lg overflow-auto border-0 bg-white p-3 text-zinc-900 shadow-xl backdrop:bg-black/40">
    <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-2">
      <div><h2 className="text-base font-bold text-red-900">{tituloAccion}</h2><p className="text-xs text-zinc-500">Remesa {numRemesa(accion.remesa)}{recibo?" · "+recibo.Pagador:""}</p></div>
      <button className={boton+" !py-1.5"} disabled={guardando} onClick={cerrar}>Cerrar</button>
    </div>
    <div className="space-y-3 pt-3">
      <div className="border border-zinc-200 bg-zinc-50 p-3 text-sm">
        <span className="text-zinc-500">{esGasto?"Gastos ya registrados":esCobro?"Total que se contabilizará":"Importe a revertir"}</span>
        <p className="text-lg font-bold text-red-900">{euros(esGasto?gastosPrevios:total)}</p>
        {recibo&&<p className="mt-1 text-xs">{recibo.Socios}</p>}
      </div>
      <label className="block text-xs font-medium">{esCobro?"Fecha real de cobro":esGasto?"Fecha de los gastos":"Fecha real de devolución"}
        <input type="date" max={hoy()} className={campo+" mt-1 block w-full"} value={fechaOperacion} disabled={guardando} onChange={e=>{setFechaOperacion(e.target.value);setComprobado(false);}}/>
      </label>
      {!esCobro&&<>
        <label className="block text-xs font-medium">{esGasto?"Gasto adicional (€), no el total":"Nuevos gastos de esta devolución (€)"}
          <input autoFocus inputMode="decimal" className={campo+" mt-1 block w-full"} value={importe} disabled={guardando}
            onChange={e=>{setImporte(e.target.value);setComprobado(false);}}/>
        </label>
        {esGasto&&adicionales!=null&&<p className="text-xs font-semibold">Nuevo total de gastos: {euros(gastosPrevios+adicionales)}</p>}
        <label className="block text-xs font-medium">Motivo / observaciones
          <textarea maxLength={500} rows={2} className={campo+" mt-1 block w-full"} value={motivo} disabled={guardando} onChange={e=>setMotivo(e.target.value)}/>
        </label>
      </>}
      <p className="text-xs text-zinc-600">{esGasto?"El gasto se suma a la deuda y se reparte entre las líneas del recibo, conservando el histórico.":esCobro?"Se registrará el cobro de todos los recibos de esta remesa. Si solamente la has enviado al banco, no confirmes todavía.":"Se revertirá solo el cobro de este recibo, incluida la parte de gastos que se había cobrado. El resto de la remesa no se modifica."}</p>
      <label className="flex cursor-pointer items-start gap-2 border border-zinc-200 bg-zinc-50 p-2 text-xs">
        <input type="checkbox" className="mt-0.5 accent-red-900" checked={comprobado} disabled={guardando} onChange={e=>setComprobado(e.target.checked)}/>
        {esGasto?"He comprobado que es un gasto adicional real.":esCobro?"He comprobado el cobro bancario de todos los recibos.":"He comprobado la devolución bancaria de este recibo."}
      </label>
      {error&&<p role="alert" className="border border-red-200 bg-red-50 p-2 text-xs text-red-900">{error}</p>}
      <div className="flex justify-end gap-2"><button className={boton} disabled={guardando} onClick={cerrar}>Cancelar</button>
        <button type="button" className="bg-red-900 px-4 py-2 text-sm font-medium text-white hover:bg-red-950 disabled:opacity-40" disabled={!valido||guardando} onClick={()=>void guardar()}>{guardando?"Registrando…":esGasto?"Añadir gastos":esCobro?"Confirmar cobro":"Registrar devolución"}</button>
      </div>
    </div>
  </dialog>;
}

function Remesas({datos,id,setId,actualizar}: {datos:Datos;id:Id|null;setId:(id:Id|null)=>void;actualizar:(mensaje:string,id:Id)=>void}) {
  const [busqueda,setBusqueda]=useState("");
  const [devueltos,setDevueltos]=useState(false);
  const [seleccion,setSeleccion]=useState<Id[]>([]);
  const [prevision,setPrevision]=useState<Id[]|null>(null);
  const [anulando,setAnulando]=useState(false);
  const [error,setError]=useState("");
  const [detalle,setDetalle]=useState<Id|null>(null);
  const [simular,setSimular]=useState(false);
  const [plazoInicial,setPlazoInicial]=useState<number|null>(null);
  const [cuotaExtra,setCuotaExtra]=useState<Remesa|null>(null);
  const [editarImportes,setEditarImportes]=useState<{remesa:Remesa;reciboId?:Id}|null>(null);
  const [accionBanco,setAccionBanco]=useState<AccionBanco|null>(null);
  const remesa=datos.remesas.find(r=>r.IDRemesa===id);
  const porRemesa=new Map(datos.remesas.map(r=>[r.IDRemesa,r]));
  const visibles=datos.recibos.filter(b =>
    (id===null || b.IDRemesa===id) &&
    (!devueltos || b.TieneDevueltos) &&
    normalizar([b.Pagador,b.NUMCENS_Pagador,b.Socios,b.RemesaOrigen,b.EtiquetaPlazo].join(" ")).includes(normalizar(busqueda)));
  const elegibles=visibles.filter(b=>puedeRecobrar(b,porRemesa.get(b.IDRemesa)));
  const seleccionar=(idRecibo:Id,marcado:boolean)=>setSeleccion(prev=>marcado?[...new Set([...prev,idRecibo])]:prev.filter(x=>x!==idRecibo));
  async function anular(r:Remesa){
    if(r.Tipo==="ORDINARIA"){
      if(!window.confirm("¿Vaciar la remesa "+numRemesa(r)+"? Se quitarán solo los recibos del borrador no contabilizado. La remesa seguirá disponible para volver a cargarla."))return;
      setAnulando(true);setError("");
      try{
        const {error:err}=await (supabase as any).rpc("contabilidad_v2_vaciar_ordinaria",{p_ejercicio:EJERCICIO,p_remesa:r.IDRemesa});
        if(err)throw new Error(err.message);
        actualizar("Borrador vaciado. Puedes volver a calcular y añadir los recibos.",r.IDRemesa);
      }catch(e){setError(e instanceof Error?e.message:"No se ha podido vaciar el borrador.");}
      finally{setAnulando(false);}
      return;
    }
    const motivo=window.prompt("¿Anular el borrador de remesa "+numRemesa(r)+" de "+euros(cent(r.Total))+"? Los recibos originales seguirán devueltos.","Borrador anulado");
    if(motivo===null)return;
    setAnulando(true);setError("");
    try{
      const {error:err}=await (supabase as any).rpc("contabilidad_v2_anular_recobro",{p_ejercicio:EJERCICIO,p_remesa:r.IDRemesa,p_motivo:motivo});
      if(err)throw new Error(err.message);
      actualizar("Borrador anulado. Se ha liberado el importe reservado.",r.IDRemesa);
    }catch(e){setError(e instanceof Error?e.message:"No se ha podido anular el borrador.");}
    finally{setAnulando(false);}
  }
  return <div className="space-y-3">
    {error&&<div role="alert" className="border border-red-200 bg-red-50 p-2 text-sm text-red-900">{error}</div>}
    <button type="button" className="bg-red-900 px-3 py-2 text-xs font-semibold text-white hover:bg-red-950 disabled:opacity-40" disabled={anulando} onClick={()=>{setPlazoInicial(null);setSimular(true);}}>Simular remesa ordinaria</button>
    <div className="overflow-x-auto border border-zinc-200 bg-white">
      <table className="w-full text-xs">
        <thead><tr>{["Remesa","Plazo","Fecha","Vencimiento","Estado","Recibos","Líneas","Importe","Devueltos","Gastos","Acciones"].map((t,i)=><th key={i} className={cab}>{t}</th>)}</tr></thead>
        <tbody>{datos.remesas.map(r=><tr key={r.IDRemesa} className={id===r.IDRemesa?"bg-red-50":r.Estado==="ANULADA"?"bg-zinc-50 text-zinc-500":"hover:bg-zinc-50"}>
          <td className={celda}>{numRemesa(r)}</td><td className={celda}>{r.NumeroPlazo??"Extra"}</td>
          <td className={celda}>{fecha(r.FechaRemesa)}</td><td className={celda}>{fecha(r.FechaVencimiento)}</td><td className={celda}>{r.BorradorRecobro&&r.Estado==="GENERADA"?"BORRADOR":r.Estado}</td>
          <td className={dineroCelda}>{r.Recibos}</td><td className={dineroCelda}>{r.Lineas}</td>
          <td className={dineroCelda}>{euros(cent(r.Total))}</td><td className={dineroCelda+" text-red-900"}>{r.Devueltos}</td>
          <td className={dineroCelda} title={r.BorradorRecobro&&r.Estado==="GENERADA"?"Gastos incluidos en el importe de la remesa":"Gastos registrados por devolución"}>{euros(cent(r.BorradorRecobro&&r.Estado==="GENERADA"?r.GastosIncluidos:r.GastosRegistrados))}</td>
          <td className={celda}><div className="flex gap-2"><button className="font-medium text-red-900 hover:underline" onClick={()=>{setId(r.IDRemesa);setDevueltos(false);setBusqueda("");setDetalle(null);}}>Ver recibos</button>
            {ordinariaVacia(r)&&<button type="button" className="font-semibold text-red-900 underline disabled:opacity-40" disabled={anulando} onClick={()=>{setId(r.IDRemesa);setPlazoInicial(r.NumeroPlazo);setSimular(true);}}>Añadir recibos</button>}
            {borradorEditable(r)&&<>
              {r.Tipo==="ORDINARIA"&&<button type="button" className="font-medium text-red-900 underline disabled:opacity-40" disabled={anulando||!r.Recibos} onClick={()=>setEditarImportes({remesa:r})}>Editar importes</button>}
              <button type="button" className="font-medium text-red-900 underline disabled:opacity-40" disabled={anulando} onClick={()=>setCuotaExtra(r)}>{r.Tipo==="ORDINARIA"?"Añadir socios":"Añadir socio"}</button>
              <button type="button" className="font-medium text-emerald-800 underline disabled:opacity-40" disabled={anulando||!r.Recibos} onClick={()=>setAccionBanco({tipo:"confirmar",remesa:r})}>Confirmar cobro</button>
              <button className="text-zinc-600 underline disabled:opacity-40" disabled={anulando} onClick={()=>void anular(r)}>{r.Tipo==="ORDINARIA"?"Vaciar borrador":"Anular borrador"}</button>
            </>}
          </div></td>
        </tr>)}
        {!datos.remesas.length&&<tr><td colSpan={11} className="p-4 text-center text-zinc-500">Sin remesas.</td></tr>}</tbody>
      </table>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-semibold">{remesa?"Recibos de remesa "+numRemesa(remesa):"Todos los recibos"}</h2>
      <div className="flex flex-wrap items-center gap-2">
        {remesa&&remesa.Tipo==="ORDINARIA"&&borradorEditable(remesa)&&<>
          <button type="button" className={boton+" !py-1.5 text-red-900"} disabled={anulando||!remesa.Recibos} onClick={()=>setEditarImportes({remesa})}>Editar importes</button>
          <button type="button" className={boton+" !py-1.5 text-red-900"} disabled={anulando} onClick={()=>setCuotaExtra(remesa)}>Añadir socios</button>
        </>}
        {id!==null&&<button className={boton+" !py-1.5"} onClick={()=>{setId(null);setDetalle(null);}}>Todas las remesas</button>}
        <input aria-label="Buscar recibos" className={campo+" w-64 !py-1.5"} placeholder="Buscar socio o pagador…" value={busqueda} onChange={e=>setBusqueda(e.target.value)}/>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" className="accent-red-900" checked={devueltos} onChange={e=>setDevueltos(e.target.checked)}/> Solo devueltos</label>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="bg-red-900 px-3 py-2 text-xs font-semibold text-white hover:bg-red-950 disabled:opacity-40" disabled={!seleccion.length||anulando} onClick={()=>setPrevision([...seleccion])}>Volver a cobrar seleccionados ({seleccion.length})</button>
      {!!seleccion.length&&<button className={boton+" !py-1.5"} onClick={()=>setSeleccion([])}>Limpiar selección</button>}
      {!!elegibles.length&&<button type="button" className="text-xs text-red-900 underline" disabled={anulando} onClick={()=>setSeleccion(prev=>[...new Set([...prev,...elegibles.map(b=>b.IDRecibo)])])}>Seleccionar devueltos visibles ({elegibles.length})</button>}
    </div>
    <div className="max-h-[55vh] overflow-auto border border-zinc-200 bg-white">
      <table className="w-full text-xs">
        <thead className="sticky top-0"><tr>{["","Remesa","Pagador","Socios del recibo","Estado","Importe","Gastos","Acciones"].map((t,i)=><th key={i} className={cab}>{t}</th>)}</tr></thead>
        <tbody>{visibles.map(b=>{const r=porRemesa.get(b.IDRemesa);const elegible=puedeRecobrar(b,r);const abierto=detalle===b.IDRecibo;return <Fragment key={b.IDRecibo}><tr className={abierto?"bg-zinc-50":"hover:bg-zinc-50"}>
          <td className={celda}>{elegible&&<input type="checkbox" aria-label={"Seleccionar recibo de "+b.Pagador} className="accent-red-900" checked={seleccion.includes(b.IDRecibo)} onChange={e=>seleccionar(b.IDRecibo,e.target.checked)}/>}</td>
          <td className={celda}>{r?numRemesa(r):"E"+b.IDRemesa}{b.EtiquetaPlazo&&b.EtiquetaPlazo!==(r?numRemesa(r):"E"+b.IDRemesa)&&<span className="block text-[11px] font-semibold text-red-900">{b.EtiquetaPlazo}</span>}</td>
          <td className={celda}>{b.Pagador}</td>
          <td className="min-w-[220px] border-b border-r border-zinc-200 px-2 py-1">{b.Socios||"—"}</td>
          <td className={celda+(b.TieneDevueltos?" font-semibold text-red-900":"")}>{b.Estado}{b.TieneDevueltos&&b.Estado==="MIXTO"?" · Revisar":""}</td>
          <td className={dineroCelda}>{euros(cent(b.Total))}</td><td className={dineroCelda} title={b.TieneDevueltos?"Gastos registrados por devolución":"Gastos incluidos en este recibo"}>{euros(cent(b.TieneDevueltos?b.GastosRegistrados:b.GastosIncluidos))}</td>
          <td className={celda}><div className="flex items-center gap-3">
            <button type="button" className="text-zinc-700 hover:text-red-900 hover:underline" aria-expanded={abierto} aria-controls={abierto?"detalle-recibo-"+b.IDRecibo:undefined} onClick={()=>setDetalle(abierto?null:b.IDRecibo)}>{abierto?"▾ Ocultar":"▸ Ver detalle"}</button>
            {r&&r.Tipo==="ORDINARIA"&&borradorEditable(r)&&b.Estado==="GENERADO"&&<button type="button" className="font-medium text-red-900 underline disabled:opacity-40" disabled={anulando} onClick={()=>setEditarImportes({remesa:r,reciboId:b.IDRecibo})} aria-label={"Editar importes del recibo de "+b.Pagador}>Editar</button>}
            {elegible&&r?<><button type="button" className="text-zinc-700 underline disabled:opacity-40" disabled={anulando} onClick={()=>setAccionBanco({tipo:"gastos",remesa:r,recibo:b})}>Añadir gastos</button><button className="font-medium text-red-900 underline disabled:opacity-40" disabled={anulando} onClick={()=>setPrevision([b.IDRecibo])}>Volver a cobrar</button></>:b.TieneRecobro?<span className="text-zinc-500">Recobro generado</span>:null}
            {r?.BorradorRecobro&&r.Estado==="COBRADA"&&["COBRADO","COBRADA"].includes(b.Estado)&&<button type="button" className="font-medium text-red-900 underline disabled:opacity-40" disabled={anulando} onClick={()=>setAccionBanco({tipo:"devolver",remesa:r,recibo:b})}>Marcar devuelto</button>}
          </div></td>
        </tr>
        {abierto&&<tr id={"detalle-recibo-"+b.IDRecibo} className="bg-zinc-50"><td colSpan={8} className="border-b border-zinc-200 p-2"><DetalleRecibo recibo={b}/></td></tr>}
        </Fragment>;})}
        {!visibles.length&&<tr><td colSpan={8} className="p-4 text-center text-zinc-500">No hay recibos que coincidan.</td></tr>}</tbody>
        <tfoot><tr className="bg-zinc-100 font-semibold"><td colSpan={5} className={celda}>Importe de {visibles.length} recibos visibles</td><td className={dineroCelda}>{euros(suma(visibles.map(b=>cent(b.Total))))}</td><td colSpan={2}/></tr></tfoot>
      </table>
    </div>
    {editarImportes&&<EditarImportesBorrador remesa={editarImportes.remesa} reciboId={editarImportes.reciboId} cerrar={()=>setEditarImportes(null)} guardado={()=>{const remesaId=editarImportes.remesa.IDRemesa;setEditarImportes(null);setDetalle(null);actualizar("Importes actualizados en el borrador. Todavía no se ha contabilizado el cobro.",remesaId);}}/>}
    {cuotaExtra&&(cuotaExtra.Tipo==="ORDINARIA"?
      <AgregarPlazosEspecialesModal key={cuotaExtra.IDRemesa} remesa={cuotaExtra} cerrar={()=>setCuotaExtra(null)} guardado={cantidad=>{const remesaId=cuotaExtra.IDRemesa;setCuotaExtra(null);setDetalle(null);actualizar(cantidad+" plazo(s) añadidos al borrador. Todavía no se ha contabilizado el cobro.",remesaId);}}/>:
      <AgregarCuotaExtraModal remesa={cuotaExtra} cuotas={datos.cuotas.filter(esSocioActivo)} cerrar={()=>setCuotaExtra(null)} guardado={()=>{const remesaId=cuotaExtra.IDRemesa;setCuotaExtra(null);actualizar("Recibo añadido al borrador. Todavía no se ha contabilizado el cobro.",remesaId);}}/>)}
    {accionBanco&&<OperacionBancoModal accion={accionBanco} cerrar={()=>setAccionBanco(null)} guardado={mensaje=>{const remesaId=accionBanco.remesa.IDRemesa;setAccionBanco(null);actualizar(mensaje,remesaId);}}/>}
    {simular&&<SimularOrdinaria datos={datos} plazoInicial={plazoInicial} cerrar={()=>setSimular(false)} cargado={idNuevo=>{setSimular(false);setBusqueda("");setDevueltos(false);actualizar("Recibos añadidos a la remesa existente. Revisa los plazos especiales y el Excel antes de confirmar el cobro.",idNuevo);}}/>}
    {prevision&&<PrevisualizarRecobro ids={prevision} recibos={datos.recibos} cerrar={()=>setPrevision(null)} creado={idNuevo=>actualizar("Remesa extraordinaria E"+idNuevo+" generada como borrador. No se ha cobrado ni enviado al banco.",idNuevo)}/>}
  </div>;
}

type CeldaInforme=string|number;
type FilaInforme={valores:CeldaInforme[];tipo?:"grupo"|"total"};
type Informe={titulo:string;archivo:string;columnas:string[];moneda:number[];filas:FilaInforme[]};
const aEuros=(centimos:number)=>centimos/100;

const nombreTarifa=(t:Tarifa)=>t.Descripcion||t.CodigoCuota||t.IDCuota;
const estadoCuota=(c:Cuota)=>cent(c.AFavor)>0?"A favor":cent(c.Pendiente)===0?"Pagada":cent(c.PagadoCuotaNeto)>0?"Parcial":"Pendiente";

type DestinoTraspaso = {IDCuota:Id;NUMCENS:Id;Socio:string;PendienteCuota:Importe;Pendiente:Importe;GastosPendientes:Importe;EnRemesa:Importe;Maximo:Importe};
type PrevisionTraspaso = {disponible:Importe;destinos:DestinoTraspaso[]};

// Repartir el saldo disponible a partes iguales en céntimos, sin superar
// el máximo libre de ningún familiar. Los céntimos sobrantes se asignan por NUMCENS.
function repartirSaldoFamiliar(disponible:number,destinos:DestinoTraspaso[]):Record<number,string>{
  const resultado:Record<number,number>={};
  let restantes=Math.max(0,disponible);
  let activos=destinos
    .map(d=>({id:d.IDCuota,socio:d.NUMCENS,maximo:Math.max(0,cent(d.Maximo))}))
    .filter(d=>Number.isSafeInteger(d.maximo)&&d.maximo>0)
    .sort((a,b)=>a.socio-b.socio||a.id-b.id);
  if(!Number.isSafeInteger(restantes))return {};
  while(restantes>0&&activos.length>0){
    const base=Math.floor(restantes/activos.length);
    const limitados=activos.filter(d=>d.maximo<=base);
    if(limitados.length){
      for(const d of limitados){
        resultado[d.id]=d.maximo;
        restantes-=d.maximo;
      }
      activos=activos.filter(d=>d.maximo>base);
      continue;
    }
    const extra=restantes%activos.length;
    activos.forEach((d,i)=>{resultado[d.id]=base+(i<extra?1:0);});
    restantes=0;
  }
  return Object.fromEntries(Object.entries(resultado).filter(([,n])=>n>0).map(([id,n])=>[id,(n/100).toFixed(2)]));
}

function TraspasoFamiliarModal({cuota,cerrar,guardado}:{cuota:Cuota;cerrar:()=>void;guardado:()=>void}){
  const dialogo=useRef<HTMLDialogElement>(null);
  const [prevision,setPrevision]=useState<PrevisionTraspaso|null>(null);
  const [valores,setValores]=useState<Record<number,string>>({});
  const [nota,setNota]=useState("");
  const [cargando,setCargando]=useState(true);
  const [guardando,setGuardando]=useState(false);
  const [error,setError]=useState("");
  const operacion=useRef<string|null>(null);
  useEffect(()=>{
    const d=dialogo.current;d?.showModal();return()=>{if(d?.open)d.close();};
  },[]);
  useEffect(()=>{
    let activo=true;
    async function consultar(){
      try{
        const {data,error:err}=await (supabase as any).rpc("contabilidad_v2_previsualizar_traspaso",{
          p_ejercicio:EJERCICIO,p_origen:cuota.IDCuota
        });
        if(err)throw new Error(err.message);
        if(!data||!Array.isArray(data.destinos))throw new Error("No se han podido consultar los saldos familiares.");
        if(activo)setPrevision(data as PrevisionTraspaso);
      }catch(e){if(activo)setError(e instanceof Error?e.message:"Error consultando la familia.");}
      finally{if(activo)setCargando(false);}
    }
    void consultar();return()=>{activo=false;};
  },[cuota.IDCuota]);
  const destinos=prevision?.destinos||[];
  const cantidad=(d:DestinoTraspaso)=>importeCentro(valores[d.IDCuota]?.trim()||"0");
  const invalida=(d:DestinoTraspaso)=>{const n=cantidad(d);return n===null||n>cent(d.Maximo);};
  const total=suma(destinos.map(d=>cantidad(d)??0));
  const disponible=cent(prevision?.disponible);
  const errores=destinos.some(invalida)||total>disponible;
  function usarMaximo(d:DestinoTraspaso){
    const otras=suma(destinos.filter(x=>x.IDCuota!==d.IDCuota).map(x=>cantidad(x)??0));
    const maximo=Math.max(0,Math.min(cent(d.Maximo),disponible-otras));
    setValores(v=>({...v,[d.IDCuota]:(maximo/100).toFixed(2)}));
  }
  async function guardar(){
    if(!prevision||guardando||errores||total<=0)return;
    const seleccion=destinos.filter(d=>(cantidad(d)??0)>0);
    if(!window.confirm("¿Traspasar "+euros(total)+" del socio "+cuota.NUMCENS+" a "+seleccion.length+" miembro(s) de su familia?\nNo se registrará ningún ingreso nuevo."))return;
    setGuardando(true);setError("");
    try{
      operacion.current??=crypto.randomUUID();
      const {error:err}=await (supabase as any).rpc("contabilidad_v2_traspasar_saldo",{
        p_ejercicio:EJERCICIO,p_origen:cuota.IDCuota,p_operacion:operacion.current,
        p_lineas:seleccion.map(d=>({idcuota:d.IDCuota,importe:cantidad(d)!/100})),
        p_observaciones:nota.trim()||null
      });
      if(err)throw new Error(err.message);
      guardado();
    }catch(e){setError(e instanceof Error?e.message:"No se ha podido confirmar el traspaso. Actualiza antes de repetirlo.");}
    finally{setGuardando(false);}
  }
  return <dialog ref={dialogo} onCancel={e=>{e.preventDefault();if(!guardando)cerrar();}} className="fixed inset-0 m-auto max-h-[92vh] w-[96vw] max-w-3xl overflow-auto border-0 bg-white p-3 text-zinc-900 shadow-xl backdrop:bg-black/40">
    <div className="flex items-center justify-between gap-2 border-b pb-2">
      <div><h2 className="text-base font-bold text-red-900">Traspasar saldo a familia</h2><p className="text-xs text-zinc-600">{titulo(cuota)} · Socio {cuota.NUMCENS}</p></div>
      <button className={boton} disabled={guardando} onClick={cerrar}>Cerrar</button>
    </div>
    {cargando&&<p className="p-3 text-sm text-zinc-500">Consultando saldos familiares…</p>}
    {error&&<p role="alert" className="my-2 border border-red-200 bg-red-50 p-2 text-sm text-red-900">{error}</p>}
    {prevision&&<div className="space-y-3 pt-3">
      <div className="grid grid-cols-3 gap-2 border border-zinc-200 bg-zinc-50 p-3 text-xs">
        <div>Disponible<br/><strong className="text-base text-emerald-700">{euros(disponible)}</strong></div>
        <div>Traspasar<br/><strong className="text-base">{euros(total)}</strong></div>
        <div>Saldo restante<br/><strong className={disponible-total<0?"text-base text-red-900":"text-base text-emerald-700"}>{euros(disponible-total)}</strong></div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-[220px] flex-1 text-xs text-zinc-600">Reparte el saldo entre los familiares con cuota pendiente o introduce los importes manualmente. El máximo excluye los recibos ya preparados y los gastos.</p>
        <button type="button" className={boton+" font-medium text-red-900"} disabled={guardando||disponible<=0||!destinos.some(d=>cent(d.Maximo)>0)} onClick={()=>setValores(repartirSaldoFamiliar(disponible,destinos))}>Repartir a partes iguales</button>
      </div>
      <div className="overflow-auto border border-zinc-200">
        <table className="w-full text-xs"><thead><tr>{["Socio","Pendiente","En remesa","Máximo","Traspasar (€)"].map(t=><th key={t} className={cab}>{t}</th>)}</tr></thead>
          <tbody>{destinos.map(d=><tr key={d.IDCuota}>
            <td className={celda}>{d.NUMCENS} · {d.Socio}</td>
            <td className={dineroCelda}>{euros(cent(d.Pendiente))}</td>
            <td className={dineroCelda}>{euros(cent(d.EnRemesa))}</td>
            <td className={dineroCelda}>{euros(cent(d.Maximo))}</td>
            <td className={celda}><div className="flex items-center justify-end gap-2"><input aria-label={"Importe para socio "+d.NUMCENS} inputMode="decimal" value={valores[d.IDCuota]??""} onChange={e=>setValores(v=>({...v,[d.IDCuota]:e.target.value}))} disabled={guardando||cent(d.Maximo)<=0} placeholder="0,00" className={"w-20 border px-2 py-1 text-right "+(invalida(d)?"border-red-600":"border-zinc-300")}/><button type="button" className="text-xs text-red-900 underline disabled:opacity-40" disabled={guardando||cent(d.Maximo)<=0} onClick={()=>usarMaximo(d)}>Máx.</button></div></td>
          </tr>)}
          {!destinos.length&&<tr><td colSpan={5} className="p-3 text-center text-zinc-500">No hay otros miembros activos de la familia.</td></tr>}
          </tbody>
        </table>
      </div>
      <label className="block text-xs">Observaciones (opcional)<input className={campo+" mt-1 w-full"} maxLength={500} value={nota} onChange={e=>setNota(e.target.value)} disabled={guardando}/></label>
      {errores&&<p className="text-xs text-red-900">Revisa los importes. No pueden superar el saldo a favor ni el máximo libre de cada destinatario.</p>}
      <div className="flex justify-end gap-2">
        <button className={boton} disabled={guardando} onClick={cerrar}>Cancelar</button>
        <button className="bg-red-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40" disabled={guardando||errores||total<=0} onClick={()=>void guardar()}>{guardando?"Registrando…":"Traspasar "+euros(total)}</button>
      </div>
    </div>}
  </dialog>;
}

function TablaGestionCuotas({filas,tarifas,ocupado,cambiar,abrir,traspasar}:{filas:Fila[];tarifas:Tarifa[];ocupado:boolean;cambiar:(c:Cuota,t:Tarifa)=>void;abrir:(c:Cuota)=>void;traspasar:(c:Cuota)=>void}){
  return <div className="overflow-auto max-h-[65vh] border border-zinc-200 bg-white">
    <table className="w-full text-xs">
      <thead className="sticky top-0"><tr>{["N.º socio","Apellidos y nombre","Tarifa","Cuota anual","Cobrado","Pendiente","A favor","Forma de pago","Estado"].map((h,i)=><th key={i} className={cab}>{h}</th>)}</tr></thead>
      <tbody>{[...filas].sort((a,b)=>ordenNombre.compare(titulo(a.cuota),titulo(b.cuota))).map(f=>{
        const c=f.cuota;return <tr key={c.IDCuota} className="hover:bg-zinc-50">
          <td className={celda}>{c.NUMCENS}</td>
          <td className={celda}><button type="button" className="text-red-900 hover:underline" onClick={()=>abrir(c)}>{titulo(c)}</button></td>
          <td className={celda}><select aria-label={"Tarifa socio "+c.NUMCENS} value={c.IDTarifa??""} disabled={ocupado} className="max-w-[240px] bg-transparent py-1 text-xs disabled:opacity-50"
            onChange={e=>{const t=tarifas.find(t=>t.IDCuota===e.target.value);if(t)cambiar(c,t);}}>
            <option value="" disabled>Sin tarifa asignada</option>
            {c.IDTarifa&&!tarifas.some(t=>t.IDCuota===c.IDTarifa)&&<option value={c.IDTarifa}>{c.Tarifa||c.IDTarifa}</option>}
            {tarifas.map(t=><option key={t.IDCuota} value={t.IDCuota}>{nombreTarifa(t)} · {euros(cent(t.Importe))}</option>)}
          </select></td>
          <td className={dineroCelda}>{euros(cent(c.ImporteAnual))}</td>
          <td className={dineroCelda+" text-emerald-700"}>{euros(f.cobrado)}</td>
          <td className={dineroCelda+" text-red-900 font-semibold"}>{euros(cent(c.Pendiente))}</td>
          <td className={dineroCelda+" text-emerald-700"}>{cent(c.AFavor)>0?<><span>{euros(cent(c.AFavor))}</span>{c.ID_Familia!=null&&<button type="button" className="ml-2 text-xs underline disabled:opacity-40" disabled={ocupado} onClick={()=>traspasar(c)}>Traspasar</button>}</>:"—"}</td>
          <td className={celda}>{c.Metodo||"—"}{c.NumeroPlazos!=null?" · "+c.NumeroPlazos:""}</td>
          <td className={celda}>{estadoCuota(c)}</td>
        </tr>;
      })}
      {!filas.length&&<tr><td colSpan={9} className="p-5 text-center text-zinc-500">No hay socios activos que coincidan.</td></tr>}
      </tbody>
    </table>
  </div>;
}

function informeGestionCuotas(filas:Fila[]):Informe{
  const fs=[...filas].sort((a,b)=>ordenNombre.compare(titulo(a.cuota),titulo(b.cuota)));
  return {titulo:"Cuotas · "+EJERCICIO,archivo:"cuotas_v2_"+EJERCICIO,
    columnas:["N.º socio","Apellidos y nombre","Tarifa","Cuota anual","Cobrado","Pendiente","A favor","Método","Plazos","Estado"],
    moneda:[3,4,5,6],filas:[...fs.map(f=>({valores:[f.cuota.NUMCENS,titulo(f.cuota),f.cuota.Tarifa||f.cuota.IDTarifa||"",
      aEuros(cent(f.cuota.ImporteAnual)),aEuros(f.cobrado),aEuros(cent(f.cuota.Pendiente)),aEuros(cent(f.cuota.AFavor)),
      f.cuota.Metodo||"",f.cuota.NumeroPlazos??"",estadoCuota(f.cuota)]})),
      {tipo:"total",valores:["","TOTAL · "+fs.length+" socios","",
        aEuros(suma(fs.map(f=>cent(f.cuota.ImporteAnual)))),aEuros(suma(fs.map(f=>f.cobrado))),
        aEuros(suma(fs.map(f=>cent(f.cuota.Pendiente)))),aEuros(suma(fs.map(f=>cent(f.cuota.AFavor)))),"","",""]}]};
}

function informeCuotas(filas:Fila[],esBanco:boolean):Informe{
  const n=esBanco?10:Math.max(1,...filas.map(f=>f.pagos.length));
  const indices=Array.from({length:n},(_,i)=>i);
  const conFavor=filas.some(f=>cent(f.cuota.AFavor)>0);
  const valor=(f:Fila,i:number)=>esBanco?f.plazos[i]||0:f.pagos[i]?.importe||0;
  const otros=(f:Fila)=>f.cobrado-suma(indices.map(i=>valor(f,i)));
  const columnas=["N.º socio","Apellidos y nombre","Plazos","Cuota","Gastos",
    ...indices.map(i=>esBanco?"P"+(i+1):"Pago "+(i+1)),
    "Otros pagos / ajustes","Cobrado",...(conFavor?["A favor"]:[]),"Pendiente"];
  const totales=(fs:Fila[],label:string):FilaInforme=>({
    tipo:"total",valores:["",label+" ("+fs.length+")","",
      aEuros(suma(fs.map(f=>cent(f.cuota.ImporteAnual)))),
      aEuros(suma(fs.map(f=>f.gastos))),
      ...indices.map(i=>aEuros(suma(fs.map(f=>valor(f,i))))),
      aEuros(suma(fs.map(otros))),aEuros(suma(fs.map(f=>f.cobrado))),
      ...(conFavor?[aEuros(suma(fs.map(f=>cent(f.cuota.AFavor))))]:[]),
      aEuros(suma(fs.map(f=>cent(f.cuota.Pendiente))))]});
  const registros:FilaInforme[]=[];
  for(const g of agrupar(filas,esBanco)){
    const c=g.filas[0].cuota;
    if(g.filas.length>1||(esBanco&&(c.IDPagadorExterno!=null||(c.NUMCENS_Pagador!=null&&c.NUMCENS_Pagador!==c.NUMCENS)))){
      registros.push({tipo:"grupo",valores:[g.nombre+" · "+g.filas.length+" socio(s)"]});
    }
    for(const f of g.filas){
      const c=f.cuota;
      registros.push({valores:[c.NUMCENS,titulo(c),c.NumeroPlazos??"",
        aEuros(cent(c.ImporteAnual)),aEuros(f.gastos),
        ...indices.map(i=>aEuros(valor(f,i))),aEuros(otros(f)),aEuros(f.cobrado),
        ...(conFavor?[aEuros(cent(c.AFavor))]:[]),aEuros(cent(c.Pendiente))]});
    }
    if(g.filas.length>1)registros.push(totales(g.filas,"Subtotal visible"));
  }
  registros.push(totales(filas,"TOTAL VISIBLE"));
  return {titulo:"Contabilidad V2 · "+(esBanco?"Banco":"Caja")+" · "+EJERCICIO,
    archivo:"contabilidad_v2_"+(esBanco?"banco":"caja")+"_"+EJERCICIO,
    columnas,moneda:columnas.map((_,i)=>i).filter(i=>i>=3),filas:registros};
}

function informeResumen(filas:Fila[],cobradoNoActivos:number):Informe{
  function valores(nombre:string,fs:Fila[]):CeldaInforme[]{
    return [nombre,fs.length,
      aEuros(suma(fs.map(f=>cent(f.cuota.ImporteAnual)))),aEuros(suma(fs.map(f=>f.gastos))),
      aEuros(suma(fs.map(f=>f.cobrado))),aEuros(suma(fs.map(f=>cent(f.cuota.Pendiente)))),
      aEuros(suma(fs.map(f=>cent(f.cuota.AFavor))))];
  }
  const grupos=[{nombre:"Banco",filas:filas.filter(f=>banco(f.cuota))},
    {nombre:"Caja",filas:filas.filter(f=>caja(f.cuota))},
    {nombre:"Otros",filas:filas.filter(f=>!banco(f.cuota)&&!caja(f.cuota))}];
  return {titulo:"Contabilidad V2 · Resumen del ejercicio · "+EJERCICIO,archivo:"contabilidad_v2_resumen_"+EJERCICIO,
    columnas:["Forma de pago","Socios activos","Cuota anual","Gastos añadidos","Cobrado","Pendiente","A favor"],
    moneda:[2,3,4,5,6],filas:[...grupos.filter(g=>g.filas.length).map(g=>({valores:valores(g.nombre,g.filas)})),
      {tipo:"total",valores:valores("TOTAL ACTIVOS",filas)},
      {valores:["Cobrado socios no activos","","","",aEuros(cobradoNoActivos),"",""]},
      {tipo:"total",valores:["TOTAL COBRADO EJERCICIO","","","",aEuros(suma(filas.map(f=>f.cobrado))+cobradoNoActivos),"",""]}]};
}

function informeRemesas(remesas:Remesa[]):Informe{
  return {titulo:"Contabilidad V2 · Listado de remesas · "+EJERCICIO,
    archivo:"contabilidad_v2_listado_remesas_"+EJERCICIO,
    columnas:["Remesa","Plazo","Fecha","Vencimiento","Estado","Recibos","Líneas","Importe","Devueltos","Gastos registrados","Gastos incluidos"],
    moneda:[7,9,10],filas:remesas.map(r=>({valores:[
      numRemesa(r),r.NumeroPlazo??"Extra",fecha(r.FechaRemesa),fecha(r.FechaVencimiento),
      r.BorradorRecobro&&r.Estado==="GENERADA"?"BORRADOR":r.Estado,r.Recibos,r.Lineas,
      aEuros(cent(r.Total)),r.Devueltos,aEuros(cent(r.GastosRegistrados)),aEuros(cent(r.GastosIncluidos))]}))};
}

function informeHistorial(c:Cuota,ms:Movimiento[],visibles:FilaHistorial[]):Informe{
  const f=filaCuota(c,ms);
  return {titulo:"Socio "+c.NUMCENS+" · "+titulo(c)+" · "+EJERCICIO,
    archivo:"historial_socio_"+c.NUMCENS+"_"+EJERCICIO,
    columnas:["Fecha","Movimiento","Método / remesa","Importe"],moneda:[3],
    filas:[...visibles.map(x=>({valores:[fecha(x.fecha),x.label,x.metodo,aEuros(Math.abs(x.importe))]})),
      ...[["Cuota anual",cent(c.ImporteAnual)],["Gastos añadidos",f.gastos],["Cobrado neto",f.cobrado],
        ["Pendiente",cent(c.Pendiente)],["A favor",cent(c.AFavor)]].map(([label,v])=>({tipo:"total" as const,valores:["",String(label),"",aEuros(Number(v))]}))]};
}

async function descargarInforme(informe:Informe){
  try{
    const XLSX=await import("xlsx-js-style");
    const {columnas,filas,moneda}=informe;
    const hoja=XLSX.utils.aoa_to_sheet([columnas,...filas.map(f=>f.valores)]);
    hoja["!cols"]=columnas.map((h,col)=>{
      const ancho=Math.max(h.length,...filas.filter(f=>f.tipo!=="grupo").map(f=>String(f.valores[col]??"").length));
      return {wch:moneda.includes(col)?Math.max(12,Math.min(ancho+2,18)):Math.min(Math.max(8,ancho+2),48)};
    });
    hoja["!merges"]=filas.flatMap((f,i)=>f.tipo==="grupo"?
      [{s:{r:i+1,c:0},e:{r:i+1,c:columnas.length-1}}]:[]);
    for(let i=0;i<=filas.length;i++){
      const tipo=i===0?"cabecera":filas[i-1].tipo;
      for(let j=0;j<columnas.length;j++){
        const direccion=XLSX.utils.encode_cell({r:i,c:j});
        const cell=hoja[direccion];
        if(!cell)continue;
        if(i>0&&moneda.includes(j)&&typeof cell.v==="number") cell.z='#,##0.00 "€";[Red]-#,##0.00 "€"';
        if(i===0||tipo==="total"||tipo==="grupo")cell.s={
          font:{bold:true,color:{rgb:i===0?"FFFFFF":"27272A"}},
          fill:{patternType:"solid",fgColor:{rgb:i===0?"7F1D1D":tipo==="grupo"?"FDE8E8":"F4F4F5"}},
          alignment:{vertical:"center",wrapText:true}};
      }
    }
    const libro=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro,hoja,"Contabilidad");
    XLSX.writeFile(libro,informe.archivo+".xlsx");
  }catch(e){window.alert(e instanceof Error?e.message:"No se ha podido exportar el informe.");}
}

function VistaInforme({informe,cerrar}:{informe:Informe;cerrar:()=>void}){
  const dialogo=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const d=dialogo.current;d?.showModal();
    return()=>{if(d?.open)d.close();};
  },[]);
  return createPortal(<dialog id="v2-informe-impresion" ref={dialogo} onCancel={e=>{e.preventDefault();cerrar();}} className="fixed inset-0 m-auto max-h-[92vh] w-[96vw] max-w-[1500px] overflow-auto border-0 bg-white p-3 text-zinc-900 shadow-xl backdrop:bg-black/40">
    <style>{`
      @page {size:A4 landscape;margin:8mm;}
      @media print {
        body > :not(#v2-informe-impresion){display:none!important;}
        html,body{height:auto!important;overflow:visible!important;background:white!important;}
        #v2-informe-impresion{position:static!important;inset:auto!important;margin:0!important;padding:0!important;width:100%!important;max-width:none!important;height:auto!important;max-height:none!important;overflow:visible!important;box-shadow:none!important;border:0!important;}
        #v2-informe-impresion::backdrop{display:none!important;}
        #v2-informe-impresion .no-imprimir{display:none!important;}
        #v2-informe-impresion .tabla-informe{max-height:none!important;overflow:visible!important;}
        #v2-informe-impresion table{width:100%;border-collapse:collapse;}
        #v2-informe-impresion thead{display:table-header-group;}
        #v2-informe-impresion tr{break-inside:avoid;page-break-inside:avoid;}
        #v2-informe-impresion th,#v2-informe-impresion td{padding:2px 3px!important;font-size:8pt!important;white-space:normal!important;}
        #v2-informe-impresion td.importe-informe{white-space:nowrap!important;}
      }
    `}</style>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-base font-bold text-red-900">{informe.titulo}</h2>
      <div className="no-imprimir flex gap-2"><PrintButton/><button className={boton} onClick={()=>void descargarInforme(informe)}>Excel</button><button className={boton} onClick={cerrar}>Cerrar</button></div>
    </div>
    <div className="tabla-informe overflow-auto border border-zinc-200">
      <table className="w-full text-xs"><thead><tr>{informe.columnas.map((h,i)=><th key={i} className={cab}>{h}</th>)}</tr></thead>
      <tbody>{informe.filas.map((f,i)=><tr key={i} className={f.tipo==="grupo"?"bg-red-50 font-semibold":f.tipo==="total"?"bg-zinc-100 font-semibold":""}>
        {f.tipo==="grupo"?<td className={celda} colSpan={informe.columnas.length}>{f.valores[0]}</td>:
          informe.columnas.map((_,j)=>{const v=f.valores[j]??"";const importe=informe.moneda.includes(j)&&typeof v==="number";
            return <td key={j} className={importe?dineroCelda+" importe-informe":celda}>{importe?euros(Math.round(Number(v)*100)):v}</td>;})}
      </tr>)}</tbody></table>
    </div>
  </dialog>,document.body);
}

export default function ContabilidadV2Page() {
  const [datos,setDatos]=useState<Datos|null>(null);
  const [cargando,setCargando]=useState(true);
  const [error,setError]=useState("");
  const [tab,setTab]=useState<Pestana>("resumen");
  const [busqueda,setBusqueda]=useState("");
  const [filtro,setFiltro]=useState<Filtro>("todos");
  const [socio,setSocio]=useState<Id|null>(null);
  const [pago,setPago]=useState<Pago|null>(null);
  const [traspaso,setTraspaso]=useState<Cuota|null>(null);
  const [ocupado,setOcupado]=useState(false);
  const [aviso,setAviso]=useState("");
  const [remesaActiva,setRemesaActiva]=useState<Id|null>(null);
  const [exportar,setExportar]=useState<Id|null>(null);
  const [informe,setInforme]=useState<Informe|null>(null);
  const seq=useRef(0);
  const enlaceFichaAplicado=useRef(false);
  const [origenFicha,setOrigenFicha]=useState<number|null>(null);

  const cargar=useCallback(async()=>{
    const version=++seq.current;
    setCargando(true);setError("");setDatos(null);setSocio(null);
    try {
      const {data,error:err}=await (supabase as any).rpc("contabilidad_v2_consulta",{p_ejercicio:EJERCICIO});
      if(version!==seq.current)return;
      if(err)throw new Error(err.message);
      if(!data || !Array.isArray(data.cuotas) || !Array.isArray(data.movimientos) || !Array.isArray(data.remesas) || !Array.isArray(data.recibos)||!Array.isArray(data.tarifas))throw new Error("Ejecuta primero el SQL de gestión de cuotas V2.");
      setDatos(data as Datos);
      if(!enlaceFichaAplicado.current){
        enlaceFichaAplicado.current=true;
        const tabInicial=new URLSearchParams(window.location.search).get("tab");
        if(tabInicial==="cuotas"||tabInicial==="remesas")setTab(tabInicial);
        const valor=new URLSearchParams(window.location.search).get("socio");
        const num=Number(valor);
        if(valor&&/^\d+$/.test(valor)&&Number.isSafeInteger(num)&&num>0){
          setOrigenFicha(num);
          setBusqueda(String(num));
          const coincidencias=(data.cuotas as Cuota[]).filter(c=>Number(c.NUMCENS)===num);
          if(coincidencias.length===1){
            const c=coincidencias[0];
            setTab(banco(c)?"banco":caja(c)?"caja":"resumen");
            setSocio(c.IDCuota);
          }
        }
      }
    } catch(e) {
      if(version===seq.current)setError(e instanceof Error?e.message:"No se ha podido cargar Contabilidad V2.");
    } finally {if(version===seq.current)setCargando(false);}
  },[]);
  useEffect(()=>{void cargar();return()=>{seq.current++;};},[cargar]);
  const porSocio=useMemo(()=>{
    const map=new Map<Id,Movimiento[]>();
    for(const m of datos?.movimientos||[]){const ms=map.get(m.IDCuota);if(ms)ms.push(m);else map.set(m.IDCuota,[m]);}
    return map;
  },[datos]);
  // Solo activos en todos los listados y totales operativos.
  // No filtrar datos.cuotas ni datos.movimientos: también contienen el historial.
  const filasHistoricas=useMemo(()=>(datos?.cuotas||[]).map(c=>filaCuota(c,porSocio.get(c.IDCuota)||[])),[datos,porSocio]);
  const filas=useMemo(()=>filasHistoricas.filter(f=>esSocioActivo(f.cuota)),[filasHistoricas]);
  // Las bajas no cuentan como cuotas operativas, pero conservan sus cobros netos.
  const cobradoActivos=suma(filas.map(f=>f.cobrado));
  const cobradoEjercicio=suma(filasHistoricas.map(f=>f.cobrado));
  const cobradoNoActivos=cobradoEjercicio-cobradoActivos;
  const filtradas=filas.filter(f=>{
    const c=f.cuota;
    if(tab==="banco"&&!banco(c))return false;
    if(tab==="caja"&&!caja(c))return false;
    if(filtro==="pendientes"&&cent(c.Pendiente)<=0)return false;
    if(filtro==="saldados"&&(cent(c.Pendiente)>0||cent(c.AFavor)>0))return false;
    if(filtro==="favor"&&cent(c.AFavor)<=0)return false;
    return normalizar([c.NUMCENS,titulo(c),c.Familia,c.Pagador,c.NUMCENS_Pagador,c.Tarifa].join(" ")).includes(normalizar(busqueda));
  });
  const remesaSeleccionada=tab==="remesas"?datos?.remesas.find(r=>r.IDRemesa===remesaActiva):undefined;
  const informeActual=()=>tab==="resumen"?informeResumen(filas,cobradoNoActivos):
    tab==="remesas"?informeRemesas(datos?.remesas||[]):tab==="cuotas"?informeGestionCuotas(filtradas):informeCuotas(filtradas,tab==="banco");
  const seleccionado=datos?.cuotas.find(c=>c.IDCuota===socio);
  const activos=useMemo(()=>{
    const inversos=new Set((datos?.movimientos||[]).filter(m=>m.IDMovimientoOriginal!=null).map(m=>m.IDMovimientoOriginal));
    const ops=new Map<string,Movimiento[]>();
    for(const m of datos?.movimientos||[]){if(m.Operacion){const grupo=ops.get(m.Operacion);if(grupo)grupo.push(m);else ops.set(m.Operacion,[m]);}}
    return new Set([...ops.entries()].filter(([,ms])=>ms.length>0&&ms.every(m=>esManual(m)&&cent(m.Importe)<0&&!inversos.has(m.IDMovimiento))).map(([op])=>op));
  },[datos]);

  const traspasosActivos=useMemo(()=>{
    const ms=datos?.movimientos||[];
    const inversos=new Set(ms.filter(m=>m.IDMovimientoOriginal!=null).map(m=>m.IDMovimientoOriginal));
    const ops=new Map<string,Movimiento[]>();
    for(const m of ms)if(m.Operacion){const grupo=ops.get(m.Operacion)||[];grupo.push(m);ops.set(m.Operacion,grupo);}
    return new Set([...ops.entries()].filter(([,grupo])=>grupo.length>=2&&grupo.every(m=>esTraspaso(m)&&!inversos.has(m.IDMovimiento))&&suma(grupo.map(m=>cent(m.Importe)))===0).map(([op])=>op));
  },[datos]);
  function abrirTraspaso(c:Cuota){
    if(ocupado||cent(c.AFavor)<=0||c.ID_Familia==null)return;
    setAviso("");setSocio(null);setTraspaso(c);
  }
  async function anularTraspaso(op:string){
    if(ocupado||!traspasosActivos.has(op))return;
    const motivo=window.prompt("¿Anular este traspaso familiar completo? Se devolverá el saldo a su distribución anterior, sin anular pagos bancarios ni en efectivo.","Anulación de traspaso");
    if(motivo===null)return;
    setOcupado(true);setAviso("");
    try{
      const {error:err}=await (supabase as any).rpc("contabilidad_v2_anular_traspaso",{
        p_ejercicio:EJERCICIO,p_operacion:op,p_anulacion:crypto.randomUUID(),p_motivo:motivo
      });
      if(err)throw new Error(err.message);
      await cargar();setAviso("Traspaso anulado. Se conservan ambos movimientos en el historial.");
    }catch(e){window.alert(e instanceof Error?e.message:"No se ha podido anular el traspaso.");}
    finally{setOcupado(false);}
  }
  async function cambiarTarifa(c:Cuota,t:Tarifa){
    if(ocupado||t.IDCuota===c.IDTarifa)return;
    const saldo=cent(c.SaldoNeto)+cent(t.Importe)-cent(c.ImporteAnual);
    if(!window.confirm("Cambiar tarifa de "+titulo(c)+" de "+euros(cent(c.ImporteAnual))+" a "+nombreTarifa(t)+" · "+euros(cent(t.Importe))+"?\n"+
      (saldo<0?"Saldo a favor resultante: "+euros(-saldo):"Pendiente resultante: "+euros(saldo))+"\nSe conservan los cobros. Si hay una remesa incompatible, retira o ajusta antes la línea de este socio desde Editar importes."))return;
    setOcupado(true);setAviso("");
    try{
      const {data,error:err}=await (supabase as any).rpc("contabilidad_v2_cambiar_cuota",{
        p_ejercicio:EJERCICIO,p_id_cuota:c.IDCuota,p_id_tarifa:t.IDCuota,
        p_tarifa_anterior:c.IDTarifa,p_importe_anterior:c.ImporteAnual,p_importe_tarifa_esperado:t.Importe
      });
      if(err)throw new Error(err.message);
      await cargar();
      setAviso("Tarifa actualizada. Los cobros se conservan."+(cent(data?.reserva)>0?" Tiene "+euros(cent(data.reserva))+" en remesa: revisa sus importes antes de enviarla.":""));
    }catch(e){window.alert(e instanceof Error?e.message:"No se ha podido cambiar la tarifa.");}
    finally{setOcupado(false);}
  }
  function abrirPago(cs:Cuota[]) {
    setAviso("");setSocio(null);setPago({cuotas:cs});
  }
  function editar(op:string){
    if(!datos||!activos.has(op))return;
    const ms=datos.movimientos.filter(m=>m.Operacion===op);
    const montos:Record<number,number>={};
    for(const m of ms)montos[m.IDCuota]=(montos[m.IDCuota]||0)-cent(m.Importe);
    const primer=ms[0];
    const cs=datos.cuotas.filter(c=>montos[c.IDCuota]!=null);
    if(!primer||!cs.length)return;
    setSocio(null);setAviso("");setPago({cuotas:cs,operacionOriginal:op,montos,fecha:primer.Fecha,metodo:primer.Metodo||"EFECTIVO",observaciones:primer.Observaciones||""});
  }
  async function anular(op:string){
    if(ocupado||!datos||!activos.has(op))return;
    const ms=datos.movimientos.filter(m=>m.Operacion===op);
    const total=-suma(ms.map(m=>cent(m.Importe)));
    const socios=new Set(ms.map(m=>m.IDCuota)).size;
    const motivo=window.prompt("¿Anular el pago completo de "+euros(total)+" aplicado a "+socios+" socio(s)? Solo en V2. Introduce el motivo:","Anulación de pago manual");
    if(motivo===null)return;
    setOcupado(true);setAviso("");
    try{
      const {error:err}=await (supabase as any).rpc("contabilidad_v2_anular_pago",{p_ejercicio:EJERCICIO,p_operacion:op,p_anulacion:crypto.randomUUID(),p_motivo:motivo});
      if(err)throw new Error(err.message);
      setAviso("Pago anulado correctamente. Se conserva su historial.");
      await cargar();
    }catch(e){window.alert(e instanceof Error?e.message:"No se ha podido anular el pago.");}
    finally{setOcupado(false);}
  }
  const tabs:{id:Pestana;label:string}[]=[{id:"resumen",label:"Resumen"},{id:"banco",label:"Banco"},{id:"caja",label:"Caja"},{id:"cuotas",label:"Cuotas"},{id:"remesas",label:"Remesas"}];
  return <div className="flex min-h-screen"><Sidebar/><main className="flex-1 min-h-screen min-w-0 bg-zinc-100 p-4 text-zinc-900 md:p-6">
    <div className="mx-auto max-w-[1900px] space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>{origenFicha!==null&&<a href={"/socios/"+origenFicha+"/cuotas"} className="mb-1 inline-block text-xs font-medium text-red-900 underline">← Volver a cuotas del socio {origenFicha}</a>}<h1 className="text-2xl font-bold text-red-900">Contabilidad V2</h1><p className="mt-1 text-sm text-zinc-600">Ejercicio {EJERCICIO} · Contabilidad en paralelo</p></div>
        <div className="flex flex-wrap items-center gap-2">
          {remesaSeleccionada?<>
            <span className="text-xs font-medium text-zinc-600">Remesa {numRemesa(remesaSeleccionada)}</span>
            <button type="button" className={boton} disabled={cargando||ocupado||!remesaSeleccionada.Recibos} onClick={()=>setExportar(remesaSeleccionada.IDRemesa)}>Imprimir / Excel</button>
          </>:<>
            <button type="button" className={boton} disabled={!datos||cargando||ocupado} onClick={()=>setInforme(informeActual())}>Imprimir</button>
            <button type="button" className={boton} disabled={!datos||cargando||ocupado} onClick={()=>void descargarInforme(informeActual())}>Excel</button>
          </>}
          <button className={boton} onClick={()=>void cargar()} disabled={cargando||ocupado}>{cargando?"Cargando…":"Actualizar"}</button>
        </div>
      </header>
      <nav className="flex flex-wrap gap-1 border-b border-zinc-300" aria-label="Secciones de contabilidad">
        {tabs.map(t=><button key={t.id} type="button" aria-current={tab===t.id?"page":undefined} onClick={()=>{setTab(t.id);setBusqueda("");setFiltro("todos");}} className={"px-5 py-3 text-sm font-semibold "+(tab===t.id?"bg-red-900 text-white":"bg-white text-zinc-700 hover:bg-zinc-200")}>{t.label}</button>)}
      </nav>
      {cargando&&<div className="border border-zinc-200 bg-white p-8 text-center text-zinc-500">Cargando cuotas, movimientos y remesas…</div>}
      {error&&<div role="alert" className="border border-red-200 bg-red-50 p-4 text-sm text-red-900"><strong>No se ha podido abrir Contabilidad V2.</strong><p className="mt-1">{error}</p></div>}
      {aviso&&<div role="status" className="border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{aviso}</div>}
      {datos&&!cargando&&!error&&<>
        {tab==="resumen"&&<>
          <Totales filas={filas} cobradoEjercicio={cobradoEjercicio}/>
          <div className="overflow-x-auto border border-zinc-200 bg-white">
            <table className="w-full text-sm"><thead><tr>{["Forma de pago","Socios activos","Cuota anual","Gastos añadidos","Cobrado","Pendiente","A favor"].map(t=><th key={t} className={cab}>{t}</th>)}</tr></thead>
              <tbody>{[{nombre:"Banco",filas:filas.filter(f=>banco(f.cuota)),destino:"banco" as Pestana},{nombre:"Caja",filas:filas.filter(f=>caja(f.cuota)),destino:"caja" as Pestana},{nombre:"Otros",filas:filas.filter(f=>!banco(f.cuota)&&!caja(f.cuota)),destino:null}].filter(g=>g.filas.length).map(g=><tr key={g.nombre}>
                <td className={celda}>{g.destino?<button className="font-semibold text-red-900 hover:underline" onClick={()=>setTab(g.destino!)}>{g.nombre}</button>:g.nombre}</td>
                <td className={dineroCelda}>{g.filas.length}</td>
                {[suma(g.filas.map(f=>cent(f.cuota.ImporteAnual))),suma(g.filas.map(f=>f.gastos)),suma(g.filas.map(f=>f.cobrado)),suma(g.filas.map(f=>cent(f.cuota.Pendiente))),suma(g.filas.map(f=>cent(f.cuota.AFavor)))].map((importe,i)=><td key={i} className={dineroCelda}>{euros(importe)}</td>)}
              </tr>)}</tbody>
              <tfoot>
                <tr className="bg-zinc-100 font-semibold">
                  <td className={celda}>Total activos</td><td className={dineroCelda}>{filas.length}</td>
                  {[suma(filas.map(f=>cent(f.cuota.ImporteAnual))),suma(filas.map(f=>f.gastos)),cobradoActivos,suma(filas.map(f=>cent(f.cuota.Pendiente))),suma(filas.map(f=>cent(f.cuota.AFavor)))].map((importe,i)=><td key={i} className={dineroCelda}>{euros(importe)}</td>)}
                </tr>
                <tr>
                  <td className={celda}>Cobrado socios no activos</td>
                  <td className={dineroCelda}>—</td><td className={dineroCelda}>—</td><td className={dineroCelda}>—</td>
                  <td className={dineroCelda+" text-emerald-700"}>{euros(cobradoNoActivos)}</td>
                  <td className={dineroCelda}>—</td><td className={dineroCelda}>—</td>
                </tr>
                <tr className="bg-emerald-50 font-semibold">
                  <td className={celda} colSpan={4}>Total cobrado ejercicio</td>
                  <td className={dineroCelda+" text-emerald-700"}>{euros(cobradoEjercicio)}</td>
                  <td className={dineroCelda}>—</td><td className={dineroCelda}>—</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="border border-zinc-200 bg-white p-3 text-xs text-zinc-600">Cuotas, gastos añadidos y saldos de socios activos. Cobrado neto total: incluye el histórico de los socios de baja. Se conservan {datos.movimientos.length.toLocaleString("es-ES")} movimientos y {datos.remesas.length} remesas.</div>
        </>}
        {(tab==="banco"||tab==="caja")&&<>
          <Totales filas={filtradas}/>
          <div className="flex flex-wrap items-center gap-3">
            <input aria-label="Buscar socios" className={campo+" w-full sm:w-80"} placeholder="Buscar nombre, socio, familia o pagador…" value={busqueda} onChange={e=>setBusqueda(e.target.value)}/>
            <select aria-label="Filtrar por saldo" className={campo} value={filtro} onChange={e=>setFiltro(e.target.value as Filtro)}>
              <option value="todos">Todos los socios activos</option><option value="pendientes">Con saldo pendiente</option><option value="saldados">Saldo cero</option><option value="favor">Con saldo a favor</option>
            </select>
            <span className="text-sm text-zinc-500">{filtradas.length} socios visibles</span>
          </div>
          <p className="text-xs text-zinc-600">{tab==="banco"?"P1–P10: cobros netos por plazo. Otros pagos / ajustes: cobros fuera de los plazos y traspasos.":"Pagos manuales por orden de fecha. Otros pagos / ajustes: cobros de otros métodos y traspasos."} Pulsa el nombre para ver el historial.</p>
          <TablaCuotas filas={filtradas} esBanco={tab==="banco"} abrir={c=>setSocio(c.IDCuota)} pagar={abrirPago}/>
        </>}
        {tab==="cuotas"&&<>
          <Totales filas={filtradas}/>
          <div className="flex flex-wrap items-center gap-3">
            <input aria-label="Buscar socios o tarifas" className={campo+" w-full sm:w-80"} placeholder="Buscar nombre, socio o tarifa…" value={busqueda} onChange={e=>setBusqueda(e.target.value)}/>
            <select aria-label="Filtrar por saldo" className={campo} value={filtro} onChange={e=>setFiltro(e.target.value as Filtro)}>
              <option value="todos">Todos los socios activos</option><option value="pendientes">Con saldo pendiente</option><option value="saldados">Saldo cero</option><option value="favor">Con saldo a favor</option>
            </select>
            <span className="text-sm text-zinc-500">{filtradas.length} socios visibles</span>
            <a href="/configuracion" className={boton}>Configurar tarifas</a>
          </div>
          <TablaGestionCuotas filas={filtradas} tarifas={datos.tarifas} ocupado={ocupado} cambiar={(c,t)=>void cambiarTarifa(c,t)} abrir={c=>setSocio(c.IDCuota)} traspasar={abrirTraspaso}/>
        </>}
        {tab==="remesas"&&<Remesas datos={datos} id={remesaActiva} setId={setRemesaActiva} actualizar={(mensaje,id)=>{setAviso(mensaje);setRemesaActiva(id);void cargar();}}/>}
        {exportar!=null&&<VistaExportacion id={exportar} cerrar={()=>setExportar(null)}/>}
        {informe&&<VistaInforme informe={informe} cerrar={()=>setInforme(null)}/>}
        {seleccionado&&<Historial cuota={seleccionado} movimientos={porSocio.get(seleccionado.IDCuota)||[]} activos={activos} traspasosActivos={traspasosActivos} cerrar={()=>setSocio(null)} pagar={()=>abrirPago([seleccionado])} editar={editar} anular={op=>void anular(op)} traspasar={()=>abrirTraspaso(seleccionado)} anularTraspaso={op=>void anularTraspaso(op)} ocupado={ocupado}/>}
        {traspaso&&<TraspasoFamiliarModal cuota={traspaso} cerrar={()=>setTraspaso(null)} guardado={()=>{setTraspaso(null);void cargar();setAviso("Saldo traspasado entre los miembros de la familia. No se ha registrado ningún ingreso nuevo.");}}/>}
        {pago&&<PagoModal pago={pago} cerrar={()=>setPago(null)} guardado={()=>{setAviso(pago.operacionOriginal?"Pago editado correctamente.":"Pago registrado correctamente.");setPago(null);void cargar();}}/>}
      </>}
    </div>
  </main></div>;
}
