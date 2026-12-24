"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";
import Sidebar from "@/app/components/Sidebar";

const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
const hoy = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Madrid",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const euros = (n: unknown) => Number(n||0).toLocaleString("es-ES",{style:"currency",currency:"EUR"});
const campo = "w-full border border-zinc-300 bg-white px-3 py-2 text-sm disabled:bg-zinc-100";
type Tarifa = {IDCuota:string;Descripcion:string|null;Importe:number|string};
type Pagador = {key:string;nombre:string};
type Datos = {nombre:string;estado:string;idCuota:number|null;tarifa:string|null;importe:number|null;metodo:string|null;plazos:number|null;historialId:number|null;historialFecha:string|null;historialEstado:string|null;titular:boolean;reserva:number|string};

export default function CambioEstadoSocioV2({numcens,alta}:{numcens:number;alta:boolean}){
  const router=useRouter();
  const [ejercicio,setEjercicio]=useState<number|null>(null);
  const [datos,setDatos]=useState<Datos|null>(null);
  const [fecha,setFecha]=useState(hoy);
  const [tarifas,setTarifas]=useState<Tarifa[]>([]);
  const [tarifa,setTarifa]=useState("");
  const [pagadores,setPagadores]=useState<Pagador[]>([]);
  const [pagador,setPagador]=useState(String(numcens));
  const [metodo,setMetodo]=useState("Efectivo");
  const [plazos,setPlazos]=useState(1);
  const [confirmarHistorial,setConfirmarHistorial]=useState(false);
  const [cargando,setCargando]=useState(true);
  const [guardando,setGuardando]=useState(false);
  const [error,setError]=useState("");
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    let vigente=true;
    async function cargar(){
      setCargando(true);setError("");setDatos(null);setConfirmarHistorial(false);
      try{
        if(!Number.isSafeInteger(numcens)||numcens<=0)throw new Error("Número de socio inválido.");
        const ej=await supabase.from("EJERCICIOS").select("Ejercicio").eq("Activo",true).single();
        if(ej.error||!ej.data)throw new Error(ej.error?.message||"No hay ejercicio activo.");
        const e=Number(ej.data.Ejercicio);
        const consulta=await supabase.rpc("contabilidad_v2_preparar_estado_socio",{p_numcens:numcens,p_ejercicio:e,p_fecha:hoy()});
        if(consulta.error)throw new Error(consulta.error.message);
        const d=consulta.data as Datos;
        if(!d||!d.estado)throw new Error("No se ha podido consultar el socio.");
        let t:Tarifa[]=[];let p:Pagador[]=[];
        if(alta&&d.idCuota==null){
          const [tr,sr,er]=await Promise.all([
            supabase.from("TIPOS_CUOTA").select("IDCuota,Descripcion,Importe").eq("Ejercicio",e).order("Descripcion"),
            supabase.from("SOCIOS").select("NUMCENS,Nombre,Apellidos").order("Apellidos").range(0,9999),
            supabase.from("PAGADORES_EXTERNOS").select("IDPagadorExterno,Nombre,Apellidos,Activo").order("Apellidos").range(0,9999)
          ]);
          if(tr.error||sr.error||er.error)throw new Error(tr.error?.message||sr.error?.message||er.error?.message||"No se pudieron cargar las tarifas o pagadores.");
          t=tr.data||[];
          p=[...(sr.data||[]).filter(s=>Number(s.NUMCENS)!==numcens).map(s=>({key:String(s.NUMCENS),nombre:`${s.NUMCENS} · ${s.Apellidos||""}, ${s.Nombre||""}`})),...(er.data||[]).filter(s=>s.Activo!==false).map(s=>({key:`externo-${s.IDPagadorExterno}`,nombre:`Externo · ${s.Apellidos||""}, ${s.Nombre||""}`}))];
        }
        if(!vigente)return;
        setDatos(d);setEjercicio(e);setTarifas(t);setPagadores(p);setTarifa("");setPagador(String(numcens));setMetodo("Efectivo");setPlazos(1);
      }catch(e){if(vigente)setError(e instanceof Error?e.message:String(e));}finally{if(vigente)setCargando(false);}
    }
    void cargar();return()=>{vigente=false;};
  },[numcens,alta,revision]);
  const elegida=tarifas.find(t=>t.IDCuota===tarifa);
  const nueva=alta&&datos?.idCuota==null;
  const bloqueado=!!datos&&(datos.estado!==(alta?"Baja":"Activo")||(!alta&&(datos.titular||Number(datos.reserva)>0||datos.idCuota==null)));
  const cambioHistorial=datos?.historialId!=null;
  const fechaEjercicio=Number(fecha.slice(0,4))+(Number(fecha.slice(5,7))>=4?1:0);
  const validaFecha=!!fecha&&fecha<=hoy()&&fechaEjercicio===ejercicio;
  async function guardar(){
    if(!datos||!ejercicio||guardando||bloqueado||!validaFecha||(nueva&&!elegida)||(cambioHistorial&&!confirmarHistorial))return;
    if(!window.confirm(alta?"¿Confirmar el alta? Se conservarán las cuotas y los pagos que ya existen.":"¿Confirmar la baja? Se conservarán la cuota, la deuda y todos los pagos registrados."))return;
    setGuardando(true);setError("");
    try{
      const config=nueva&&elegida?{tarifa:elegida.IDCuota,importe:elegida.Importe,metodo,plazos:metodo==="Efectivo"?1:plazos,
        pagador:pagador.startsWith("externo-")?null:Number(pagador),externo:pagador.startsWith("externo-")?Number(pagador.slice(8)):null}:null;
      const {data,error:err}=await supabase.rpc("contabilidad_v2_cambiar_estado_socio",{
        p_numcens:numcens,p_ejercicio:ejercicio,p_estado:alta?"Activo":"Baja",p_fecha:fecha,
        p_cuota_esperada:datos.idCuota,p_historial_esperado:datos.historialId,p_fecha_historial_esperada:datos.historialFecha,p_estado_historial_esperado:datos.historialEstado,
        p_confirmar_sustitucion:confirmarHistorial,p_config:config
      });
      if(err)throw new Error(err.message);
      if(data?.estado!==(alta?"Activo":"Baja"))throw new Error("No se recibió confirmación. Actualiza la ficha antes de repetir.");
      if(nueva&&metodo==="Banco"&&pagador===String(numcens))window.alert("Alta completada. Comprueba los datos bancarios en la ficha antes de preparar recibos.");
      router.push(`/socios/${numcens}`);router.refresh();
    }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setGuardando(false);}
  }
  return <div className="flex min-h-screen bg-zinc-100"><Sidebar/><main className="min-w-0 flex-1 p-4 md:p-8"><div className="mx-auto max-w-3xl">
    <Link href={`/socios/${numcens}`} className="mb-5 inline-block text-sm text-red-900 hover:underline">← Volver a ficha socio</Link>
    <section className="border border-zinc-200 bg-white shadow-sm">
      <header className={`border-l-4 px-5 py-4 ${alta?"border-green-700":"border-red-900"}`}><h1 className="text-xl font-bold">{alta?"Dar de alta socio":"Dar de baja socio"}</h1><p className="text-sm text-zinc-600">{datos?.nombre||"Socio"} · N.º {numcens}{ejercicio?` · Ejercicio ${ejercicio}`:""}</p></header>
      {cargando?<p className="p-5 text-sm text-zinc-600">Consultando Contabilidad V2…</p>:<div className="space-y-4 border-t p-5 text-sm">
        {datos&&<>
          <div className="border bg-zinc-50 p-3"><p>Estado actual: <strong>{datos.estado}</strong></p>{datos.idCuota!=null?<p>Cuota V2: <strong>{euros(datos.importe)}</strong> · {datos.metodo||"—"} · {datos.plazos||"—"} plazo(s). Se conserva sin modificar.</p>:<p>{alta?"No tiene cuota V2 en el ejercicio activo. Se creará una sola cuota con la configuración que elijas.":"Este socio activo no tiene cuota V2. Revisa la migración."}</p>}</div>
          {!alta&&datos.titular&&<p className="border border-amber-300 bg-amber-50 p-3 text-amber-900">Antes debes asignar otro titular activo a su familia.</p>}
          {!alta&&Number(datos.reserva)>0&&<p className="border border-amber-300 bg-amber-50 p-3 text-amber-900">Tiene {euros(datos.reserva)} en recibos pendientes. Retira su línea del borrador o resuelve la remesa enviada antes de darlo de baja.</p>}
          {datos.estado!==(alta?"Baja":"Activo")&&<p className="bg-amber-50 p-3 text-amber-900">El socio ya tiene ese estado. Actualiza la ficha.</p>}
          <label className="block">Fecha de {alta?"alta":"baja"}<input type="date" className={campo} value={fecha} max={hoy()} onChange={e=>setFecha(e.target.value)} disabled={guardando}/></label>
          {!validaFecha&&<p className="text-red-900">La fecha debe pertenecer al ejercicio activo y no ser futura.</p>}
          {nueva&&<div className="grid gap-3 border p-3 md:grid-cols-2">
            <label className="md:col-span-2">Tarifa de la cuota<select className={campo} value={tarifa} onChange={e=>setTarifa(e.target.value)} disabled={guardando}><option value="">Seleccionar tarifa...</option>{tarifas.map(t=><option key={t.IDCuota} value={t.IDCuota}>{t.Descripcion||t.IDCuota} · {euros(t.Importe)}</option>)}</select></label>
            <label>Método<select className={campo} value={metodo} onChange={e=>{setMetodo(e.target.value);if(e.target.value==="Efectivo")setPlazos(1);}} disabled={guardando}><option>Efectivo</option><option>Banco</option></select></label>
            {metodo==="Banco"&&<label>Plazos<select className={campo} value={plazos} onChange={e=>setPlazos(Number(e.target.value))} disabled={guardando}>{Array.from({length:10},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label>}
            <label className="md:col-span-2">Pagador<select className={campo} value={pagador} onChange={e=>setPagador(e.target.value)} disabled={guardando}><option value={String(numcens)}>El propio socio</option>{pagadores.map(p=><option key={p.key} value={p.key}>{p.nombre}</option>)}</select></label>
            {metodo==="Banco"&&pagador===String(numcens)&&<p className="md:col-span-2 text-xs text-zinc-600">Comprueba su IBAN antes de añadirlo a una remesa.</p>}
          </div>}
          {cambioHistorial&&<label className="flex gap-2 border border-amber-200 bg-amber-50 p-3 text-amber-900"><input type="checkbox" checked={confirmarHistorial} onChange={e=>setConfirmarHistorial(e.target.checked)} disabled={guardando}/><span>Confirmo actualizar el registro de este ejercicio ({datos.historialEstado} · {datos.historialFecha||"sin fecha"}). El historial personal actual guarda un solo estado por ejercicio: se sustituirán su estado y fecha, no los cobros ni el cargo.</span></label>}
          <p className="text-zinc-600">{alta?"Los pagos y remesas anteriores no cambian.":"No se elimina la cuota ni se perdona la deuda. El socio dejará de incluirse en las nuevas remesas ordinarias."}</p>
        </>}
        {error&&<p role="alert" className="border border-red-200 bg-red-50 p-3 text-red-900">{error}</p>}
      </div>}
      <footer className="flex flex-wrap justify-end gap-2 border-t p-4"><button type="button" className="border px-3 py-2 text-sm" disabled={cargando||guardando} onClick={()=>setRevision(n=>n+1)}>Actualizar</button><Link href={`/socios/${numcens}`} className="border px-4 py-2 text-sm">Cancelar</Link><button type="button" disabled={cargando||guardando||!datos||bloqueado||!validaFecha||(nueva&&!elegida)||(cambioHistorial&&!confirmarHistorial)} onClick={guardar} className={`${alta?"bg-green-700":"bg-red-900"} px-4 py-2 text-sm text-white disabled:opacity-40`}>{guardando?"Guardando…":alta?"Confirmar alta":"Confirmar baja"}</button></footer>
    </section>
  </div></main></div>;
}
