"use client";
import { EditarPagoSocioV2 } from "./EdicionPagoV2";
// Compatibilidad de enlaces antiguos: la única edición económica es la de V2.
export default function EditarConfiguracionSocio(props:{numcens:number;ejercicio:number|null;puedeEditar:boolean;[key:string]:unknown}){
  return <EditarPagoSocioV2 numcens={props.numcens} ejercicio={Number(props.ejercicio||0)} disabled={!props.puedeEditar} label="Editar cuota / pagador"/>;
}
