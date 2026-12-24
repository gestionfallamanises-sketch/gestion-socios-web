"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";

const supabase=createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
const field="w-full min-w-0 border border-zinc-300 px-2 py-1.5 text-sm bg-white disabled:bg-zinc-100";
const action="bg-red-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40";
const neutral="border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-40";
const euros=(v:unknown)=>Number(v??0).toLocaleString("es-ES",{style:"currency",currency:"EUR"});
const normalizar=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const mensaje=(e:unknown)=>e instanceof Error?e.message:String(e);
async function rpc(nombre:string,args:Record<string,unknown>){const {data,error}=await supabase.rpc(nombre,args);if(error)throw new Error(error.message);return data;}
type Extra={ID?:number;TitularCuenta:string|null;IBAN:string|null;NIF_TitularCuenta:string|null;Porcentaje:number};
type Opcion={key:string;nombre:string};
type Tarifa={IDCuota:string;Descripcion:string|null;Importe:number|string};
type Pago={idCuota:number;numcens:number;familia:number|null;tarifa:string|null;tarifaNombre:string|null;importe:number;metodo:string;plazos:number;pagador:number|null;externo:number|null;pagadorNombre:string|null;observaciones:string|null;extras:Extra[];reserva:number};
type Cuenta={id:number;externo:boolean;bancoId?:number|null;nombre:string;apellidos?:string|null;titular?:string|null;iban:string|null;nif:string|null;reserva:boolean;socios:number};
function Modal({titulo,cerrar,ocupado,children}:{titulo:string;cerrar:()=>void;ocupado:boolean;children:ReactNode}){
  useEffect(()=>{const f=(e:KeyboardEvent)=>{if(e.key==="Escape"&&!ocupado)cerrar();};document.addEventListener("keydown",f);return()=>document.removeEventListener("keydown",f);},[cerrar,ocupado]);
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4 text-left" onClick={e=>{if(e.target===e.currentTarget&&!ocupado)cerrar();}}><section role="dialog" aria-modal="true" aria-label={titulo} className="max-h-[92vh] w-full max-w-3xl overflow-auto border border-zinc-300 bg-white p-4 shadow-xl"><header className="mb-3 flex items-center justify-between gap-3 border-b pb-3"><h2 className="text-base font-bold text-red-900">{titulo}</h2><button type="button" className={neutral} onClick={cerrar} disabled={ocupado}>Cerrar</button></header>{children}</section></div>;
}
function Aviso({error}:{error:string}){return error?<p role="alert" className="border border-red-200 bg-red-50 p-2 text-sm text-red-900">{error}</p>:null;}

export function EditarPagoSocioV2({numcens,ejercicio,disabled=false,onGuardado,label="Editar"}:{numcens:number;ejercicio:number;disabled?:boolean;onGuardado?:()=>void;label?:string}){
  const [abierto,setAbierto]=useState(false);
  return <><button type="button" className={action} disabled={disabled||!ejercicio} onClick={()=>setAbierto(true)}>{label}</button>{abierto&&<PagoModal numcens={numcens} ejercicio={ejercicio} cerrar={()=>setAbierto(false)} onGuardado={onGuardado}/>}</>;
}
function PagoModal({numcens,ejercicio,cerrar,onGuardado}:{numcens:number;ejercicio:number;cerrar:()=>void;onGuardado?:()=>void}){
  const router=useRouter();const [datos,setDatos]=useState<Pago|null>(null);const [tarifas,setTarifas]=useState<Tarifa[]>([]);const [pagadores,setPagadores]=useState<Opcion[]>([]);
  const [tarifa,setTarifa]=useState("");const [forma,setForma]=useState("Efectivo");const [plazos,setPlazos]=useState(1);const [pagador,setPagador]=useState("");const [buscar,setBuscar]=useState("");const [obs,setObs]=useState("");const [extras,setExtras]=useState<Extra[]>([]);
  const [cargando,setCargando]=useState(true);const [guardando,setGuardando]=useState(false);const [error,setError]=useState("");
  useEffect(()=>{let vigente=true;(async()=>{try{
    const [d,t,s,e]=await Promise.all([rpc("contabilidad_v2_datos_edicion_pago",{p_ejercicio:ejercicio,p_numcens:numcens}),
      supabase.from("TIPOS_CUOTA").select("IDCuota,Descripcion,Importe").eq("Ejercicio",ejercicio).order("Descripcion"),
      supabase.from("SOCIOS").select("NUMCENS,Nombre,Apellidos,Estado").order("Apellidos").range(0,9999),
      supabase.from("PAGADORES_EXTERNOS").select("IDPagadorExterno,Nombre,Apellidos,Activo").order("Apellidos").range(0,9999)]);
    if(t.error||s.error||e.error)throw new Error(t.error?.message||s.error?.message||e.error?.message||"No se pudieron cargar las opciones.");
    if(!d?.idCuota||!Array.isArray(d.extras))throw new Error("Respuesta V2 inválida.");
    if(!vigente)return;
    setDatos(d);setTarifas(t.data||[]);setPagadores([...(s.data||[]).map(x=>({key:String(x.NUMCENS),nombre:`${x.NUMCENS} · ${x.Apellidos||""}, ${x.Nombre||""}${x.Estado==="Baja"?" (baja)":""}`})),...(e.data||[]).filter(x=>x.Activo!==false).map(x=>({key:`externo-${x.IDPagadorExterno}`,nombre:`Externo · ${x.Apellidos||""}, ${x.Nombre||""}`}))]);
    setTarifa(d.tarifa??"");setForma(d.metodo);setPlazos(Number(d.plazos)||1);setPagador(d.externo!=null?`externo-${d.externo}`:String(d.pagador));setObs(d.observaciones||"");setExtras(d.extras);
  }catch(e){if(vigente)setError(mensaje(e));}finally{if(vigente)setCargando(false);}})();return()=>{vigente=false;};},[numcens,ejercicio]);
  const elegida=tarifas.find(t=>t.IDCuota===tarifa);
  const cambioExtras=!!datos&&JSON.stringify(datos.extras)!==JSON.stringify(extras);
  const cambioTarifa=!!datos&&tarifa!==(datos.tarifa??"");
  const claveActual=datos?.externo!=null?`externo-${datos.externo}`:String(datos?.pagador??"");
  const cambioForma=!!datos&&(forma!==datos.metodo||Number(forma==="Banco"?plazos:1)!==Number(datos.plazos));
  const cambioPaga=!!datos&&pagador!==claveActual;
  const cambiado=!!datos&&(cambioExtras||cambioTarifa||cambioForma||cambioPaga||obs.trim()!==(datos.observaciones||"").trim());
  const bloqueado=!!datos&&Number(datos.reserva)>0&&(cambioExtraForma());
  function cambioExtraForma(){return cambioExtras||cambioForma||cambioPaga;}
  const filtrados=pagadores.filter(p=>p.key===pagador||normalizar(p.nombre).includes(normalizar(buscar)));
  const porcentaje=extras.reduce((a,x)=>a+Math.round(Number(x.Porcentaje||0)*100),0)/100;
  function cambiarExtra(i:number,k:keyof Extra,v:string|number){setExtras(a=>a.map((x,j)=>i===j?{...x,[k]:v}:x));}
  async function guardar(){if(!datos||!cambiado||guardando||bloqueado||(cambioTarifa&&!elegida))return;setError("");
    if(extras.length>0&&(cambioExtras||cambioForma||cambioPaga)&&(forma!=="Banco"||porcentaje!==100||extras.some(x=>!x.TitularCuenta?.trim()||!x.IBAN?.trim()||!x.NIF_TitularCuenta?.trim()||!(x.Porcentaje>0)))){setError("Los pagadores especiales necesitan titular, IBAN, NIF y porcentajes que sumen 100%.");return;}
    if(cambioTarifa&&!window.confirm(`¿Cambiar la tarifa a ${elegida?.Descripcion||tarifa} (${euros(elegida?.Importe)})? No cambia los cobros históricos.`))return;
    setGuardando(true);try{
      await rpc("contabilidad_v2_guardar_config_pago",{p_ejercicio:ejercicio,p_numcens:numcens,p_esperado:datos,p_deseado:{tarifa:tarifa||null,importeTarifa:elegida?.Importe??null,metodo:forma,plazos:forma==="Banco"?plazos:1,pagador:pagador.startsWith("externo-")?null:Number(pagador),externo:pagador.startsWith("externo-")?Number(pagador.slice(8)):null,observaciones:obs,...(cambioExtras?{extras}:{})}});
      cerrar();onGuardado?.();router.refresh();
    }catch(e){setError(mensaje(e));}finally{setGuardando(false);}
  }
  return <Modal titulo={`Cuota y pagador · Socio ${numcens}`} cerrar={cerrar} ocupado={guardando}><div className="space-y-3 text-sm">
    {cargando&&<p className="text-zinc-500">Consultando V2…</p>}<Aviso error={error}/>
    {datos&&<>
      <div className="flex flex-wrap gap-4 border bg-zinc-50 p-2"><span>Cuota actual: <b>{euros(datos.importe)}</b></span><span>En remesas: <b>{euros(datos.reserva)}</b></span>{cambioTarifa&&<span>Nueva cuota: <b>{euros(elegida?.Importe)}</b></span>}</div>
      <div className="grid gap-3 sm:grid-cols-2"><label className="sm:col-span-2">Tarifa<select className={field} disabled={guardando} value={tarifa} onChange={e=>setTarifa(e.target.value)}>{!tarifa&&<option value="">Sin tarifa · conservar</option>}{tarifa&&!elegida&&<option value={tarifa}>Tarifa actual · {tarifa}</option>}{tarifas.map(t=><option key={t.IDCuota} value={t.IDCuota}>{t.Descripcion||t.IDCuota} · {euros(t.Importe)}</option>)}</select></label>
        <label>Forma de pago<select className={field} disabled={guardando} value={forma} onChange={e=>{setForma(e.target.value);if(e.target.value==="Efectivo")setPlazos(1);}}><option>Banco</option><option>Efectivo</option></select></label>
        {forma==="Banco"&&<label>Plazos<select className={field} disabled={guardando} value={plazos} onChange={e=>setPlazos(Number(e.target.value))}>{Array.from({length:10},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label>}
        <label className="sm:col-span-2">Pagador principal<input className={field} value={buscar} onChange={e=>setBuscar(e.target.value)} placeholder="Buscar por nombre o número…" disabled={guardando||extras.length>0}/><select className={field} value={pagador} onChange={e=>setPagador(e.target.value)} disabled={guardando||extras.length>0}>{!filtrados.some(p=>p.key===pagador)&&<option value={pagador}>{datos.pagadorNombre||pagador}</option>}{filtrados.map(p=><option key={p.key} value={p.key}>{p.key===String(numcens)?"Él mismo · ":""}{p.nombre}</option>)}</select></label>
      </div>
      <div className="border p-3"><div className="mb-2 flex items-center justify-between"><h3 className="font-medium">Pagadores especiales</h3><span className="text-xs text-zinc-600">{extras.length?`${porcentaje}% del recibo`:"Sin reparto"}</span></div>
      {extras.map((x,i)=><div key={x.ID??`nuevo-${i}`} className="mb-2 grid gap-2 border bg-zinc-50 p-2 sm:grid-cols-2"><label>Titular<input className={field} value={x.TitularCuenta||""} onChange={e=>cambiarExtra(i,"TitularCuenta",e.target.value)} disabled={guardando}/></label><label>NIF<input className={field} value={x.NIF_TitularCuenta||""} onChange={e=>cambiarExtra(i,"NIF_TitularCuenta",e.target.value)} disabled={guardando}/></label><label>IBAN<input className={field} value={x.IBAN||""} onChange={e=>cambiarExtra(i,"IBAN",e.target.value)} disabled={guardando}/></label><div className="flex items-end gap-2"><label className="flex-1">Porcentaje<input className={field} type="number" min="0.01" max="100" step="0.01" value={x.Porcentaje} onChange={e=>cambiarExtra(i,"Porcentaje",Number(e.target.value))} disabled={guardando}/></label><button type="button" className={neutral} onClick={()=>setExtras(a=>a.filter((_,j)=>i!==j))} disabled={guardando}>Quitar</button></div></div>)}
      {forma==="Banco"&&extras.length<2&&<button type="button" className="text-xs text-red-900 underline" disabled={guardando} onClick={()=>setExtras(a=>[...a,{TitularCuenta:"",NIF_TitularCuenta:"",IBAN:"",Porcentaje:a.length?100-Number(a[0].Porcentaje):100}])}>+ Añadir pagador especial</button>}
      {extras.length>0&&<p className="mt-1 text-xs text-zinc-600">El reparto sustituye al pagador principal en las remesas. Para cambiar el principal, retira primero el reparto.</p>}</div>
      <label className="block">Observaciones<textarea className={field} maxLength={1000} value={obs} onChange={e=>setObs(e.target.value)} disabled={guardando}/></label>
      {bloqueado&&<p className="border border-amber-200 bg-amber-50 p-2 text-amber-900">Hay recibos pendientes. Retira su línea del borrador o resuelve la remesa enviada antes de cambiar forma de pago o pagador.</p>}
      <div className="flex justify-end gap-2"><button className={neutral} type="button" onClick={cerrar} disabled={guardando}>Cancelar</button><button type="button" className={action} disabled={!cambiado||guardando||bloqueado||(cambioTarifa&&!elegida)} onClick={guardar}>{guardando?"Guardando…":"Guardar"}</button></div>
    </>}
  </div></Modal>;
}

export function EditarCuentaPagadorV2({ejercicio,pagador,externo,disabled=false,label="Editar cuenta",onGuardado}:{ejercicio:number;pagador?:number|null;externo?:number|null;disabled?:boolean;label?:string;onGuardado?:()=>void}){
  const [abierto,setAbierto]=useState(false);return <><button className={neutral} type="button" disabled={disabled||!ejercicio||((pagador==null)===(externo==null))} onClick={()=>setAbierto(true)}>{label}</button>{abierto&&<CuentaModal ejercicio={ejercicio} pagador={pagador??null} externo={externo??null} cerrar={()=>setAbierto(false)} onGuardado={onGuardado}/>}</>;
}
function CuentaModal({ejercicio,pagador,externo,cerrar,onGuardado}:{ejercicio:number;pagador:number|null;externo:number|null;cerrar:()=>void;onGuardado?:()=>void}){
  const router=useRouter();const [datos,setDatos]=useState<Cuenta|null>(null);const [form,setForm]=useState({nombre:"",apellidos:"",titular:"",nif:"",iban:""});const [error,setError]=useState("");const [cargando,setCargando]=useState(true);const [guardando,setGuardando]=useState(false);
  const [original,setOriginal]=useState("");
  useEffect(()=>{let vigente=true;rpc("contabilidad_v2_datos_cuenta_pagador",{p_ejercicio:ejercicio,p_pagador:pagador,p_externo:externo}).then((d:Cuenta)=>{if(!vigente)return;setDatos(d);const f={nombre:d.nombre||"",apellidos:d.apellidos||"",titular:d.titular||"",nif:d.nif||"",iban:d.iban||""};setForm(f);setOriginal(JSON.stringify(f));}).catch(e=>{if(vigente)setError(mensaje(e));}).finally(()=>{if(vigente)setCargando(false);});return()=>{vigente=false;};},[ejercicio,pagador,externo]);
  const cambio=original!==JSON.stringify(form);
  async function guardar(){if(!datos||datos.reserva||guardando||!cambio)return;setGuardando(true);setError("");try{await rpc("contabilidad_v2_guardar_cuenta_pagador",{p_ejercicio:ejercicio,p_pagador:pagador,p_externo:externo,p_esperado:datos,p_deseado:form});cerrar();onGuardado?.();router.refresh();}catch(e){setError(mensaje(e));}finally{setGuardando(false);}}
  return <Modal titulo={externo!=null?"Cuenta del pagador externo":"Cuenta bancaria · Socio "+pagador} cerrar={cerrar} ocupado={guardando}><div className="space-y-3 text-sm">{cargando&&<p>Consultando cuenta…</p>}<Aviso error={error}/>{datos&&<>
    <div className="border bg-zinc-50 p-2"><b>{datos.nombre} {datos.apellidos||""}</b><p className="text-xs text-zinc-600">Esta cuenta se usa para {datos.socios} socio(s) activos de banco. Las remesas históricas no cambian.</p></div>
    {datos.reserva&&<p className="border border-amber-200 bg-amber-50 p-2 text-amber-900">Hay recibos preparados o enviados de este pagador. Resuelve primero esas remesas.</p>}
    <div className="grid gap-3 sm:grid-cols-2">{datos.externo?<><label>Nombre<input className={field} value={form.nombre} onChange={e=>setForm(a=>({...a,nombre:e.target.value}))} disabled={guardando||datos.reserva}/></label><label>Apellidos<input className={field} value={form.apellidos} onChange={e=>setForm(a=>({...a,apellidos:e.target.value}))} disabled={guardando||datos.reserva}/></label></>:<label className="sm:col-span-2">Titular de la cuenta<input className={field} value={form.titular} onChange={e=>setForm(a=>({...a,titular:e.target.value}))} disabled={guardando||datos.reserva}/></label>}
      <label>NIF<input className={field} value={form.nif} onChange={e=>setForm(a=>({...a,nif:e.target.value}))} disabled={guardando||datos.reserva}/></label><label>IBAN<input className={field} value={form.iban} onChange={e=>setForm(a=>({...a,iban:e.target.value}))} disabled={guardando||datos.reserva}/></label></div>
    <div className="flex justify-end gap-2"><button className={neutral} type="button" onClick={cerrar} disabled={guardando}>Cancelar</button><button className={action} type="button" onClick={guardar} disabled={!cambio||guardando||datos.reserva}>{guardando?"Guardando…":"Guardar cuenta"}</button></div>
  </>}</div></Modal>;
}

export function AplicarFormaPagadorV2({ejercicio,pagador,externo,socios,disabled=false,onGuardado}:{ejercicio:number;pagador:number|null;externo:number|null;socios:{NUMCENS:number;Nombre?:string;Apellidos?:string;Metodo?:string;NumeroPlazos?:number}[];disabled?:boolean;onGuardado?:()=>void}){
  const router=useRouter();const [abierto,setAbierto]=useState(false);const [seleccion,setSeleccion]=useState<number[]>([]);const [metodo,setMetodo]=useState("Banco");const [plazos,setPlazos]=useState(10);const [ocupado,setOcupado]=useState(false);const [error,setError]=useState("");
  function abrir(){setSeleccion([]);setError("");setMetodo(socios[0]?.Metodo==="Efectivo"?"Efectivo":"Banco");setPlazos(socios[0]?.NumeroPlazos||10);setAbierto(true);}
  async function guardar(){if(!seleccion.length||ocupado)return;if(!confirm(`¿Aplicar ${metodo}${metodo==="Banco"?` · ${plazos} plazos`:""} a ${seleccion.length} socio(s)? No se modifican las tarifas ni los cobros.`))return;setOcupado(true);setError("");try{
    const esperados=await Promise.all(seleccion.map(n=>rpc("contabilidad_v2_datos_edicion_pago",{p_ejercicio:ejercicio,p_numcens:n})));
    await rpc("contabilidad_v2_aplicar_forma_pagador",{p_ejercicio:ejercicio,p_pagador:pagador,p_externo:externo,p_seleccion:esperados,p_metodo:metodo,p_plazos:metodo==="Banco"?plazos:1});setAbierto(false);onGuardado?.();router.refresh();
  }catch(e){setError(mensaje(e));}finally{setOcupado(false);}}
  return <><button type="button" className={neutral} disabled={disabled||!socios.length} onClick={abrir}>Cambiar forma a socios</button>{abierto&&<Modal titulo="Aplicar forma de pago a socios seleccionados" cerrar={()=>setAbierto(false)} ocupado={ocupado}><div className="space-y-3 text-sm"><div className="grid grid-cols-2 gap-3"><label>Método<select className={field} value={metodo} onChange={e=>setMetodo(e.target.value)} disabled={ocupado}><option>Banco</option><option>Efectivo</option></select></label>{metodo==="Banco"&&<label>Plazos<select className={field} value={plazos} onChange={e=>setPlazos(Number(e.target.value))} disabled={ocupado}>{Array.from({length:10},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label>}</div><button type="button" className="text-xs text-red-900 underline" onClick={()=>setSeleccion(a=>a.length===socios.length?[]:socios.map(s=>Number(s.NUMCENS)))} disabled={ocupado}>{seleccion.length===socios.length?"Desmarcar todos":"Seleccionar todos"}</button><div className="max-h-64 overflow-auto border">{socios.map(s=><label key={s.NUMCENS} className="flex items-center gap-2 border-b p-2"><input type="checkbox" checked={seleccion.includes(Number(s.NUMCENS))} onChange={e=>setSeleccion(a=>e.target.checked?[...a,Number(s.NUMCENS)]:a.filter(n=>n!==Number(s.NUMCENS)))} disabled={ocupado}/>{s.NUMCENS} · {s.Apellidos}, {s.Nombre}<span className="ml-auto text-xs text-zinc-500">{s.Metodo} {s.NumeroPlazos||""}</span></label>)}</div><Aviso error={error}/><p className="text-xs text-zinc-600">Si alguno tiene recibos pendientes incompatibles, se cancela la operación completa.</p><div className="flex justify-end"><button className={action} type="button" onClick={guardar} disabled={ocupado||!seleccion.length}>{ocupado?"Guardando…":`Aplicar a ${seleccion.length} socio(s)`}</button></div></div></Modal>}</>;
}
