import { redirect } from "next/navigation";
export default async function EditarSocio({params}:{params:Promise<{numcens:string}>}){
  const {numcens}=await params;
  redirect(`/socios/${encodeURIComponent(numcens)}`);
}
