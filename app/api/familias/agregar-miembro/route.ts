import { NextResponse } from "next/server";
import { crearClienteServidorV2 } from "@/lib/supabaseServerV2";
export async function POST(request:Request){
  try{
    const {numcens,idFamilia}=await request.json();
    if(!Number.isSafeInteger(Number(numcens))||Number(numcens)<=0||!Number.isSafeInteger(Number(idFamilia))||Number(idFamilia)<=0)
      return NextResponse.json({error:"Socio o familia no válidos"},{status:400});
    const supabase=await crearClienteServidorV2();
    const {data:ejercicio,error:e}=await supabase.from("EJERCICIOS").select("Ejercicio").eq("Activo",true).single();
    if(e)throw e;
    const {error}=await (supabase as any).rpc("contabilidad_v2_anadir_miembro",{p_ejercicio:Number(ejercicio.Ejercicio),p_familia:Number(idFamilia),p_numcens:Number(numcens)});
    if(error)throw error;
    return NextResponse.json({ok:true});
  }catch(e:any){return NextResponse.json({error:e?.message||"No se ha podido añadir el miembro"},{status:e?.code==="42501"?403:400});}
}
