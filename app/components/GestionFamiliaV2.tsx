"use client";

import { useState, useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";
import { consultarResumenV2 } from "@/lib/contabilidadV2";

const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
type Socio = { NUMCENS:number; Nombre?:string; Apellidos?:string; Estado?:string };
type Familia = { ID_Familia:number; Nombre_Familia?:string; Titular_NUMCENS:number|null };
type Cuota = { IDCuotaV2:number; NUMCENS:number; Nombre?:string; Apellidos?:string; IDCuota:string|null; Importe:number; Metodo:string|null; NumeroPlazos:number|null; NUMCENS_Pagador:number|null; IDPagadorExterno:number|null; PagadoresExtra?:unknown[]; PagadorNombre?:string; Descripcion?:string; ID_Familia?:number|null; EstadoSocio?:string };
type Tarifa = { IDCuota:string; Descripcion?:string; Importe:number };
type Opcion = { id:string; nombre:string };
type Contexto = { ejercicio:number; idFamilia:number; titular:number|null; miembros:Socio[]; cuotas:Cuota[] };
const btn="border border-zinc-300 bg-white px-3 py-2 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40";
const primary="bg-red-900 px-4 py-2 text-sm font-medium text-white hover:bg-red-950 disabled:opacity-40";
const small="rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-900 hover:bg-red-100";
const campo="w-full border border-zinc-300 bg-white px-2 py-2 text-sm";
const euros=(v:unknown)=>Number(v||0).toLocaleString("es-ES",{style:"currency",currency:"EUR"});
const norm=(v:unknown)=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const nombre=(s:Socio)=>`${s.Apellidos||""}, ${s.Nombre||""} · Nº ${s.NUMCENS}`;
const activo=(s:Socio)=>norm(s.Estado)==="activo";
const clavePagador=(c:Cuota)=>c.IDPagadorExterno!=null?"externo-"+c.IDPagadorExterno:String(c.NUMCENS_Pagador??c.NUMCENS);
const cuentaRepartida=(c?:Cuota)=>Boolean(c?.PagadoresExtra?.length);
const errorTexto=(e:unknown)=>e && typeof e==="object" && "message" in e ? String(e.message) : String(e);
async function rpc(funcion:string, args:Record<string,unknown>) {
  const {data,error}=await (supabase as any).rpc(funcion,args);
  if(error)throw error;
  return data;
}

function Modal({titulo,cerrar,ocupado,children}:{titulo:string;cerrar:()=>void;ocupado:boolean;children:ReactNode}) {
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4 text-left" role="dialog" aria-modal="true" aria-label={titulo}>
    <div className="flex max-h-[90vh] w-full max-w-3xl flex-col border border-zinc-200 bg-white shadow-xl">
      <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3">
        <h2 className="font-semibold text-red-900">{titulo}</h2>
        <button type="button" className={btn} onClick={cerrar} disabled={ocupado}>Cerrar</button>
      </div>
      <div className="overflow-y-auto p-4">{children}</div>
    </div>
  </div>;
}

function Buscador({opciones,valor,onChange,etiqueta,deshabilitado=false}:{opciones:Opcion[];valor:string;onChange:(v:string)=>void;etiqueta:string;deshabilitado?:boolean}) {
  const [buscar,setBuscar]=useState("");
  const filtradas=opciones.filter(o=>norm(o.nombre).includes(norm(buscar))||o.id===valor);
  return <div className="space-y-1">
    <label className="block text-xs font-medium text-zinc-600">{etiqueta}</label>
    {!deshabilitado&&<input aria-label={"Buscar "+etiqueta} className={campo} placeholder="Buscar por nombre o número…" value={buscar} onChange={e=>setBuscar(e.target.value)}/>}
    <select aria-label={etiqueta} className={campo} value={valor} disabled={deshabilitado} onChange={e=>onChange(e.target.value)}>
      <option value="">Seleccionar…</option>
      {filtradas.map(o=><option key={o.id} value={o.id}>{o.nombre}</option>)}
      {valor&&!filtradas.some(o=>o.id===valor)&&<option value={valor}>{valor}</option>}
    </select>
  </div>;
}

function useCatalogos(ejercicio:number, cargarFamilias:boolean, cargarTarifas:boolean) {
  const [data,setData]=useState<{pagadores:Opcion[];familias:Familia[];tarifas:Tarifa[];socios:Socio[];error:string|null;cargando:boolean}>({pagadores:[],familias:[],tarifas:[],socios:[],error:null,cargando:true});
  useEffect(()=>{
    let vigente=true;
    async function cargar(){
      try{
        const [s,e,f,t]=await Promise.all([
          supabase.from("SOCIOS").select("NUMCENS,Nombre,Apellidos,Estado,ID_Familia").order("Apellidos").range(0,9999),
          supabase.from("PAGADORES_EXTERNOS").select("IDPagadorExterno,Nombre,Apellidos").eq("Activo",true).order("Apellidos").range(0,9999),
          cargarFamilias?supabase.from("FAMILIAS").select("ID_Familia,Nombre_Familia,Titular_NUMCENS").order("Nombre_Familia").range(0,9999):Promise.resolve({data:[],error:null}),
          cargarTarifas?supabase.from("TIPOS_CUOTA").select("IDCuota,Descripcion,Importe").eq("Ejercicio",ejercicio).order("Descripcion"):Promise.resolve({data:[],error:null})
        ]);
        if(s.error||e.error||f.error||t.error)throw s.error||e.error||f.error||t.error;
        const socios=(s.data||[]) as Socio[];
        const pagadores:Opcion[]=[...socios.map(x=>({id:String(x.NUMCENS),nombre:nombre(x)+(activo(x)?"":" (Baja)")})),...(e.data||[]).map((x:any)=>({id:"externo-"+x.IDPagadorExterno,nombre:"Externo · "+[x.Apellidos,x.Nombre].filter(Boolean).join(", ")}))];
        if(vigente)setData({pagadores,familias:(f.data||[]) as Familia[],tarifas:(t.data||[]) as Tarifa[],socios,error:null,cargando:false});
      }catch(e){if(vigente)setData(d=>({...d,error:errorTexto(e),cargando:false}));}
    }
    void cargar();
    return()=>{vigente=false;};
  },[ejercicio,cargarFamilias,cargarTarifas]);
  return data;
}

export function FamiliaV2Acciones(props:Contexto) {
  const [modo,setModo]=useState<"trasladar"|"anadir"|null>(null);
  return <div className="flex flex-wrap gap-2 print:hidden">
    <button type="button" className={btn} disabled={!props.miembros.length} onClick={()=>setModo("trasladar")}>Trasladar miembros</button>
    <button type="button" className={primary} onClick={()=>setModo("anadir")}>+ Añadir miembro</button>
    {modo==="trasladar"&&<Trasladar {...props} cerrar={()=>setModo(null)}/>}
    {modo==="anadir"&&<Anadir {...props} cerrar={()=>setModo(null)}/>}
  </div>;
}

function Trasladar({ejercicio,idFamilia,titular,miembros,cuotas,cerrar}:Contexto&{cerrar:()=>void}) {
  const router=useRouter();
  const catalogos=useCatalogos(ejercicio,true,false);
  const [seleccion,setSeleccion]=useState<number[]>([]);
  const [destino,setDestino]=useState("");
  const [nuevoTitular,setNuevoTitular]=useState("");
  const [cambios,setCambios]=useState<Record<number,string>>({});
  const [guardando,setGuardando]=useState(false);
  const [error,setError]=useState("");
  const restantes=miembros.filter(s=>!seleccion.includes(Number(s.NUMCENS)));
  const necesitaTitular=restantes.length>=2&&(titular==null||seleccion.includes(titular));
  const familiaDestino=catalogos.familias.find(f=>Number(f.ID_Familia)===Number(destino));
  const opcionesFamilia=catalogos.familias.filter(f=>Number(f.ID_Familia)!==idFamilia&&f.Titular_NUMCENS!=null&&catalogos.socios.some(s=>Number(s.NUMCENS)===Number(f.Titular_NUMCENS)&&activo(s))).map(f=>({id:String(f.ID_Familia),nombre:`${f.Nombre_Familia||"Familia"} · Nº ${f.ID_Familia}`}));
  const incompleto=seleccion.some(n=>Object.prototype.hasOwnProperty.call(cambios,n)&&!cambios[n]);
  function alternar(n:number){
    setSeleccion(s=>s.includes(n)?s.filter(x=>x!==n):[...s,n]);
    setNuevoTitular("");
    setCambios(c=>{const copia={...c};delete copia[n];return copia;});
  }
  async function guardar(){
    if(guardando||!familiaDestino||!seleccion.length||incompleto||(necesitaTitular&&!nuevoTitular))return;
    const aviso=restantes.length<2?" La familia de origen quedará sin miembros asignados; si queda uno, pasará a socio sin familia.":"";
    if(!confirm("¿Trasladar "+seleccion.length+" miembro(s)? Se mantienen sus cuotas, pagos y plazos."+aviso))return;
    setGuardando(true);setError("");
    try{
      const payload:Record<string,unknown>={};
      for(const n of seleccion){
        if(!Object.prototype.hasOwnProperty.call(cambios,n))continue;
        const c=cuotas.find(q=>Number(q.NUMCENS)===n);
        if(!c)throw new Error("No se encontró la cuota V2 del socio "+n);
        payload[String(n)]={nuevo:cambios[n],anterior:clavePagador(c),metodo:c.Metodo,plazos:c.NumeroPlazos};
      }
      await rpc("contabilidad_v2_trasladar_familia",{p_ejercicio:ejercicio,p_origen:idFamilia,p_destino:Number(destino),p_miembros:seleccion,
        p_miembros_esperados:miembros.map(s=>Number(s.NUMCENS)),p_titular_origen:titular,p_titular_destino:familiaDestino.Titular_NUMCENS,
        p_nuevo_titular:necesitaTitular?Number(nuevoTitular):null,p_cambios_pagador:payload});
      cerrar();
      if(restantes.length<2)router.push("/familias/"+destino);
      router.refresh();
    }catch(e){setError(errorTexto(e));}finally{setGuardando(false);}
  }
  return <Modal titulo="Trasladar miembros" cerrar={cerrar} ocupado={guardando}>
    <div className="space-y-4">
      <div className="border border-zinc-200">
        <div className="flex items-center justify-between bg-zinc-100 px-3 py-2 text-sm font-medium">Miembros de origen
          <button type="button" className="text-xs text-red-900 underline" disabled={guardando} onClick={()=>{setSeleccion(seleccion.length===miembros.length?[]:miembros.map(s=>Number(s.NUMCENS)));setCambios({});setNuevoTitular("");}}>{seleccion.length===miembros.length?"Quitar selección":"Seleccionar todos"}</button>
        </div>
        {miembros.map(s=><label key={s.NUMCENS} className="flex items-center gap-2 border-t border-zinc-100 px-3 py-2 text-sm">
          <input type="checkbox" checked={seleccion.includes(Number(s.NUMCENS))} onChange={()=>alternar(Number(s.NUMCENS))} disabled={guardando}/>
          <span>{nombre(s)}{Number(s.NUMCENS)===titular?" · Titular":""}{activo(s)?"":" · Baja"}</span>
        </label>)}
      </div>
      {necesitaTitular&&<Buscador etiqueta="Nuevo titular de origen" opciones={restantes.filter(activo).map(s=>({id:String(s.NUMCENS),nombre:nombre(s)}))} valor={nuevoTitular} onChange={setNuevoTitular} deshabilitado={guardando}/>}
      <Buscador etiqueta="Familia de destino" opciones={opcionesFamilia} valor={destino} onChange={setDestino} deshabilitado={guardando}/>
      {seleccion.length>0&&<div className="border border-zinc-200">
        <h3 className="bg-zinc-100 px-3 py-2 text-sm font-medium">Pagadores (se conservan salvo cambio expreso)</h3>
        {seleccion.map(n=>{
          const c=cuotas.find(q=>Number(q.NUMCENS)===n),s=miembros.find(m=>Number(m.NUMCENS)===n);
          const editable=!!c&&!!s&&activo(s)&&!cuentaRepartida(c);
          return <div key={n} className="space-y-2 border-t border-zinc-100 p-3 text-sm">
            <div className="flex justify-between gap-2"><span>{s?nombre(s):n} · {cuentaRepartida(c)?"Pago repartido":c?.PagadorNombre||"Sin cuota"}</span>
              {editable&&<button type="button" className="text-xs text-red-900 underline" disabled={guardando} onClick={()=>setCambios(a=>{const b={...a};if(Object.prototype.hasOwnProperty.call(b,n))delete b[n];else b[n]=clavePagador(c!);return b;})}>{Object.prototype.hasOwnProperty.call(cambios,n)?"Mantener actual":"Cambiar pagador"}</button>}
            </div>
            {editable&&Object.prototype.hasOwnProperty.call(cambios,n)&&<Buscador etiqueta={"Nuevo pagador de "+n} opciones={catalogos.pagadores} valor={cambios[n]} onChange={v=>setCambios(a=>({...a,[n]:v}))} deshabilitado={guardando}/>}
          </div>;
        })}
      </div>}
      {seleccion.length>0&&restantes.length<2&&<p className="border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">La familia de origen quedará vacía. Si queda un único socio, se quedará sin familia; conserva cuota y pagador.</p>}
      <p className="text-xs text-zinc-500">Cambiar pagador no modifica método ni plazos. Si ya hay recibos preparados, primero resuelve esa remesa. Las tarifas se conservan; puedes editarlas después.</p>
      {(error||catalogos.error)&&<p role="alert" className="border border-red-200 bg-red-50 p-2 text-sm text-red-900">{error||catalogos.error}</p>}
      <div className="flex justify-end"><button type="button" className={primary} disabled={guardando||catalogos.cargando||!!catalogos.error||!destino||!seleccion.length||incompleto||(necesitaTitular&&!nuevoTitular)} onClick={guardar}>{guardando?"Trasladando…":"Trasladar miembros"}</button></div>
    </div>
  </Modal>;
}

function Anadir({ejercicio,idFamilia,cerrar}:Contexto&{cerrar:()=>void}){
  const router=useRouter(); const [lista,setLista]=useState<Cuota[]>([]); const [seleccion,setSeleccion]=useState("");const [cargando,setCargando]=useState(true);const [guardando,setGuardando]=useState(false);const [error,setError]=useState("");
  useEffect(()=>{let vigente=true;
    consultarResumenV2(supabase,ejercicio).then(r=>{if(!vigente)return;if(r.error)setError(r.error.message);else setLista(r.data.filter(c=>c.ID_Familia==null&&norm(c.EstadoSocio)==="activo"));setCargando(false);}).catch(e=>{if(vigente){setError(errorTexto(e));setCargando(false);}});
    return()=>{vigente=false;};
  },[ejercicio]);
  const c=lista.find(q=>String(q.NUMCENS)===seleccion);
  async function guardar(){if(!c||guardando)return;if(!confirm("¿Añadir al socio conservando su cuota, pagos y pagador?"))return;setGuardando(true);setError("");
    try{await rpc("contabilidad_v2_anadir_miembro",{p_ejercicio:ejercicio,p_familia:idFamilia,p_numcens:Number(seleccion)});cerrar();router.refresh();}catch(e){setError(errorTexto(e));}finally{setGuardando(false);}
  }
  return <Modal titulo="Añadir miembro" cerrar={cerrar} ocupado={guardando}><div className="space-y-3">
    <Buscador etiqueta="Socio activo sin familia" opciones={lista.map(x=>({id:String(x.NUMCENS),nombre:nombre(x)}))} valor={seleccion} onChange={setSeleccion} deshabilitado={cargando||guardando}/>
    {c&&<div className="border bg-zinc-50 p-3 text-sm">{c.Descripcion||c.IDCuota} · {euros(c.Importe)} · {c.Metodo} · Pagador: {c.PagadorNombre||"-"}</div>}
    <p className="text-xs text-zinc-600">Solo se incorporan socios con cuota V2 existente. No se crea otra cuota ni se modifican pagos, tarifas o pagadores.</p>
    {error&&<p role="alert" className="bg-red-50 p-2 text-sm text-red-900">{error}</p>}
    <div className="flex justify-end"><button type="button" className={primary} disabled={!c||cargando||guardando} onClick={guardar}>{guardando?"Añadiendo…":"Añadir miembro"}</button></div>
  </div></Modal>;
}

export function MiembroV2Acciones({ejercicio,idFamilia,titular,miembros,socio,cuota}:{ejercicio:number;idFamilia:number;titular:number|null;miembros:Socio[];socio:Socio;cuota:Cuota|null}){
  const router=useRouter();const [editar,setEditar]=useState(false);const [ocupado,setOcupado]=useState(false);const esTitular=Number(socio.NUMCENS)===titular;
  async function titularCambiar(){if(ocupado||!confirm("¿Cambiar solo el titular? No se cambian pagadores ni cuotas."))return;setOcupado(true);
    try{await rpc("contabilidad_v2_cambiar_titular",{p_ejercicio:ejercicio,p_familia:idFamilia,p_titular_anterior:titular,p_numcens:Number(socio.NUMCENS)});router.refresh();}catch(e){alert(errorTexto(e));}finally{setOcupado(false);}
  }
  async function quitar(){if(ocupado||!confirm("¿Quitar de la familia? Se conservan cuota, pagos y pagador."+(miembros.length<=2?" Si queda un único socio, también pasará a socio sin familia.":"")))return;setOcupado(true);
    try{const r=await rpc("contabilidad_v2_quitar_miembro",{p_ejercicio:ejercicio,p_familia:idFamilia,p_numcens:Number(socio.NUMCENS),p_miembros_esperados:miembros.map(s=>Number(s.NUMCENS))});if(r?.origenVacio)router.push("/familias");router.refresh();}catch(e){alert(errorTexto(e));}finally{setOcupado(false);}
  }
  return <div className="flex flex-wrap justify-end gap-2 print:hidden">
    {activo(socio)&&cuota&&<button className={small} type="button" disabled={ocupado} onClick={()=>setEditar(true)}>Editar</button>}
    {esTitular?<span className="bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">Titular</span>:<>
      {activo(socio)&&<button className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-semibold text-zinc-700" type="button" disabled={ocupado} onClick={titularCambiar}>Cambiar</button>}
      <button className="rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-700" type="button" disabled={ocupado} onClick={quitar}>Quitar</button>
    </>}
    {editar&&cuota&&<EditarMiembro ejercicio={ejercicio} idFamilia={idFamilia} cuota={cuota} cerrar={()=>setEditar(false)}/>}
  </div>;
}
function EditarMiembro({ejercicio,idFamilia,cuota:c,cerrar}:{ejercicio:number;idFamilia:number;cuota:Cuota;cerrar:()=>void}){
  const router=useRouter();const cat=useCatalogos(ejercicio,false,true);
  const [tarifa,setTarifa]=useState(c.IDCuota||"");const [metodo,setMetodo]=useState(norm(c.Metodo)==="banco"?"Banco":"Efectivo");
  const [plazos,setPlazos]=useState(c.NumeroPlazos||1);const [pagador,setPagador]=useState(clavePagador(c));const [ocupado,setOcupado]=useState(false);const [error,setError]=useState("");
  const repartido=cuentaRepartida(c);const t=cat.tarifas.find(t=>t.IDCuota===tarifa);
  const pagadorAnterior=clavePagador(c);const cambiado=tarifa!==c.IDCuota||metodo!==c.Metodo||(metodo==="Banco"?plazos:1)!==c.NumeroPlazos||pagador!==pagadorAnterior;
  async function guardar(){if(ocupado||!t||!pagador||!cambiado)return;
    const importe=tarifa===c.IDCuota?c.Importe:t.Importe;
    if(!confirm("¿Guardar configuración del socio "+c.NUMCENS+"? Cuota anual: "+euros(importe)+". No se modifican los pagos históricos."))return;
    setOcupado(true);setError("");
    try{
      const externo=pagador.startsWith("externo-");
      await rpc("contabilidad_v2_editar_miembro",{p_ejercicio:ejercicio,p_familia:idFamilia,p_id_cuota:c.IDCuotaV2,
        p_tarifa:tarifa,p_tarifa_anterior:c.IDCuota,p_importe_anterior:c.Importe,p_importe_tarifa:t.Importe,
        p_metodo:metodo,p_plazos:metodo==="Banco"?plazos:1,p_metodo_anterior:c.Metodo,p_plazos_anteriores:c.NumeroPlazos,
        p_pagador:externo?null:Number(pagador),p_externo:externo?Number(pagador.slice(8)):null,
        p_pagador_anterior:c.IDPagadorExterno?null:Number(c.NUMCENS_Pagador??c.NUMCENS),p_externo_anterior:c.IDPagadorExterno});
      cerrar();router.refresh();
    }catch(e){setError(errorTexto(e));}finally{setOcupado(false);}
  }
  return <Modal titulo={"Editar cuota y pago · Socio "+c.NUMCENS} cerrar={cerrar} ocupado={ocupado}>
    <div className="space-y-3">
      <label className="block text-xs font-medium">Tarifa<select className={campo} value={tarifa} onChange={e=>setTarifa(e.target.value)} disabled={ocupado||cat.cargando}><option value="">Seleccionar…</option>
        {cat.tarifas.map(t=><option key={t.IDCuota} value={t.IDCuota}>{t.Descripcion||t.IDCuota} · {euros(t.Importe)}</option>)}
      </select></label>
      <div className="grid grid-cols-2 gap-3"><label className="text-xs font-medium">Forma de pago<select className={campo} value={metodo} onChange={e=>setMetodo(e.target.value)} disabled={ocupado||repartido}><option>Banco</option><option>Efectivo</option></select></label>
        {metodo==="Banco"&&<label className="text-xs font-medium">Plazos<select className={campo} value={plazos} onChange={e=>setPlazos(Number(e.target.value))} disabled={ocupado||repartido}>{Array.from({length:10},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label>}
      </div>
      {repartido?<p className="text-xs text-zinc-600">Pago repartido: aquí solo se puede modificar la tarifa.</p>:<Buscador etiqueta="Pagador" opciones={cat.pagadores} valor={pagador} onChange={setPagador} deshabilitado={ocupado||cat.cargando}/>}
      <p className="text-xs text-zinc-600">Si hay recibos pendientes incompatibles, la operación se cancela íntegramente. Para modificar solo el pagador, no cambies el método ni los plazos.</p>
      {(error||cat.error)&&<p role="alert" className="bg-red-50 p-2 text-sm text-red-900">{error||cat.error}</p>}
      <div className="flex justify-end"><button type="button" className={primary} disabled={ocupado||cat.cargando||!!cat.error||!t||!pagador||!cambiado} onClick={guardar}>{ocupado?"Guardando…":"Guardar"}</button></div>
    </div>
  </Modal>;
}
