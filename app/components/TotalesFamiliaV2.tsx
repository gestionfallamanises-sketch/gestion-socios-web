import { eurosFamilia, type totalesFamiliaV2 } from "@/lib/presentacionV2";

export default function TotalesFamiliaV2({ ejercicio, totales, compacto = false }: {
  ejercicio: number | null;
  totales: ReturnType<typeof totalesFamiliaV2>;
  compacto?: boolean;
}) {
  const celdas = compacto ? "px-3 py-2" : "px-5 py-4";
  const valor = compacto ? "mt-0.5 text-sm" : "mt-1 text-lg";
  return <div className="grid flex-1 grid-cols-2 divide-x divide-zinc-200 md:grid-cols-4">
    <div className={celdas}>
      <div className="text-xs uppercase text-zinc-500">Ejercicio</div>
      <div className={valor + " font-semibold text-zinc-900"}>{ejercicio || "—"}</div>
    </div>
    <div className={celdas}>
      <div className="text-xs uppercase text-zinc-500">Total cuotas</div>
      <div className={valor + " font-semibold tabular-nums text-zinc-900"}>{eurosFamilia(totales.cuotas)}</div>
    </div>
    <div className={celdas}>
      <div className="text-xs uppercase text-zinc-500">Total pagado</div>
      <div className={valor + " font-semibold tabular-nums text-green-700"}>{eurosFamilia(totales.pagado)}</div>
    </div>
    <div className={celdas}>
      <div className="text-xs uppercase text-zinc-500">Total pendiente</div>
      <div className={valor + " font-semibold tabular-nums " + (totales.pendiente > 0 ? "text-red-700" : "text-zinc-600")}>{eurosFamilia(totales.pendiente)}</div>
      {totales.aFavor > 0 && <div className="text-xs font-medium tabular-nums text-green-700">A favor: +{eurosFamilia(totales.aFavor)}</div>}
    </div>
  </div>;
}
