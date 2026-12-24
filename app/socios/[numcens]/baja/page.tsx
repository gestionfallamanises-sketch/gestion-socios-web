"use client";
import { useParams } from "next/navigation";
import CambioEstadoSocioV2 from "@/app/components/CambioEstadoSocioV2";
export default function Page(){
  const params=useParams();
  return <CambioEstadoSocioV2 numcens={Number(params.numcens)} alta={false}/>;
}
