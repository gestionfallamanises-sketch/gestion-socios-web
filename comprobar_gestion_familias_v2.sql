-- Ejecutar antes y después de un traslado real. Solo lectura.
WITH e AS (
  SELECT "Ejercicio" FROM public."EJERCICIOS" WHERE "Activo"=true
), resumen AS (
  SELECT c."IDCuota",c."NUMCENS",c."ImporteAnual",c."ID_Familia" AS familia_v2,
         s."ID_Familia" AS familia_ficha,v."PagadoCuotaNeto",v."GastosPendientes",v."Pendiente"
  FROM e JOIN contabilidad_v2."CUOTAS_V2" c ON c."Ejercicio"=e."Ejercicio"
  JOIN public."SOCIOS" s ON s."NUMCENS"=c."NUMCENS"
  JOIN contabilidad_v2."VISTA_SALDOS_V2" v ON v."IDCuota"=c."IDCuota"
)
SELECT count(*) AS "CuotasV2",
  count(*) FILTER(WHERE familia_v2 IS DISTINCT FROM familia_ficha) AS "FamiliasDescuadradas",
  (SELECT count(*) FROM public."SOCIOS" s CROSS JOIN e
     WHERE s."Estado"='Activo' AND NOT EXISTS (SELECT 1 FROM contabilidad_v2."CUOTAS_V2" c WHERE c."NUMCENS"=s."NUMCENS" AND c."Ejercicio"=e."Ejercicio")) AS "ActivosSinCuota",
  COALESCE(sum("ImporteAnual"),0) AS "TotalCuotas",
  COALESCE(sum("PagadoCuotaNeto"),0) AS "PagadoCuotaNeto",
  COALESCE(sum("GastosPendientes"),0) AS "GastosPendientes",
  COALESCE(sum("Pendiente"),0) AS "Pendiente",
  (SELECT count(*) FROM contabilidad_v2."MOVIMIENTOS_V2" m JOIN resumen r ON r."IDCuota"=m."IDCuota") AS "Movimientos"
FROM resumen;
