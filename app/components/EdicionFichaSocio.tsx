"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";
import EditorPagoFichaV2 from "@/app/components/EditorPagoFichaV2";
import LoteriaSocioDesplegable from "@/app/components/LoteriaSocioDesplegable";
import { datosCuentaParaFicha, ocultarIban } from "@/lib/presentacionV2";
import { etiquetaCategoriaCargo } from "@/lib/cargos";

type Objeto = Record<string, any>;
type Seccion = "personal" | "configuracion" | "pago";
type Props = {
  seccion: Seccion;
  numcens: number;
  estado: string;
  socio: Objeto;
  banco: Objeto | null;
  errorBanco?: string | null;
  ejercicioActivo?: number;
  formaPago: Objeto | null;
  cuota?: Objeto | null;
  textoPagador?: string;
  pagadoresExtra?: Objeto[];
  contabilidadV2?: boolean;
  actualizado?:()=>void;
  historialCargo?: { ID:number; Ejercicio:number; Cargo:string|null; CategoriaCargo:string|null } | null;
  errorCargo?: string|null;
  loteria?: { falla: number; virgen: number; navidad: number; nino: number; responsable: string };
};

const texto = (v: unknown) => v == null ? "" : String(v);
const fecha = (v: unknown) => texto(v).slice(0, 10);
const esSi = (v: unknown) => v === true || v === 1 || ["true", "si", "sí", "1", "s"].includes(texto(v).trim().toLowerCase());
const campoClase = "w-full min-w-0 border border-zinc-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-red-900";
const boton = "bg-red-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50";

const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
export default function EdicionFichaSocio(props:Props){
  if(props.seccion==="pago")return <ResumenPago {...props}/>;
  return <EdicionDatos {...props}/>;
}
function EdicionDatos({seccion,numcens,estado,socio,loteria,actualizado,historialCargo,errorCargo}:Props){
  const router = useRouter();
  const [editando, setEditando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const esBaja = texto(estado).toLowerCase() === "baja";

  const inicialPersonal = () => ({
    Nombre: texto(socio.Nombre), Apellidos: texto(socio.Apellidos),
    "FECHA de NACIMIENTO": fecha(socio["FECHA de NACIMIENTO"]),
    "Teléfono 1": texto(socio["Teléfono 1"]), "Teléfono 2": texto(socio["Teléfono 2"]),
    NIF: texto(socio.NIF), "Código Postal": texto(socio["Código Postal"]),
    Ciudad: texto(socio.Ciudad), Dirección: texto(socio.Dirección),
  });
  const inicialConfig = () => ({ Comision: texto(socio.Comision), SEXE: texto(socio.SEXE), CARREG: texto(historialCargo?.Cargo), CategoriaCargo: texto(historialCargo?.CategoriaCargo), EsBanda: esSi(socio.EsBanda), ConLoteria: esSi(socio.ConLoteria) });
  const [personal,setPersonal]=useState(inicialPersonal);
  const [config,setConfig]=useState(inicialConfig);
  function cancelar() {
    setPersonal(inicialPersonal()); setConfig(inicialConfig());
    setError(null); setEditando(false);
  }
  // Cabecera gris y valor debajo, como en Gestión económica.
  function bloque(etiqueta: string, contenido: React.ReactNode) {
    return <div className="min-w-0 h-full border-b border-r border-zinc-200">
      <div className="bg-zinc-50 px-3 pt-1.5 pb-0 text-[11px] font-semibold uppercase leading-tight text-zinc-600">{etiqueta}</div>
      <div className="min-w-0 px-3 pt-0.5 pb-1.5 text-sm leading-5 text-zinc-900 break-words">{contenido}</div>
    </div>;
  }
  function celda(etiqueta: string, valor: unknown, campo?: string, tipo: "personal" | "config" = "personal", inputType = "text") {
    const mapa = tipo === "personal" ? personal : config;
    const setter = tipo === "personal" ? setPersonal : setConfig;
    return <div key={etiqueta} className="min-w-0">{bloque(etiqueta,
      editando && campo ? <input aria-label={etiqueta} type={inputType} value={texto((mapa as Objeto)[campo])}
        onChange={e => setter((v: any) => ({ ...v, [campo]: e.target.value }))} className={campoClase}/>
        : (valor === "" || valor == null ? "-" : String(valor))
    )}</div>;
  }
  function cambios(original: Objeto, actual: Objeto): Objeto {
    const update: Objeto = {};
    for (const [key, val] of Object.entries(actual)) {
      if (texto(val) !== texto(original[key])) update[key] = texto(val).trim() || null;
    }
    return update;
  }
  async function guardar() {
    if (guardando) return;
    setGuardando(true); setError(null);
    try {
      if (seccion === "personal") {
        const update = cambios(inicialPersonal(), personal);
        if (Object.keys(update).length) {
          // Mantener el control de NIF duplicado, sin actualizar las otras secciones.
          if (Object.prototype.hasOwnProperty.call(update, "NIF") && update.NIF && !texto(update.NIF).toUpperCase().startsWith("FN")) {
            const nif = texto(update.NIF).replace(/[^A-Za-z0-9]/g, "").toUpperCase();
            const {data, error: err} = await supabase.from("SOCIOS").select("NUMCENS,NIF").neq("NUMCENS", numcens);
            if (err) throw err;
            if ((data || []).some((s: any) => texto(s.NIF).replace(/[^A-Za-z0-9]/g, "").toUpperCase() === nif)) throw new Error("Ese NIF ya existe en otro socio.");
          }
          const {error: err} = await supabase.from("SOCIOS").update(update).eq("NUMCENS", numcens);
          if (err) throw err;
        }
      } else if (seccion === "configuracion") {
        const original = inicialConfig();
        const update: Objeto = cambios({ Comision: original.Comision, SEXE: original.SEXE }, { Comision: config.Comision, SEXE: config.SEXE });
        if (config.EsBanda !== original.EsBanda) update.EsBanda = config.EsBanda;
        if (config.ConLoteria !== original.ConLoteria) update.ConLoteria = config.ConLoteria;
        const cambioCargo = config.CARREG !== original.CARREG || config.CategoriaCargo !== original.CategoriaCargo;
        if (cambioCargo && !historialCargo) throw new Error("No se puede guardar el cargo sin el historial del ejercicio activo.");
        if (cambioCargo || Object.keys(update).length) {
          if (historialCargo) {
            const {error:err} = await (supabase as any).rpc("contabilidad_v2_guardar_cargo",{
              p_numcens:numcens,p_ejercicio:historialCargo.Ejercicio,p_id_historial:historialCargo.ID,
              p_cargo:config.CARREG.trim()||null,p_categoria:config.CategoriaCargo||null,
              p_fecha:null,p_editar_fecha:false,p_config:update
            });
            if (err) throw err;
          } else {
            // Si falta historial, se pueden guardar los demás datos, nunca un cargo aislado.
            const {error:err}=await supabase.from("SOCIOS").update(update).eq("NUMCENS",numcens);
            if(err)throw err;
          }
        }
      }
      setEditando(false);
      actualizado?.();
      router.refresh();
    } catch (e: unknown) {
      const err = e as {
        message?: string;
        details?: string;
        hint?: string;
        code?: string;
      };
      
      console.error("ERROR GUARDANDO SOCIO:", {
        mensaje: err?.message ?? String(e),
        detalles: err?.details,
        sugerencia: err?.hint,
        codigo: err?.code,
        tipo: e?.constructor?.name,
      });
      
      setError(
        [err?.message, err?.details, err?.hint, err?.code]
          .filter(Boolean)
          .join(" · ") || "No se pudo guardar la ficha del socio"
      );
    }
    finally { setGuardando(false); }
  }
  const titulos = {
    personal: ["Datos personales", "Información principal del socio"],
    configuracion: ["Configuración socio", "Comisión, sexo, banda, cargo y lotería"],
    pago: ["Datos de pago", "Banco, forma de pago y cuota actual"],
  };
  return <section className="mb-2 border border-zinc-200 bg-white">
    <div className="flex items-center justify-between gap-2 bg-zinc-100 px-3 py-1.5">
      <div><h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-700">{titulos[seccion][0]}</h2>
        </div>
      {esBaja ? <span className="text-xs text-zinc-500">Socio dado de baja</span>
        : editando ? <div className="flex gap-2">
          <button type="button" disabled={guardando} onClick={cancelar} className="border border-zinc-300 bg-white px-3 py-1.5 text-sm">Cancelar</button>
          <button type="button" disabled={guardando} onClick={guardar} className={boton}>{guardando ? "Guardando..." : "Guardar"}</button>
        </div> : <button type="button" onClick={() => {setPersonal(inicialPersonal());setConfig(inicialConfig());setError(null); setEditando(true);}} className={boton}>Editar</button>}
    </div>
    {error && <div role="alert" className="border-y border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
    {seccion === "personal" && <>
      <div className="grid grid-cols-2 lg:grid-cols-4">
        {celda("F. nacimiento", socio["FECHA de NACIMIENTO"] ? new Date(socio["FECHA de NACIMIENTO"]).toLocaleDateString("es-ES") : "-", "FECHA de NACIMIENTO", "personal", "date")}
        {celda("Teléfono 1", socio["Teléfono 1"], "Teléfono 1")}
        {celda("Teléfono 2", socio["Teléfono 2"], "Teléfono 2")}
        {celda("NIF", socio.NIF, "NIF")}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,2.5fr)_minmax(0,0.8fr)_minmax(0,1.3fr)]">
        {celda("Dirección", socio.Dirección, "Dirección")}
        {celda("C. postal", socio["Código Postal"], "Código Postal")}
        {celda("Ciudad", socio.Ciudad, "Ciudad")}
      </div>
      {editando && <div className="grid gap-2 border-t border-zinc-200 p-2 md:grid-cols-2">
        <label className="text-sm text-zinc-600">Nombre<input value={personal.Nombre} onChange={e=>setPersonal(s=>({...s,Nombre:e.target.value}))} className={campoClase}/></label>
        <label className="text-sm text-zinc-600">Apellidos<input value={personal.Apellidos} onChange={e=>setPersonal(s=>({...s,Apellidos:e.target.value}))} className={campoClase}/></label>
      </div>}
    </>}
    {seccion === "configuracion" && <>
      {errorCargo&&<p role="alert" className="px-3 py-1 text-xs text-red-900">{errorCargo}</p>}
      <div className="grid grid-cols-2 lg:grid-cols-6 [&>*]:min-w-0">
        {bloque("Comisión", editando
          ? <select aria-label="Comisión" value={config.Comision} onChange={e=>setConfig(a=>({...a, Comision:e.target.value}))} className={campoClase}>
              <option value="">-</option>
              <option value="MAY">MAY</option>
              <option value="INF">INF</option>
              {config.Comision && !["MAY", "INF"].includes(config.Comision) && <option value={config.Comision}>{config.Comision}</option>}
            </select>
          : (socio.Comision || "-"))}
        {bloque("Sexo", editando
          ? <select aria-label="Sexo" value={config.SEXE} onChange={e=>setConfig(a=>({...a,SEXE:e.target.value}))} className={campoClase}><option value="">-</option><option value="H">H</option><option value="M">M</option></select>
          : (socio.SEXE || "-"))}
        {bloque("Banda", editando
          ? <select aria-label="Banda" value={config.EsBanda ? "si" : "no"} onChange={e=>setConfig(a=>({...a, EsBanda:e.target.value === "si"}))} className={campoClase}><option value="si">Sí</option><option value="no">No</option></select>
          : (esSi(socio.EsBanda) ? "Sí" : "No"))}
        {bloque("Cargo", editando
          ? <input aria-label="Cargo" maxLength={120} disabled={!historialCargo} value={config.CARREG} onChange={e=>setConfig(a=>({...a,CARREG:e.target.value}))} className={campoClase}/>
          : (historialCargo?.Cargo || "—"))}
        {bloque("Categoría", editando
          ? <select aria-label="Categoría" disabled={!historialCargo} value={config.CategoriaCargo} onChange={e=>setConfig(a=>({...a,CategoriaCargo:e.target.value}))} className={campoClase}>
             <option value="">Sin categoría</option><option value="REPRESENTATIVO">Representativo</option><option value="DIRECTIVO">Directivo</option><option value="VOCAL">Vocal</option>
            </select>
          : etiquetaCategoriaCargo(historialCargo?.CategoriaCargo))}
        {bloque("Lotería", editando
          ? <select aria-label="Lotería" value={config.ConLoteria ? "si" : "no"} onChange={e=>setConfig(a=>({...a, ConLoteria:e.target.value === "si"}))} className={campoClase}><option value="si">Sí</option><option value="no">No</option></select>
          : <div className="min-w-0 [&>div]:!border-0 [&>div]:!rounded-none [&>div]:!shadow-none [&>div]:!p-0 [&>div]:!bg-transparent [&>div>div:first-child]:hidden [&>div>div:nth-child(2)]:!p-0">
              <LoteriaSocioDesplegable conLoteria={esSi(socio.ConLoteria)} falla={loteria?.falla || 0} virgen={loteria?.virgen || 0}
                navidad={loteria?.navidad || 0} nino={loteria?.nino || 0} responsable={loteria?.responsable || "-"} numcens={numcens}/>
            </div>)}
      </div>
    </>}
  </section>;
}

function ResumenPago({numcens,estado,socio,banco,errorBanco,ejercicioActivo,cuota,formaPago,textoPagador,pagadoresExtra=[],actualizado}:Props){
  const [editando,setEditando]=useState(false);
  const e=Number(ejercicioActivo??cuota?.Ejercicio??formaPago?.Ejercicio??0),activo=texto(estado).trim().toLowerCase()==="activo";
  if(editando)return <EditorPagoFichaV2 numcens={numcens} ejercicio={e}
    editarCuota={activo&&!!cuota?.IDCuotaV2} socio={socio}
    cancelar={()=>setEditando(false)} guardado={()=>{setEditando(false);actualizado?.();}}/>;
  const cuenta=datosCuentaParaFicha(socio,banco);
  const bloque=(label:string,value:unknown)=><div className="min-w-0 border-b border-r border-zinc-200"><div className="bg-zinc-50 px-3 pt-1.5 pb-0 text-[11px] font-semibold uppercase leading-tight text-zinc-600">{label}</div><div className="break-words px-3 pt-0.5 pb-1.5 text-sm leading-5">{value==null||value===""?"—":String(value)}</div></div>;
  return <section id="datos-pago" className="mb-2 border border-zinc-200 bg-white"><div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-100 px-3 py-1.5"><h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-700">Datos de pago</h2><div className="flex flex-wrap gap-2 print:hidden"><button type="button" className={boton} disabled={!Number.isSafeInteger(e)||e<=0} onClick={()=>setEditando(true)}>Editar</button></div></div>
    {errorBanco && <p role="alert" className="px-3 py-1 text-xs text-red-900">No se ha podido consultar la cuenta: {errorBanco}</p>}
    <div className="grid grid-cols-2 lg:grid-cols-4">{bloque("Cuota",cuota?.Importe!=null?Number(cuota.Importe).toLocaleString("es-ES",{style:"currency",currency:"EUR"}):null)}{bloque("Tarifa",cuota?.Descripcion||cuota?.IDCuota)}{bloque("Forma de pago",formaPago?.Metodo)}{bloque("Plazos",formaPago?.NumeroPlazos)}</div>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">{bloque("Pagador asignado",textoPagador)}{bloque("IBAN de la cuenta propia",cuenta.iban)}{bloque("Titular de la cuenta propia",cuenta.titular)}{bloque("NIF titular",cuenta.nif)}</div>
    {formaPago?.Observaciones&&bloque("Observaciones",formaPago.Observaciones)}
    {pagadoresExtra.length>0&&<div><div className="bg-zinc-50 px-3 pt-1.5 pb-0 text-[11px] font-semibold uppercase leading-tight text-zinc-600">Pagadores especiales</div>{pagadoresExtra.map((p,i)=><div key={p.ID??i} className="border-b px-3 py-1.5 text-sm"><b>{Number(p.Porcentaje||0)}%</b> · {p.TitularCuenta||"—"} · {ocultarIban(p.IBAN)||"—"}</div>)}</div>}
    {!activo&&<p className="px-3 py-2 text-xs text-zinc-600">Socio de baja: se conserva la cuota histórica. La cuenta propia puede seguir siendo utilizada por otros socios.</p>}
  </section>;
}
