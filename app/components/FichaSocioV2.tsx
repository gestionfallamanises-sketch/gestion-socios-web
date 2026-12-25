"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { createBrowserClient } from "@supabase/ssr";
import { totalesFamiliaV2 } from "@/lib/presentacionV2";
import TotalesFamiliaV2 from "@/app/components/TotalesFamiliaV2";
import EdicionFichaSocio from "@/app/components/EdicionFichaSocio";

const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
const EJERCICIO = 2027; // Solo el ejercicio migrado. No mezclar con contabilidad anterior.
type Id = number;
type Importe = number | string | null;
type Cuota = {
  IDCuota: Id; NUMCENS: Id; Ejercicio: number; Metodo: string | null; NumeroPlazos: number | null; IDTarifa:string|null; Tarifa:string|null;
  ImporteAnual: Importe; PagadoCuotaNeto: Importe; PendienteCuota: Importe;
  GastosPendientes: Importe; GastosAnadidos: Importe; CobradoNeto: Importe;
  SaldoNeto: Importe; Pendiente: Importe; AFavor: Importe;
};
type Movimiento = {
  IDMovimiento: Id; IDCuota: Id; Operacion: string | null; Fecha: string;
  Tipo: string; Componente: string; Importe: Importe; Metodo: string | null;
  Concepto: string | null; Observaciones: string | null; Origen: string | null;
  IDMovimientoOriginal: Id | null; Redistribuido: boolean;
  IDRecibo: Id | null; IDRemesa: Id | null; IDRemesaAnterior: Id | null;
  NumeroPlazo: number | null; TipoRemesa: string | null; EtiquetaPlazo?: string | null;
};

type RemesaPendiente = {
  IDCuota:Id; IDRemesa:Id; IDRemesaAnterior:Id|null; NumeroPlazo:number|null; EtiquetaPlazo?:string|null;
  FechaVencimiento:string|null; Estado:"GENERADA"|"ENVIADA";
  ImporteCuota:Importe; ImporteGastos:Importe; Importe:Importe;
};
type Miembro = { NUMCENS:Id; Nombre:string|null; Apellidos:string|null; Estado:string|null };
type Datos = { ejercicio:number; familia:Id|null; nombreFamilia:string|null; miembros:Miembro[];
  cuotas:Cuota[]; movimientos:Movimiento[]; remesasPendientes:RemesaPendiente[] };
type Contexto = { numcens: number; datos: Datos | null; cargando: boolean; error: string; actualizar: () => void };
const Ctx = createContext<Contexto | null>(null);
const formato = new Intl.NumberFormat("es-ES", {style:"currency", currency:"EUR"});
const cent = (v: Importe | undefined) => Math.round(Number(v ?? 0)*100);
const euros = (v: number) => formato.format(v/100);
const suma = (v:number[])=>v.reduce((a,b)=>a+b,0);
const normalizar = (v:unknown)=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const fecha = (v:string|null)=>v?v.slice(0,10).split("-").reverse().join("/"):"—";
const esManual = (m:Movimiento)=>m.Tipo==="COBRO" && m.IDRecibo===null && !!m.Operacion &&
  (m.Origen?.startsWith("MANUAL:") || m.Origen?.startsWith("V2:MANUAL:"));
const boton="border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-40";
const cab="border-b border-r border-zinc-300 bg-zinc-100 px-2 py-1.5 text-left text-xs font-semibold whitespace-nowrap";
const celda="border-b border-r border-zinc-200 px-2 py-1 leading-4 align-middle";
const cantidadCelda=celda+" text-right tabular-nums whitespace-nowrap";

function useDatosFichaV2(numcens:number|null,idFamilia:number|null,historial:boolean) {
  const [datos,setDatos]=useState<Datos|null>(null);
  const [cargando,setCargando]=useState(true);
  const [error,setError]=useState("");
  const seq=useRef(0);
  const actualizar=useCallback(async()=>{
    const version=++seq.current;
    setDatos(null);setCargando(true);setError("");
    try{
      const {data,error:err}=idFamilia===null
        ?await (supabase as any).rpc("contabilidad_v2_ficha_socio",{p_numcens:numcens,p_ejercicio:EJERCICIO,p_historial:historial})
        :await (supabase as any).rpc("contabilidad_v2_ficha_familia",{p_familia:idFamilia,p_ejercicio:EJERCICIO});
      if(version!==seq.current)return;
      if(err)throw new Error(err.message);
      if(!data||Number(data.ejercicio)!==EJERCICIO||!Array.isArray(data.cuotas)||
        !Array.isArray(data.movimientos)||!Array.isArray(data.miembros)||!Array.isArray(data.remesasPendientes))
        throw new Error("Actualiza primero el SQL de fichas V2 con remesas pendientes.");
      if(idFamilia!==null&&Number(data.familia)!==idFamilia)throw new Error("Respuesta de familia no válida.");
      setDatos(data as Datos);
    }catch(e){if(version===seq.current)setError(e instanceof Error?e.message:"No se ha podido consultar V2.");}
    finally{if(version===seq.current)setCargando(false);}
  },[numcens,idFamilia,historial]);
  useEffect(()=>{
    void actualizar();
    const alVolver=()=>{if(document.visibilityState==="visible")void actualizar();};
    document.addEventListener("visibilitychange",alVolver);
    return()=>{seq.current++;document.removeEventListener("visibilitychange",alVolver);};
  },[actualizar]);
  return {datos,cargando,error,actualizar:()=>void actualizar()};
}
export function FichaSocioV2Provider({numcens,historial=false,children}:{numcens:number;historial?:boolean;children:ReactNode}){
  const consulta=useDatosFichaV2(numcens,null,historial);
  return <Ctx.Provider value={{numcens,...consulta}}>{children}</Ctx.Provider>;
}
function useFicha() {
  const ctx=useContext(Ctx);
  if(!ctx)throw new Error("Falta FichaSocioV2Provider");
  return ctx;
}
function cuotaDe(ctx:Contexto,numcens=ctx.numcens) {
  const cuotas=ctx.datos?.cuotas.filter(c=>Number(c.NUMCENS)===Number(numcens))||[];
  return cuotas.length===1?cuotas[0]:undefined;
}
function estado(c:Cuota) {
  return cent(c.Pendiente)>0?(cent(c.CobradoNeto)>0?"Parcial":"Pendiente"):cent(c.AFavor)>0?"A favor":"Pagada";
}
function Aviso({ctx}:{ctx:Contexto}) {
  if(ctx.cargando)return <p className="p-3 text-xs text-zinc-500">Consultando Contabilidad V2…</p>;
  if(ctx.error)return <div role="alert" className="border border-red-200 bg-red-50 p-3 text-xs text-red-900">No se ha podido consultar V2: {ctx.error}. <button type="button" className="ml-1 underline" onClick={ctx.actualizar}>Reintentar</button></div>;
  if(!cuotaDe(ctx))return <p className="p-3 text-sm text-zinc-600">{(ctx.datos?.cuotas.filter(c=>Number(c.NUMCENS)===ctx.numcens).length||0)>1?"Hay varias cuotas V2 para este socio. Revisa Contabilidad V2.":"Este socio no tiene cuota en V2 para el ejercicio "+EJERCICIO+"."}</p>;
  return null;
}
export function ImporteFamiliaV2({numcens,activo}:{numcens:number;activo:boolean}){
  const c=cuotaDe(useFicha(),numcens);
  return <>{activo&&c?euros(cent(c.ImporteAnual)):"—"}</>;
}
export function EstadoFamiliaV2({numcens,activo}:{numcens:number;activo:boolean}){
  const ctx=useFicha();const c=cuotaDe(ctx,numcens);
  if(!activo)return <>Baja</>;
  if(!c)return <>{ctx.cargando||ctx.error?"—":"Sin cuota V2"}</>;
  return <span className={cent(c.Pendiente)>0?"text-red-700":"text-green-700"}>{estado(c)}</span>;
}

// Mismo cálculo que la página de familia, usando la consulta viva de la ficha V2.
export function TotalesFichaFamiliaV2({idFamilia,ejercicio}:{idFamilia:number;ejercicio:number}){
  const ctx=useFicha();
  if(ctx.cargando||ctx.error)return <Aviso ctx={ctx}/>;
  if(!ctx.datos||Number(ctx.datos.familia)!==idFamilia||Number(ctx.datos.ejercicio)!==ejercicio){
    return <p role="alert" className="px-3 py-2 text-xs text-red-900">No se han podido consultar los totales de esta familia para el ejercicio activo.</p>;
  }
  return <TotalesFamiliaV2 ejercicio={ctx.datos.ejercicio} totales={totalesFamiliaV2(ctx.datos.miembros,ctx.datos.cuotas)} compacto/>;
}

// La configuración económica del ejercicio activo se lee y guarda en V2.
// Las cuentas bancarias y pagadores especiales siguen en sus tablas comunes.
export function DatosPagoFichaV2(props:ComponentProps<typeof EdicionFichaSocio>){
  const ctx=useFicha();const c=cuotaDe(ctx);
  if(ctx.cargando||ctx.error)return <Aviso ctx={ctx}/>;
  const activo=normalizar(props.estado)==="activo";
  return <EdicionFichaSocio {...props}
    key={c?[c.IDCuota,c.IDTarifa,c.ImporteAnual,c.Metodo,c.NumeroPlazos,c.Tarifa].join(":"):"sin-cuota"}
    cuota={activo&&c?{IDCuota:c.IDTarifa,Descripcion:c.Tarifa,Importe:Number(c.ImporteAnual),Ejercicio:c.Ejercicio,IDCuotaV2:c.IDCuota}:null}
    formaPago={c?{...(props.formaPago||{}),Metodo:c.Metodo,NumeroPlazos:c.NumeroPlazos}:null}
    contabilidadV2
    actualizado={ctx.actualizar}/>;
}
export function ActualizarFichaV2(){
  const ctx=useFicha();return <button type="button" disabled={ctx.cargando} className={boton} onClick={ctx.actualizar}>Actualizar</button>;
}
function Resumen({cuota:c}:{cuota:Cuota}){
  const items=[
    ["Ejercicio",String(c.Ejercicio),""],
    ["Cuota anual",euros(cent(c.ImporteAnual)),""],
    ["Gastos añadidos",euros(cent(c.GastosAnadidos)),"text-amber-800"],
    ["Cobrado neto",euros(cent(c.CobradoNeto)),"text-green-700"],
    ["Gastos pendientes",euros(cent(c.GastosPendientes)),"text-amber-800"],
    ["Pendiente total",euros(cent(c.Pendiente)),cent(c.Pendiente)>0?"text-red-900":"text-green-700"],
    ["Saldo a favor",euros(cent(c.AFavor)),"text-green-700"]
  ];
  return <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 border-b border-zinc-200">
    {items.map(([label,valor,color])=><div key={label} className="border-r border-b border-zinc-200 px-3 py-2"><div className="text-[11px] text-zinc-500">{label}</div><div className={"text-sm font-bold tabular-nums "+color}>{valor}</div></div>)}
  </div>;
}
export function ResumenFichaEconomicaV2(){
  const ctx=useFicha();const c=cuotaDe(ctx);
  if(ctx.cargando||ctx.error||!c)return <Aviso ctx={ctx}/>;
  return <><Resumen cuota={c}/><div className="flex flex-wrap gap-x-4 gap-y-1 px-3 py-2 text-xs">
    <span>Forma de pago V2: <strong>{c.Metodo||"—"}</strong>{c.NumeroPlazos!=null?" · "+c.NumeroPlazos+" plazo(s)":""}</span>
    <span>Estado: <strong className={cent(c.Pendiente)>0?"text-red-900":"text-green-700"}>{estado(c)}</strong></span>
  </div></>;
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
    const traspaso=m.Tipo==="AJUSTE"&&m.Origen?.startsWith("V2:TRASPASO:");
    const anulacionTraspaso=m.Tipo==="ANULACION"&&m.Origen?.startsWith("V2:ANULA_TRASPASO:");
    const label=traspaso?(firmado>0?"Traspaso de saldo enviado":"Traspaso de saldo recibido"):
      anulacionTraspaso?"Anulación de traspaso":
      m.Tipo==="COBRO"?(m.IDRecibo!=null?(normalizar(m.Concepto).startsWith("recobro")?"Recobro":"Cobro banco"):"Pago"):
      m.Tipo==="DEVOLUCION"?"Recibo devuelto":m.Tipo==="GASTO"?"Gasto devolución":
      m.Tipo==="RECOBRO"?"Recobro":m.Tipo==="ANULACION"?"Anulación":
      firmado>=0?"Ajuste de deuda":"Abono de ajuste";
    const metodo=m.IDRemesa!=null
      ?[...new Set(arr.map(x=>x.EtiquetaPlazo||(x.TipoRemesa==="ORDINARIA"&&x.NumeroPlazo!=null?"P"+x.NumeroPlazo:"E"+x.IDRemesa)))].join(" · ")
      :(traspaso||anulacionTraspaso?"Traspaso familiar":m.Metodo||"—");
    filas.push({id,fecha:m.Fecha,orden:Math.max(...arr.map(x=>x.IDMovimiento)),label,metodo,
      importe:Math.abs(firmado),clase:firmado>0?"cargo":"abono",movimientos:arr,anulaciones:[]});
  }
  return filas.sort((a,b)=>b.fecha.localeCompare(a.fecha)||b.orden-a.orden);
}
const notaMovimiento=(m:Movimiento)=>normalizar(m.Observaciones).startsWith("edicion de pago")
  ?"Pago sustituido al editarlo":m.Observaciones||"";


// Una reserva se presenta aparte de los movimientos reales; nunca participa
// en el cálculo de cobrado, gastos o saldo.
const textoRemesa=(r:RemesaPendiente)=>r.EtiquetaPlazo||(r.NumeroPlazo!=null?"P"+r.NumeroPlazo:"E"+r.IDRemesa);
const etiquetaPendiente=(r:RemesaPendiente)=>r.Estado==="ENVIADA"?"Pendiente de cobro":"En remesa · Borrador";
const remesasDe=(datos:Datos|null,idCuota:Id|undefined)=>
  (datos?.remesasPendientes||[]).filter(r=>Number(r.IDCuota)===Number(idCuota)).sort((a,b)=>
    (a.FechaVencimiento||"9999-12-31").localeCompare(b.FechaVencimiento||"9999-12-31")||
    Number(a.IDRemesa)-Number(b.IDRemesa)||Number(a.NumeroPlazo??0)-Number(b.NumeroPlazo??0));
const totalEnRemesa=(rs:RemesaPendiente[])=>suma(rs.map(r=>cent(r.Importe)));
const nombreSocio=(m:Miembro)=>[m.Apellidos,m.Nombre].filter(Boolean).join(", ")||"Socio "+m.NUMCENS;
const activoSocio=(m:Miembro)=>normalizar(m.Estado)==="activo";
const columnasHistorial=["Fecha","Movimiento","Método / remesa","En remesa","Cobrado / abono","Devuelto / cargo","Anulado"];
function exportarFilas(filas:FilaHistorial[],remesas:RemesaPendiente[]):(string|number)[][]{
  return [
    ...remesas.map(r=>[fecha(r.FechaVencimiento),etiquetaPendiente(r),textoRemesa(r),
      cent(r.Importe)/100,"","",""]),
    ...filas.map(f=>[fecha(f.fecha),f.label,f.metodo,"",
      f.clase==="abono"?Math.abs(f.importe)/100:"",
      f.clase==="cargo"?Math.abs(f.importe)/100:"",
      f.clase==="anulado"?Math.abs(f.importe)/100:""])
  ];
}

function TablaHistorialV2({filas,remesas}:{filas:FilaHistorial[];remesas:RemesaPendiente[]}){
  return <div className="overflow-x-auto border border-zinc-200 print:overflow-visible">
    <table className="w-full text-xs"><thead><tr>{columnasHistorial.slice(0,6).map(t=><th key={t} className={cab}>{t}</th>)}</tr></thead>
    <tbody>
      {remesas.map(r=><tr key={"pendiente:"+r.IDRemesa+":"+r.IDCuota+":"+(r.NumeroPlazo??"")+":"+(r.EtiquetaPlazo??"")} className="bg-amber-50">
        <td className={celda+" whitespace-nowrap"}>{fecha(r.FechaVencimiento)}</td>
        <td className={celda+" font-medium text-amber-900"}>
          {etiquetaPendiente(r)}
          {cent(r.ImporteGastos)>0&&<details className="ml-2 inline-block text-[11px]"><summary className="cursor-pointer underline">Detalle</summary>
            <div>Cuota: {euros(cent(r.ImporteCuota))}</div><div>Gastos: {euros(cent(r.ImporteGastos))}</div>
          </details>}
        </td>
        <td className={celda}>{textoRemesa(r)}</td>
        <td className={cantidadCelda+" font-semibold text-amber-900"}>{euros(cent(r.Importe))}</td>
        <td className={cantidadCelda+" text-zinc-400"}>—</td>
        <td className={cantidadCelda+" text-zinc-400"}>—</td>
      </tr>)}
      {filas.map(f=>{
        const detalle=[...f.movimientos,...f.anulaciones];
        const hayDetalle=detalle.length>1||detalle.some(m=>!!m.Observaciones||m.Redistribuido);
        return <tr key={f.id} className={f.clase==="anulado"?"bg-zinc-50 text-zinc-500":""}>
          <td className={celda+" whitespace-nowrap"}>{fecha(f.fecha)}</td>
          <td className={celda}>
            <span className={f.clase==="anulado"?"":"font-medium"}>{f.label}</span>
            {hayDetalle&&<details className="ml-2 inline-block text-[11px] text-zinc-500"><summary className="cursor-pointer underline">Detalle</summary>
              {detalle.map(m=><div key={m.IDMovimiento}>{m.Tipo==="ANULACION"?"Anulación · ":""}{m.Componente==="GASTOS"?"Gastos":"Cuota"}: {euros(Math.abs(cent(m.Importe)))}{m.Redistribuido?" · Redistribuido":""}{notaMovimiento(m)?" · "+notaMovimiento(m):""}</div>)}
            </details>}
          </td>
          <td className={celda}>{f.metodo}</td>
          <td className={cantidadCelda+" text-zinc-400"}>—</td>
          <td className={cantidadCelda+(f.clase==="anulado"?" line-through text-zinc-500":" text-green-700")}>{f.clase==="cargo"?"—":euros(Math.abs(f.importe))}</td>
          <td className={cantidadCelda+" text-red-900"}>{f.clase==="cargo"?euros(Math.abs(f.importe)):"—"}</td>
        </tr>;
      })}
      {!filas.length&&!remesas.length&&<tr><td colSpan={6} className="p-4 text-center text-zinc-500">No hay movimientos registrados ni remesas pendientes.</td></tr>}
    </tbody></table>
  </div>;
}

function SaldoRemesas({c,rs}:{c:Cuota;rs:RemesaPendiente[]}){
  const reservado=totalEnRemesa(rs);
  return <div className="flex flex-wrap gap-x-4 gap-y-1 px-3 py-2 text-xs">
    <span>Método: <strong>{c.Metodo||"—"}</strong>{c.NumeroPlazos!=null?" · "+c.NumeroPlazos+" plazo(s)":""}</span>
    <span>Pendiente de cuota: <strong>{euros(cent(c.PendienteCuota))}</strong></span>
    {reservado>0&&<>
      <span className="text-amber-900">En remesas: <strong>{euros(reservado)}</strong></span>
      <span>Pendiente sin remesa: <strong>{euros(Math.max(0,cent(c.Pendiente)-reservado))}</strong></span>
    </>}
    {reservado>cent(c.Pendiente)&&<span className="text-red-700">Revisar: las remesas reservan más que el saldo pendiente.</span>}
  </div>;
}

export function HistorialFichaV2({nombre,esBaja}:{nombre:string;esBaja:boolean}){
  const ctx=useFicha();const c=cuotaDe(ctx);
  const ms=useMemo(()=>ctx.datos?.movimientos.filter(m=>Number(m.IDCuota)===Number(c?.IDCuota))||[],[ctx.datos,c?.IDCuota]);
  const filas=useMemo(()=>historialAgrupado(ms),[ms]);
  const remesas=remesasDe(ctx.datos,c?.IDCuota);
  const [mostrarAnulados,setMostrarAnulados]=useState(false);
  const [exportando,setExportando]=useState(false);
  const anulados=filas.filter(f=>f.clase==="anulado").length;
  const visibles=filas.filter(f=>mostrarAnulados||f.clase!=="anulado");
  async function excel(){
    if(!c||exportando)return;
    setExportando(true);
    try{
      const XLSX=await import("xlsx-js-style");
      const filasExcel:(string|number)[][]=[
        ["Socio",ctx.numcens,nombre],
        ["Ejercicio",EJERCICIO],
        ["Cuota anual",cent(c.ImporteAnual)/100],
        ["Gastos añadidos",cent(c.GastosAnadidos)/100],
        ["Cobrado neto",cent(c.CobradoNeto)/100],
        ["Gastos pendientes",cent(c.GastosPendientes)/100],
        ["Pendiente total",cent(c.Pendiente)/100],
        ["Saldo a favor",cent(c.AFavor)/100],
        ["En remesas (incluido en pendiente)",totalEnRemesa(remesas)/100],
        [],
        columnasHistorial,
        ...exportarFilas(visibles,remesas)
      ];
      const hoja=XLSX.utils.aoa_to_sheet(filasExcel);
      hoja["!cols"]=[{wch:28},{wch:28},{wch:34},{wch:15},{wch:15},{wch:18},{wch:15}];
      for(let i=2;i<=8;i++){const cell=hoja["B"+(i+1)];if(cell)cell.z='#,##0.00 "€"';}
      for(let i=11;i<filasExcel.length;i++)for(let j=3;j<=6;j++){const cell=hoja[XLSX.utils.encode_cell({r:i,c:j})];if(cell?.t==="n")cell.z='#,##0.00 "€"';}
      for(let j=0;j<7;j++){const cell=hoja[XLSX.utils.encode_cell({r:10,c:j})];if(cell)cell.s={font:{bold:true,color:{rgb:"FFFFFF"}},fill:{patternType:"solid",fgColor:{rgb:"7F1D1D"}}};}
      const libro=XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(libro,hoja,"Historial");
      XLSX.writeFile(libro,"historial_socio_"+ctx.numcens+"_"+EJERCICIO+".xlsx");
    }catch(e){window.alert(e instanceof Error?e.message:"No se ha podido descargar el Excel.");}
    finally{setExportando(false);}
  }
  return <section className="border border-zinc-200 bg-white">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-100 px-3 py-2">
      <div><h2 className="text-sm font-bold text-red-900">Contabilidad V2 · {EJERCICIO}</h2><p className="text-xs text-zinc-600">{nombre} · Socio {ctx.numcens}</p></div>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <button type="button" className={boton} disabled={!c||ctx.cargando} onClick={()=>window.print()}>Imprimir</button>
        <button type="button" className={boton} disabled={!c||ctx.cargando||exportando} onClick={()=>void excel()}>Excel</button>
        <ActualizarFichaV2/>
        {c&&!esBaja&&<Link href={"/contabilidad-v2?socio="+ctx.numcens} className="bg-red-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-950">Registrar / gestionar pagos</Link>}
      </div>
    </div>
    {ctx.cargando||ctx.error||!c?<Aviso ctx={ctx}/>:<>
      <Resumen cuota={c}/>
      <SaldoRemesas c={c} rs={remesas}/>
      <div className="border-t border-zinc-200 p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Historial de pagos</h3>
          {anulados>0&&<label className="flex items-center gap-1 text-xs text-zinc-600 print:hidden"><input type="checkbox" className="accent-red-900" checked={mostrarAnulados} onChange={e=>setMostrarAnulados(e.target.checked)}/> Mostrar anulados o sustituidos ({anulados})</label>}
        </div>
        <TablaHistorialV2 filas={visibles} remesas={remesas}/>
        <p className="mt-2 text-[11px] text-zinc-500">Las remesas pendientes se muestran con su vencimiento y ya forman parte del saldo pendiente. Solo se contabilizan al confirmar el cobro.</p>
      </div>
    </>}
  </section>;
}

type BloqueFamilia = { miembro:Miembro; cuota:Cuota|null; filas:FilaHistorial[]; remesas:RemesaPendiente[] };
function bloquesFamilia(datos:Datos|null):BloqueFamilia[]{
  if(!datos)return [];
  return datos.miembros.flatMap(miembro=>{
    const cuotas=datos.cuotas.filter(c=>Number(c.NUMCENS)===Number(miembro.NUMCENS));
    if(!cuotas.length)return [{miembro,cuota:null,filas:[],remesas:[]} as BloqueFamilia];
    return cuotas.map(c=>({miembro,cuota:c,
      filas:historialAgrupado(datos.movimientos.filter(m=>Number(m.IDCuota)===Number(c.IDCuota))),
      remesas:remesasDe(datos,c.IDCuota)}));
  });
}
function totalesFamilia(bloques:BloqueFamilia[]){
  // Conservar la regla de la vista anterior: cabecera de socios activos.
  // Los miembros de baja siguen accesibles y sus saldos se indican aparte.
  const activos=bloques.filter(b=>activoSocio(b.miembro)&&b.cuota!==null);
  const total=(campo:keyof Cuota)=>suma(activos.map(b=>cent(b.cuota?.[campo] as Importe)));
  return {cuotas:total("ImporteAnual"),gastos:total("GastosAnadidos"),pagado:total("CobradoNeto"),
    pendiente:total("Pendiente"),gastosPendientes:total("GastosPendientes"),favor:total("AFavor"),
    enRemesa:suma(activos.map(b=>totalEnRemesa(b.remesas))),
    pendienteBajas:suma(bloques.filter(b=>!activoSocio(b.miembro)).map(b=>cent(b.cuota?.Pendiente)))
  };
}
export function CuotasFamiliaV2({idFamilia}:{idFamilia:number}){
  const {datos,cargando,error,actualizar}=useDatosFichaV2(null,idFamilia,true);
  const [mostrarAnulados,setMostrarAnulados]=useState(false);
  const [exportando,setExportando]=useState(false);
  const contenedor=useRef<HTMLDivElement>(null);
  const bloques=useMemo(()=>bloquesFamilia(datos),[datos]);
  const t=totalesFamilia(bloques);
  const anulados=suma(bloques.map(b=>b.filas.filter(f=>f.clase==="anulado").length));
  const sinCuota=bloques.filter(b=>activoSocio(b.miembro)&&!b.cuota).length;
  const duplicados=!!datos&&datos.miembros.some(m=>datos.cuotas.filter(c=>Number(c.NUMCENS)===Number(m.NUMCENS)).length>1);
  const visibles=(b:BloqueFamilia)=>b.filas.filter(f=>mostrarAnulados||f.clase!=="anulado");
  // Imprimir todos los miembros, incluso si sus historiales estaban plegados.
  useEffect(()=>{
    let anteriores: {d:HTMLDetailsElement;abierto:boolean}[]=[];
    const preparar=()=>{
      if(anteriores.length)return;
      anteriores=Array.from(contenedor.current?.querySelectorAll<HTMLDetailsElement>("details[data-miembro]")||[]).map(d=>({d,abierto:d.open}));
      anteriores.forEach(({d})=>{d.open=true;});
    };
    const restaurar=()=>{anteriores.forEach(({d,abierto})=>{d.open=abierto;});anteriores=[];};
    window.addEventListener("beforeprint",preparar);window.addEventListener("afterprint",restaurar);
    return()=>{window.removeEventListener("beforeprint",preparar);window.removeEventListener("afterprint",restaurar);restaurar();};
  },[]);
  async function excel(){
    if(!datos||exportando)return;
    setExportando(true);
    try{
      const XLSX=await import("xlsx-js-style");
      const resumen:(string|number)[][]=[
        ["Familia",datos.nombreFamilia||idFamilia,"Ejercicio",EJERCICIO],
        ["Totales socios activos"],["Cuotas",t.cuotas/100],["Gastos añadidos",t.gastos/100],
        ["Cobrado neto",t.pagado/100],["Gastos pendientes",t.gastosPendientes/100],
        ["Pendiente total",t.pendiente/100],["En remesas (incluido en pendiente)",t.enRemesa/100],
        ["Saldo a favor",t.favor/100],["Pendiente socios de baja (fuera del total)",t.pendienteBajas/100],
        [],
        ["Socio","Nombre","Estado","Método","Cuota anual","Gastos añadidos","Cobrado neto","Gastos pendientes","Pendiente","En remesas","A favor"]
      ];
      const historial:(string|number)[][]=[["Socio","Nombre",...columnasHistorial]];
      for(const b of bloques){
        const c=b.cuota,m=b.miembro,n=nombreSocio(m);
        resumen.push([m.NUMCENS,n,m.Estado||"—",c?.Metodo||"—",
          c?cent(c.ImporteAnual)/100:"",c?cent(c.GastosAnadidos)/100:"",
          c?cent(c.CobradoNeto)/100:"",c?cent(c.GastosPendientes)/100:"",
          c?cent(c.Pendiente)/100:"",c?totalEnRemesa(b.remesas)/100:"",
          c?cent(c.AFavor)/100:""]);
        historial.push(...exportarFilas(visibles(b),b.remesas).map(f=>[m.NUMCENS,n,...f]));
      }
      const h1=XLSX.utils.aoa_to_sheet(resumen);
      const h2=XLSX.utils.aoa_to_sheet(historial);
      h1["!cols"]=[{wch:42},{wch:30},{wch:15},{wch:14},...Array.from({length:7},()=>({wch:17}))];
      h2["!cols"]=[{wch:10},{wch:30},{wch:15},{wch:28},{wch:26},...Array.from({length:4},()=>({wch:17}))];
      for(let i=2;i<=9;i++){const cel=h1["B"+(i+1)];if(cel?.t==="n")cel.z='#,##0.00 "€"';}
      for(let r=12;r<resumen.length;r++)for(let c=4;c<=10;c++){const cel=h1[XLSX.utils.encode_cell({r,c})];if(cel?.t==="n")cel.z='#,##0.00 "€"';}
      for(let r=1;r<historial.length;r++)for(let c=5;c<=8;c++){const cel=h2[XLSX.utils.encode_cell({r,c})];if(cel?.t==="n")cel.z='#,##0.00 "€"';}
      const estilo={font:{bold:true,color:{rgb:"FFFFFF"}},fill:{patternType:"solid" as const,fgColor:{rgb:"7F1D1D"}}};
      for(let c=0;c<11;c++){const cel=h1[XLSX.utils.encode_cell({r:11,c})];if(cel)cel.s=estilo;}
      for(let c=0;c<9;c++){const cel=h2[XLSX.utils.encode_cell({r:0,c})];if(cel)cel.s=estilo;}
      const libro=XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(libro,h1,"Resumen");
      XLSX.utils.book_append_sheet(libro,h2,"Historial");
      XLSX.writeFile(libro,"cuotas_familia_"+idFamilia+"_"+EJERCICIO+".xlsx");
    }catch(e){window.alert(e instanceof Error?e.message:"No se ha podido generar el Excel.");}
    finally{setExportando(false);}
  }
  return <div ref={contenedor} className="space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3 border border-zinc-200 border-l-4 border-l-red-900 bg-white px-5 py-4">
      <div><h1 className="text-xl font-bold text-zinc-900">Cuotas y pagos familiares · V2</h1>
        <p className="mt-1 text-xs text-zinc-600">{datos?.nombreFamilia||"Familia "+idFamilia} · {EJERCICIO}{datos?" · "+datos.miembros.length+" miembros":""}</p></div>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <button type="button" className={boton} disabled={!datos||cargando} onClick={()=>window.print()}>Imprimir</button>
        <button type="button" className={boton} disabled={!datos||cargando||exportando} onClick={()=>void excel()}>Excel</button>
        <button type="button" className={boton} disabled={cargando} onClick={actualizar}>Actualizar</button>
      </div>
    </header>
    {cargando?<p className="border border-zinc-200 bg-white p-3 text-sm text-zinc-500">Consultando Contabilidad V2…</p>:
      error?<div role="alert" className="border border-red-200 bg-red-50 p-3 text-sm text-red-900">No se ha podido consultar V2: {error}. <button type="button" onClick={actualizar} className="underline">Reintentar</button></div>:
      datos&&<>
        <section className="border border-zinc-200 bg-white">
          <div className="border-b border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-600">Totales de socios activos</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7">
            {[
              ["Cuotas anuales",t.cuotas,""],["Gastos añadidos",t.gastos,"text-amber-900"],
              ["Cobrado neto",t.pagado,"text-green-700"],["Gastos pendientes",t.gastosPendientes,"text-amber-900"],
              ["Pendiente total",t.pendiente,"text-red-900"],["En remesas",t.enRemesa,"text-amber-900"],
              ["Saldo a favor",t.favor,"text-green-700"]
            ].map(([label,valor,color])=><div key={String(label)} className="border-r border-b border-zinc-200 px-3 py-2"><p className="text-[11px] text-zinc-600">{label}</p><p className={"text-sm font-bold tabular-nums "+color}>{euros(Number(valor))}</p></div>)}
          </div>
          {t.pendienteBajas>0&&<p className="px-3 py-2 text-xs text-zinc-600">Pendiente registrado en socios de baja, fuera del total de activos: <strong>{euros(t.pendienteBajas)}</strong>.</p>}
          {(sinCuota>0||duplicados)&&<p className="border-t border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{sinCuota>0?sinCuota+" socio(s) activo(s) sin cuota V2. ":""}{duplicados?"Hay socios con varias cuotas V2; revisar.":""} Los totales reflejan las cuotas existentes.</p>}
        </section>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Miembros de la familia</h2>
          <div className="flex flex-wrap items-center gap-3 print:hidden">
            {!!anulados&&<label className="flex items-center gap-1 text-xs text-zinc-600"><input type="checkbox" className="accent-red-900" checked={mostrarAnulados} onChange={e=>setMostrarAnulados(e.target.checked)}/> Mostrar anulados ({anulados})</label>}
            <button type="button" className={boton} disabled={!bloques.length} onClick={()=>contenedor.current?.querySelectorAll<HTMLDetailsElement>("details[data-miembro]").forEach(d=>{d.open=true;})}>Desplegar todos</button>
            <button type="button" className={boton} disabled={!bloques.length} onClick={()=>contenedor.current?.querySelectorAll<HTMLDetailsElement>("details[data-miembro]").forEach(d=>{d.open=false;})}>Plegar todos</button>
          </div>
        </div>

        <div className="space-y-2">
          {bloques.map(b=>{
            const m=b.miembro,c=b.cuota,rs=b.remesas,activo=activoSocio(m);
            return <details key={m.NUMCENS+":"+(c?.IDCuota??"sin")} data-miembro="" className="group border border-zinc-200 bg-white">
              <summary className="cursor-pointer list-none bg-zinc-50 px-3 py-2 hover:bg-zinc-100 [&::-webkit-details-marker]:hidden">
                <div className="grid grid-cols-2 items-center gap-x-3 gap-y-2 text-xs lg:grid-cols-[minmax(160px,2fr)_1fr_1fr_1fr_1fr_1.2fr]">
                  <div className="col-span-2 flex min-w-0 items-center gap-2 lg:col-span-1">
                    <span className="shrink-0 text-zinc-600 group-open:rotate-90" aria-hidden="true">▸</span>
                    <span className={"h-2 w-2 shrink-0 rounded-full "+(activo?"bg-green-600":"bg-red-500")} title={m.Estado||""}/>
                    <div className="min-w-0"><span className="font-bold text-red-900">{nombreSocio(m)}</span><p className="text-[11px] text-zinc-500">N.º {m.NUMCENS} · {c?.Metodo||"—"}{!activo?" · Baja":""}</p></div>
                  </div>
                  {[
                    ["Cuota",c?euros(cent(c.ImporteAnual)):"—",""],
                    ["Cobrado",c?euros(cent(c.CobradoNeto)):"—","text-green-700"],
                    ["Gastos pend.",c?euros(cent(c.GastosPendientes)):"—","text-amber-900"],
                    ["Pendiente",c?euros(cent(c.Pendiente)):"—","text-red-900"],
                    ["En remesas",c?euros(totalEnRemesa(rs)):"—","text-amber-900"]
                  ].map(([label,valor,color])=><div key={label} className="tabular-nums"><span className="block text-[10px] text-zinc-500">{label}</span><strong className={color}>{valor}</strong>{label==="En remesas"&&rs.length>0&&<p className="text-[10px] text-zinc-500">{fecha(rs[0].FechaVencimiento)} · {textoRemesa(rs[0])}{rs.length>1?" · "+euros(cent(rs[0].Importe)):""}</p>}</div>)}
                </div>
              </summary>
              <div className="border-t border-zinc-200">
                {c?<>
                  <SaldoRemesas c={c} rs={rs}/>
                  <div className="px-3 pb-3">
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold">Pagos, devoluciones y próximas remesas</h3>
                      <Link href={"/socios/"+m.NUMCENS+"/cuotas"} className="text-xs font-medium text-red-900 underline print:hidden">Ver ficha económica</Link>
                    </div>
                    <TablaHistorialV2 filas={visibles(b)} remesas={rs}/>
                  </div>
                </>:<p className="p-3 text-xs text-zinc-600">Sin cuota registrada en V2 para este ejercicio. <Link href={"/socios/"+m.NUMCENS+"/cuotas"} className="text-red-900 underline print:hidden">Ver ficha económica</Link></p>}
              </div>
            </details>;
          })}
          {!bloques.length&&<p className="border border-zinc-200 bg-white p-4 text-sm text-zinc-500">Esta familia no tiene miembros.</p>}
        </div>
        <p className="text-[11px] text-zinc-500">El importe en remesas ya está incluido en el pendiente total. Los borradores y remesas sin confirmar no son cobros realizados.</p>
      </>}
  </div>;
}
