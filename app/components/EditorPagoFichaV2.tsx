"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";

const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
const campo = "w-full min-w-0 border border-zinc-300 bg-white px-2 py-1.5 text-sm disabled:bg-zinc-100";
const boton = "bg-red-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40";
const neutral = "border border-zinc-300 bg-white px-3 py-1.5 text-sm disabled:opacity-40";
const euros = (v: unknown) => Number(v ?? 0).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
const normalizar = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const mensaje = (e: unknown) => e instanceof Error ? e.message : "No se ha podido completar la operación.";
const texto = (v: unknown) => String(v ?? "").trim();
async function rpc(nombre: string, args: Record<string, unknown>) {
  const {data,error} = await supabase.rpc(nombre,args);
  if(error) throw new Error(error.message);
  return data;
}
type Extra = { ID?:number; TitularCuenta:string|null; IBAN:string|null; NIF_TitularCuenta:string|null; Porcentaje:number };
type Pago = { idCuota:number; tarifa:string|null; tarifaNombre:string|null; importe:number|string; metodo:string; plazos:number; pagador:number|null; externo:number|null; pagadorNombre:string|null; observaciones:string|null; extras:Extra[]; reserva:number|string };
type Cuenta = { id:number; externo:boolean; bancoId:number|null; nombre:string; titular:string|null; nif:string|null; iban:string|null; reserva:boolean; socios:number };
type Tarifa = { IDCuota:string; Descripcion:string|null; Importe:number|string };
type Opcion = { key:string; nombre:string };
type FormPago = { tarifa:string; metodo:string; plazos:number; pagador:string; observaciones:string; extras:Extra[] };
type FormCuenta = { titular:string; nif:string; iban:string };

function formPago(p:Pago):FormPago {
  return {tarifa:p.tarifa??"",metodo:p.metodo,plazos:Number(p.plazos)||1,pagador:p.externo!=null?"externo-"+p.externo:String(p.pagador??""),observaciones:p.observaciones||"",extras:p.extras.map(x=>({...x}))};
}
function formCuenta(c:Cuenta):FormCuenta {
  return {titular:c.titular||"",nif:c.nif||"",iban:c.iban||""};
}
function normalizarCuenta(c:FormCuenta):FormCuenta {
  return {titular:c.titular.trim(),nif:c.nif.trim(),iban:c.iban.replace(/\s/g,"").toUpperCase()};
}
function Celda({label,children}:{label:string;children:ReactNode}) {
  return <div className="min-w-0 border-b border-r border-zinc-200 px-3 py-1.5"><div className="mb-1 text-[11px] font-semibold uppercase text-zinc-600">{label}</div>{children}</div>;
}

export default function EditorPagoFichaV2({numcens,ejercicio,editarCuota,socio,cancelar,guardado}:{
  numcens:number;ejercicio:number;editarCuota:boolean;socio:Record<string,any>;cancelar:()=>void;guardado:()=>void;
}) {
  const router=useRouter();
  const [originalPago,setOriginalPago]=useState<Pago|null>(null);
  const [originalCuenta,setOriginalCuenta]=useState<Cuenta|null>(null);
  const [pago,setPago]=useState<FormPago|null>(null);
  const [cuenta,setCuenta]=useState<FormCuenta|null>(null);
  const [tarifas,setTarifas]=useState<Tarifa[]>([]);
  const [pagadores,setPagadores]=useState<Opcion[]>([]);
  const [buscar,setBuscar]=useState("");
  const [cargando,setCargando]=useState(true);
  const [guardando,setGuardando]=useState(false);
  const [error,setError]=useState("");

  useEffect(()=>{
    let vigente=true;
    async function cargar(){
      setCargando(true);setError("");setOriginalPago(null);setOriginalCuenta(null);setPago(null);setCuenta(null);
      try {
        const c = await rpc("contabilidad_v2_datos_cuenta_pagador",{p_ejercicio:ejercicio,p_pagador:numcens,p_externo:null}) as Cuenta;
        if(!c||Number(c.id)!==numcens||c.externo!==false)throw new Error("Respuesta de cuenta no válida.");
        if(!vigente)return;
        if(editarCuota){
          const [p,t,s,e]=await Promise.all([
            rpc("contabilidad_v2_datos_edicion_pago",{p_ejercicio:ejercicio,p_numcens:numcens}),
            supabase.from("TIPOS_CUOTA").select("IDCuota,Descripcion,Importe").eq("Ejercicio",ejercicio).order("Descripcion"),
            supabase.from("SOCIOS").select("NUMCENS,Nombre,Apellidos,Estado").order("Apellidos").range(0,9999),
            supabase.from("PAGADORES_EXTERNOS").select("IDPagadorExterno,Nombre,Apellidos,Activo").order("Apellidos").range(0,9999)
          ]);
          if(t.error||s.error||e.error)throw new Error(t.error?.message||s.error?.message||e.error?.message||"No se pudieron cargar las opciones.");
          if(!p?.idCuota||Number(p.numcens)!==numcens||!Array.isArray(p.extras))throw new Error("Respuesta V2 inválida.");
          if(!vigente)return;
          setOriginalPago(p);setPago(formPago(p));setTarifas(t.data||[]);
          setPagadores([...(s.data||[]).map(x=>({key:String(x.NUMCENS),nombre:`${x.NUMCENS} · ${x.Apellidos||""}, ${x.Nombre||""}${x.Estado==="Baja"?" (baja)":""}`})),...(e.data||[]).filter(x=>x.Activo!==false).map(x=>({key:"externo-"+x.IDPagadorExterno,nombre:`Externo · ${x.Apellidos||""}, ${x.Nombre||""}`}))]);
        }
        setOriginalCuenta(c);setCuenta(formCuenta(c));
      } catch(e){if(vigente)setError(mensaje(e));}
      finally{if(vigente)setCargando(false);}
    }
    void cargar();return()=>{vigente=false;};
  },[numcens,ejercicio,editarCuota]);

  const inicial=originalPago?formPago(originalPago):null;
  const elegida=tarifas.find(t=>t.IDCuota===pago?.tarifa);
  const cambioTarifa=!!(pago&&inicial&&pago.tarifa!==inicial.tarifa);
  const cambioExtras=!!(pago&&inicial&&JSON.stringify(pago.extras)!==JSON.stringify(inicial.extras));
  const cambioPagador=!!(pago&&inicial&&pago.pagador!==inicial.pagador);
  const cambioForma=!!(pago&&inicial&&(pago.metodo!==inicial.metodo||(pago.metodo==="Banco"?pago.plazos:1)!==inicial.plazos));
  const cambioPago=!!(pago&&inicial&&(cambioTarifa||cambioExtras||cambioPagador||cambioForma||pago.observaciones.trim()!==inicial.observaciones.trim()));
  const cambioCuenta=!!(cuenta&&originalCuenta&&JSON.stringify(normalizarCuenta(cuenta))!==JSON.stringify(normalizarCuenta(formCuenta(originalCuenta))));
  const bloqueaPago=Number(originalPago?.reserva||0)>0;
  const bloqueaCuenta=!!originalCuenta?.reserva;
  const porcentaje=(pago?.extras||[]).reduce((a,x)=>a+Math.round(Number(x.Porcentaje||0)*100),0)/100;
  const cambioBloqueado=(bloqueaPago&&(cambioExtras||cambioPagador||cambioForma))||(bloqueaCuenta&&cambioCuenta);
  const listo=!!(originalCuenta&&cuenta&&(!editarCuota||(originalPago&&pago)));
  function cambiarPago<K extends keyof FormPago>(k:K,v:FormPago[K]){setPago(p=>p?{...p,[k]:v}:p);}
  function cambiarCuenta<K extends keyof FormCuenta>(k:K,v:FormCuenta[K]){setCuenta(c=>c?{...c,[k]:v}:c);}
  function cambiarExtra(i:number,k:keyof Extra,v:string|number){setPago(p=>p?{...p,extras:p.extras.map((x,j)=>i===j?{...x,[k]:v}:x)}:p);}

  async function guardar(){
    if(!listo||guardando||cargando||(!cambioPago&&!cambioCuenta)||cambioBloqueado||(cambioTarifa&&!elegida))return;
    setError("");
    if(pago&&pago.extras.length&&(cambioExtras||cambioForma||cambioPagador)){
      if(pago.metodo!=="Banco"||porcentaje!==100||pago.extras.some(x=>!texto(x.TitularCuenta)||!texto(x.IBAN)||!texto(x.NIF_TitularCuenta)||!(x.Porcentaje>0))){
        setError("Completa titular, NIF e IBAN de los pagadores especiales y reparte exactamente el 100%.");return;
      }
    }
    if(cambioTarifa&&!window.confirm(`¿Cambiar la tarifa a ${elegida?.Descripcion||pago?.tarifa} (${euros(elegida?.Importe)})? No cambia los cobros históricos.`))return;
    const c=cuenta?normalizarCuenta(cuenta):null;
    if(cambioCuenta&&c?.iban&&(!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(c.iban)||(c.iban.startsWith("ES")&&c.iban.length!==24))){
      setError("Introduce un IBAN válido, completo y sin asteriscos.");return;
    }
    setGuardando(true);
    try {
      const deseado=cambioPago&&pago?{
        tarifa:pago.tarifa||null,importeTarifa:elegida?.Importe??null,metodo:pago.metodo,plazos:pago.metodo==="Banco"?pago.plazos:1,
        pagador:pago.pagador.startsWith("externo-")?null:Number(pago.pagador),
        externo:pago.pagador.startsWith("externo-")?Number(pago.pagador.slice(8)):null,
        observaciones:pago.observaciones,...(cambioExtras?{extras:pago.extras}:{})
      }:null;
      // Una RPC y una transacción: no se guardan parcialmente los dos bloques.
      await rpc("contabilidad_v2_guardar_datos_pago_ficha",{
        p_ejercicio:ejercicio,p_numcens:numcens,
        p_config_esperada:cambioPago?originalPago:null,p_config_deseada:deseado,
        p_cuenta_esperada:cambioCuenta?originalCuenta:null,p_cuenta_deseada:cambioCuenta?c:null
      });
      guardado();router.refresh();
    }catch(e){setError(mensaje(e));}
    finally{setGuardando(false);}
  }
  const filtrar=pagadores.filter(p=>p.key===pago?.pagador||normalizar(p.nombre).includes(normalizar(buscar)));
  const deshabilitarPago=guardando||bloqueaPago;
  const deshabilitarCuenta=guardando||bloqueaCuenta;
  return <section id="datos-pago" className="mb-2 border border-zinc-200 bg-white print:hidden">
    <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-100 px-3 py-1.5">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-700">Datos de pago</h2>
      <div className="flex gap-2 print:hidden">
        <button type="button" className={neutral} onClick={cancelar} disabled={guardando}>Cancelar</button>
        <button type="button" className={boton} onClick={guardar} disabled={!listo||cargando||guardando||(!cambioPago&&!cambioCuenta)||cambioBloqueado||(cambioTarifa&&!elegida)}>{guardando?"Guardando…":"Guardar"}</button>
      </div>
    </div>
    {cargando&&<p className="px-3 py-2 text-sm text-zinc-500">Consultando datos de pago V2…</p>}
    {error&&<p role="alert" className="border-y border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">{error}</p>}
    {listo&&cuenta&&originalCuenta&&<>
      {pago&&originalPago?<>
        <div className="grid grid-cols-2 lg:grid-cols-4">
          <Celda label="Cuota"><div className="py-1.5 text-sm font-medium">{euros(cambioTarifa&&elegida?elegida.Importe:originalPago.importe)}</div></Celda>
          <Celda label="Tarifa"><select aria-label="Tarifa" className={campo} disabled={guardando} value={pago.tarifa} onChange={e=>cambiarPago("tarifa",e.target.value)}>
            {!pago.tarifa&&<option value="">Sin tarifa · conservar</option>}
            {pago.tarifa&&!elegida&&<option value={pago.tarifa}>{originalPago.tarifaNombre||pago.tarifa}</option>}
            {tarifas.map(t=><option key={t.IDCuota} value={t.IDCuota}>{t.Descripcion||t.IDCuota} · {euros(t.Importe)}</option>)}
          </select></Celda>
          <Celda label="Forma de pago"><select aria-label="Forma de pago" className={campo} disabled={deshabilitarPago} value={pago.metodo} onChange={e=>setPago(p=>p?{...p,metodo:e.target.value,plazos:e.target.value==="Efectivo"?1:p.plazos}:p)}><option>Banco</option><option>Efectivo</option></select></Celda>
          <Celda label="Plazos"><select aria-label="Plazos" className={campo} disabled={deshabilitarPago||pago.metodo!=="Banco"} value={pago.metodo==="Banco"?pago.plazos:1} onChange={e=>cambiarPago("plazos",Number(e.target.value))}>{Array.from({length:10},(_,i)=><option key={i+1}>{i+1}</option>)}</select></Celda>
        </div>
        <Celda label="Pagador asignado">
          <div className="grid gap-1 sm:grid-cols-2">
            <input aria-label="Buscar pagador" className={campo} placeholder="Buscar por nombre o número…" value={buscar} onChange={e=>setBuscar(e.target.value)} disabled={deshabilitarPago||pago.extras.length>0}/>
            <select aria-label="Pagador asignado" className={campo} disabled={deshabilitarPago||pago.extras.length>0} value={pago.pagador} onChange={e=>cambiarPago("pagador",e.target.value)}>
              {!filtrar.some(p=>p.key===pago.pagador)&&<option value={pago.pagador}>{originalPago.pagadorNombre||pago.pagador}</option>}
              {filtrar.map(p=><option key={p.key} value={p.key}>{p.key===String(numcens)?"Él mismo · ":""}{p.nombre}</option>)}
            </select>
          </div>
        </Celda>
        {bloqueaPago&&<p className="border-b bg-amber-50 px-3 py-2 text-xs text-amber-900">Hay {euros(originalPago.reserva)} en remesas pendientes. No se puede cambiar forma de pago, plazos, pagador o reparto hasta resolverlas.</p>}
      </>:<p className="px-3 py-2 text-xs text-zinc-600">No hay una cuota activa editable. Puedes consultar o modificar la cuenta propia.</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
        <Celda label="IBAN de la cuenta propia"><input aria-label="IBAN de la cuenta propia" className={campo} value={cuenta.iban} onChange={e=>cambiarCuenta("iban",e.target.value)} disabled={deshabilitarCuenta} autoComplete="off"/></Celda>
        <Celda label="Titular de la cuenta propia"><input aria-label="Titular de la cuenta propia" className={campo} value={cuenta.titular} onChange={e=>cambiarCuenta("titular",e.target.value)} disabled={deshabilitarCuenta}/></Celda>
        <Celda label="NIF titular"><input aria-label="NIF titular" className={campo} value={cuenta.nif} onChange={e=>cambiarCuenta("nif",e.target.value)} disabled={deshabilitarCuenta}/></Celda>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs">
        <span className="text-zinc-600">Cuenta propia utilizada por {originalCuenta.socios} socio(s) activos de banco.</span>
        <button type="button" className="text-red-900 underline disabled:opacity-40" disabled={deshabilitarCuenta} onClick={()=>setCuenta(c=>c?{...c,titular:[texto(socio.Nombre),texto(socio.Apellidos)].filter(Boolean).join(" "),nif:texto(socio.NIF)}:c)}>Usar titular y NIF del socio</button>
      </div>
      {bloqueaCuenta&&<p className="bg-amber-50 px-3 py-2 text-xs text-amber-900">Cuenta bloqueada por recibos preparados o enviados. Puedes consultarla, pero no modificarla hasta resolverlos.</p>}
      {pago&&<div className="border-t border-zinc-200 p-3 text-sm">
        <div className="flex items-center justify-between"><h3 className="text-xs font-semibold uppercase text-zinc-600">Pagadores especiales</h3><span className="text-xs text-zinc-500">{pago.extras.length?porcentaje+"%":"Sin reparto"}</span></div>
        {pago.extras.map((x,i)=><div key={x.ID??"nuevo-"+i} className="mt-2 grid gap-2 border bg-zinc-50 p-2 sm:grid-cols-2 lg:grid-cols-4">
          <label>Titular<input className={campo} value={x.TitularCuenta||""} disabled={deshabilitarPago} onChange={e=>cambiarExtra(i,"TitularCuenta",e.target.value)}/></label>
          <label>NIF<input className={campo} value={x.NIF_TitularCuenta||""} disabled={deshabilitarPago} onChange={e=>cambiarExtra(i,"NIF_TitularCuenta",e.target.value)}/></label>
          <label>IBAN<input className={campo} value={x.IBAN||""} disabled={deshabilitarPago} onChange={e=>cambiarExtra(i,"IBAN",e.target.value)}/></label>
          <div className="flex items-end gap-1"><label className="min-w-0 flex-1">Porcentaje<input className={campo} type="number" min="0.01" max="100" step="0.01" value={x.Porcentaje} disabled={deshabilitarPago} onChange={e=>cambiarExtra(i,"Porcentaje",Number(e.target.value))}/></label><button type="button" className={neutral} disabled={deshabilitarPago} onClick={()=>cambiarPago("extras",pago.extras.filter((_,j)=>i!==j))}>Quitar</button></div>
        </div>)}
        {pago.metodo==="Banco"&&pago.extras.length<2&&<button type="button" className="mt-2 text-xs text-red-900 underline disabled:opacity-40" disabled={deshabilitarPago} onClick={()=>cambiarPago("extras",[...pago.extras,{TitularCuenta:"",NIF_TitularCuenta:"",IBAN:"",Porcentaje:pago.extras.length?100-Number(pago.extras[0].Porcentaje):100}])}>+ Añadir pagador especial</button>}
        {pago.extras.length>0&&<p className="mt-1 text-xs text-zinc-600">El reparto sustituye al pagador principal. Para cambiar el principal, retira primero el reparto.</p>}
        <label className="mt-3 block text-xs font-medium text-zinc-600">Observaciones<textarea className={campo} rows={2} maxLength={1000} value={pago.observaciones} disabled={guardando} onChange={e=>cambiarPago("observaciones",e.target.value)}/></label>
      </div>}
    </>}
  </section>;
}
