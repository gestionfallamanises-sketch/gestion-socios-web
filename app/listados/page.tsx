"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Sidebar from "../components/Sidebar";
import { createBrowserClient } from "@supabase/ssr";
import { consultarResumenV2 } from "@/lib/contabilidadV2";
import { EditarPagoSocioV2, EditarCuentaPagadorV2, AplicarFormaPagadorV2 } from "@/app/components/EdicionPagoV2";

import EditarCargoHistorial from "../components/EditarCargoHistorial";
import * as XLSX from "xlsx-js-style";

const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

function LinkSocio({ numcens, children }: { numcens: any; children: any }) {
  return (
    <Link
      href={`/socios/${numcens}`}
      className="font-medium text-red-900 hover:underline"
    >
      {children}
    </Link>
  );
}

function normalizarTexto(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export default function ListadosPage() {
    const [listado, setListado] = useState("");
    const [busquedaSocio, setBusquedaSocio] = useState("");
    const [filtroSexo, setFiltroSexo] = useState("TODOS");
const [filtroComision, setFiltroComision] = useState("TODAS");
const [orden, setOrden] = useState("NOMBRE");
    const [socios, setSocios] = useState<any[]>([]);
const [error, setError] = useState<string | null>(null);
const [cuotas, setCuotas] = useState<any[]>([]);
const [familiasListado, setFamiliasListado] = useState<any[]>([]);
const [filtroGrupoFamilia, setFiltroGrupoFamilia] = useState("TODOS");
const [cargandoCuotas, setCargandoCuotas] = useState(true);
const [errorCuotas, setErrorCuotas] = useState<string | null>(null);
const [ejercicios, setEjercicios] = useState<any[]>([]);
const [ejercicioSeleccionado, setEjercicioSeleccionado] = useState<number | null>(null);
const [filtroTipoCuota, setFiltroTipoCuota] = useState("TODOS");
const [filtroPendiente, setFiltroPendiente] = useState("TODOS");
const [filtroFormaPago, setFiltroFormaPago] = useState("TODAS");
const [filtroEstadoCuota, setFiltroEstadoCuota] = useState("TODOS");
const [filtroMetodoPagador, setFiltroMetodoPagador] = useState("TODOS");
const [filtroIBAN, setFiltroIBAN] = useState("TODOS");
const [fechaNacimientoDesde, setFechaNacimientoDesde] = useState("");
const [fechaNacimientoHasta, setFechaNacimientoHasta] = useState("");
const [cargos, setCargos] = useState<any[]>([]);
const [filtroCategoriaCargo, setFiltroCategoriaCargo] = useState("TODOS");
const [ordenCargos, setOrdenCargos] = useState<
  "NOMBRE_ASC" | "NOMBRE_DESC" | "CARGO_ASC" | "CARGO_DESC"
>("NOMBRE_ASC");
const [ejercicioActivo, setEjercicioActivo] = useState<number | null>(null);
const [recargarCargos, setRecargarCargos] = useState(0);
const [recargarPagoV2, setRecargarPagoV2] = useState(0);
const actualizarPagoV2 = () => setRecargarPagoV2(n => n + 1);

useEffect(() => {
  async function fetchSocios() {
    const [
      { data: antiguedadData, error: antiguedadError },
      { data: sociosData, error: sociosError },
      { data: familiasData, error: familiasError },
    ] = await Promise.all([
      supabase
        .from("SOCIOS_ANTIGUEDAD_CALCULADA")
        .select(`
          NUMCENS,
          Nombre,
          Apellidos,
          Estado,
          Comision,
          SEXE,
          Antiguedad_Calculada,
          Antiguedad_Meses_Total,
          Antiguedad_Orden,
          "FECHA de NACIMIENTO",
          ConLoteria,
          NumPapeletas,
          PapeletasFalla,
          PapeletasVirgen,
          PapeletasNavidad,
          PapeletasNino,
          EsBanda
        `),

      supabase
        .from("SOCIOS")
        .select(`
          NUMCENS,
          Nombre,
          Apellidos,
          ID_Familia,
          "Teléfono 1",
          "Teléfono 2",
          "FECHA de NACIMIENTO"
        `),

      supabase
        .from("FAMILIAS")
        .select(`
          ID_Familia,
          Nombre_Familia,
          Titular_NUMCENS
        `),
    ]);

    if (antiguedadError || sociosError || familiasError) {
      setError(
        antiguedadError?.message ||
          sociosError?.message ||
          familiasError?.message ||
          "Error al cargar los socios"
      );
      return;
    }

    const datosSocios = sociosData || [];
    const familias = familiasData || [];
    setFamiliasListado(familias);

    function obtenerTelefono(socio: any) {
      return (
        socio?.["Teléfono 1"]?.trim() ||
        socio?.["Teléfono 2"]?.trim() ||
        ""
      );
    }

    function esAdulto(fechaNacimiento: string | null) {
      if (!fechaNacimiento) return false;

      const nacimiento = new Date(`${fechaNacimiento}T00:00:00`);
      const hoy = new Date();

      let edad = hoy.getFullYear() - nacimiento.getFullYear();

      const mes = hoy.getMonth() - nacimiento.getMonth();

      if (
        mes < 0 ||
        (mes === 0 && hoy.getDate() < nacimiento.getDate())
      ) {
        edad--;
      }

      return edad >= 18;
    }

    const sociosConTelefono = (antiguedadData || []).map((socio) => {
      const datosSocio = datosSocios.find(
        (s) => Number(s.NUMCENS) === Number(socio.NUMCENS)
      );

      const telefonoPropio = obtenerTelefono(datosSocio);
      const datosFamilia = { ID_Familia: datosSocio?.ID_Familia ?? null };

      if (telefonoPropio) {
        return {
          ...socio,
          ...datosFamilia,
          TelefonoListado: telefonoPropio,
          OrigenTelefono: "Propio",
          ContactoTelefono: `${socio.Nombre || ""} ${
            socio.Apellidos || ""
          }`.trim(),
        };
      }

      if (!datosSocio?.ID_Familia) {
        return {
          ...socio,
          ...datosFamilia,
          TelefonoListado: "",
          OrigenTelefono: "",
          ContactoTelefono: "",
        };
      }

      const familia = familias.find(
        (f) =>
          Number(f.ID_Familia) === Number(datosSocio.ID_Familia)
      );

      const titular = datosSocios.find(
        (s) =>
          Number(s.NUMCENS) === Number(familia?.Titular_NUMCENS)
      );

      const telefonoTitular = obtenerTelefono(titular);

      if (telefonoTitular) {
        return {
          ...socio,
          ...datosFamilia,
          TelefonoListado: telefonoTitular,
          OrigenTelefono: "Titular",
          ContactoTelefono: `${titular?.Nombre || ""} ${
            titular?.Apellidos || ""
          }`.trim(),
        };
      }

      const otroAdulto = datosSocios.find(
        (s) =>
          Number(s.ID_Familia) === Number(datosSocio.ID_Familia) &&
          Number(s.NUMCENS) !== Number(socio.NUMCENS) &&
          Number(s.NUMCENS) !== Number(titular?.NUMCENS) &&
          esAdulto(s["FECHA de NACIMIENTO"]) &&
          obtenerTelefono(s)
      );

      const telefonoFamiliar = obtenerTelefono(otroAdulto);

      if (telefonoFamiliar) {
        return {
          ...socio,
          ...datosFamilia,
          TelefonoListado: telefonoFamiliar,
          OrigenTelefono: "Familiar",
          ContactoTelefono: `${otroAdulto?.Nombre || ""} ${
            otroAdulto?.Apellidos || ""
          }`.trim(),
        };
      }

      return {
        ...socio,
        ...datosFamilia,
        TelefonoListado: "",
        OrigenTelefono: "",
        ContactoTelefono: "",
      };
    });

    setSocios(sociosConTelefono);
  }

  fetchSocios();
}, []);

useEffect(() => {
    async function fetchEjercicios() {
      const { data, error } = await supabase
        .from("EJERCICIOS")
        .select("*")
        .order("Ejercicio", { ascending: false });
  
      if (error) {
        setError(error.message);
        return;
      }
  
      setEjercicios(data || []);

      const activo = (data || []).find(
        (ejercicio) => ejercicio.Activo === true
      );
      
      setEjercicioActivo(activo?.Ejercicio ?? null);
  
      if (data && data.length > 0) {
        setEjercicioSeleccionado(activo?.Ejercicio ?? data[0].Ejercicio);
      }
    }
  
    fetchEjercicios();
  }, []);

  useEffect(() => {
    let vigente = true;
    setCuotas([]);
    setErrorCuotas(null);
    setCargandoCuotas(true);
    if (!ejercicioSeleccionado) return;
    async function fetchCuotas() {
      const { data, error } = await consultarResumenV2(supabase,Number(ejercicioSeleccionado));
      if (!vigente) return;
      if (error) setErrorCuotas(error.message);
      else setCuotas(data.filter(c => normalizarTexto(String(c.EstadoSocio||""))==="activo"));
      setCargandoCuotas(false);
    }
    void fetchCuotas();
    return () => { vigente=false; };
  }, [ejercicioSeleccionado, recargarPagoV2]);

  useEffect(() => {
    async function fetchCargos() {
      if (!ejercicioSeleccionado) return;
  
      const { data, error } = await supabase
        .from("HISTORIAL_SOCIOS")
        .select(`
          ID,
          NUMCENS,
          Ejercicio,
          Cargo,
          CategoriaCargo
        `)
        .eq("Ejercicio", ejercicioSeleccionado)
        .order("NUMCENS", { ascending: true });
  
      if (error) {
        setError(error.message);
        return;
      }
  
      setCargos(data || []);
    }
  
    fetchCargos();
  }, [ejercicioSeleccionado, recargarCargos]);

  function abreviarAntiguedad(texto: string | null) {
    if (!texto) return "-";
  
    return texto
      .replace(" años", " A")
      .replace(" año", " A")
      .replace(" meses", " M")
      .replace(" mes", " M")
      .replace(" días", " D")
      .replace(" día", " D");
  }

  // Solo cambia la etiqueta visible; conserva el ID completo para filtrar y consultar.
  function tipoCuotaVisible(tipo: unknown) {
    const c=cuotas.find(c=>String(c.IDCuota)===String(tipo));
    return c?.Descripcion || c?.CodigoCuota || String(tipo || "-").replace(/^\d{4}_/, "");
  }

  const sociosActivos = socios
  .filter((socio) => socio.Estado === "Activo")
  .sort((a, b) => {
    const nombreA = `${a.Apellidos || ""}, ${a.Nombre || ""}`.toLowerCase();
    const nombreB = `${b.Apellidos || ""}, ${b.Nombre || ""}`.toLowerCase();
    return nombreA.localeCompare(nombreB);
  });

const sociosBaja = socios
  .filter((socio) => socio.Estado === "Baja")
  .sort((a, b) => {
    const nombreA = `${a.Apellidos || ""}, ${a.Nombre || ""}`.toLowerCase();
    const nombreB = `${b.Apellidos || ""}, ${b.Nombre || ""}`.toLowerCase();
    return nombreA.localeCompare(nombreB);
  });
  
  const sociosBanda = socios
  .filter((socio) => socio.EsBanda === true && socio.Estado === "Activo")
  .sort((a, b) => {
    const nombreA = `${a.Apellidos || ""}, ${a.Nombre || ""}`.toLowerCase();
    const nombreB = `${b.Apellidos || ""}, ${b.Nombre || ""}`.toLowerCase();
    return nombreA.localeCompare(nombreB);
  });

  const sociosBase =
  listado === "ACTIVOS"
    ? sociosActivos
    : listado === "BAJAS"
    ? sociosBaja
    : listado === "BANDA"
    ? sociosBanda
    : [];

    const cuotasFiltradas = cuotas.filter((cuota) => {
      if (normalizarTexto(String(cuota.EstadoSocio||"")) !== "activo") return false;
    
      const coincideTipo =
        filtroTipoCuota === "TODOS" || cuota.IDCuota === filtroTipoCuota;
    
      const coincideEstado =
        filtroEstadoCuota === "TODOS" || cuota.EstadoPago === filtroEstadoCuota;
    
      const coincideFormaPago =
        filtroFormaPago === "TODAS" || cuota.Metodo === filtroFormaPago;
    
      const pendiente = Number(cuota.Pendiente || 0);
    
      const coincidePendiente =
        filtroPendiente === "TODOS" ||
        (filtroPendiente === "SI" && pendiente > 0) ||
        (filtroPendiente === "NO" && pendiente <= 0);
    
      const textoSocio = normalizarTexto(
        `${cuota.Apellidos || ""} ${cuota.Nombre || ""} ${cuota.NUMCENS || ""}`
      );
    
      const coincideBusqueda =
        normalizarTexto(busquedaSocio) === "" ||
        textoSocio.includes(normalizarTexto(busquedaSocio));
    
      return (
        coincideTipo &&
        coincideEstado &&
        coincideFormaPago &&
        coincidePendiente &&
        coincideBusqueda
      );
    });

       // Familias: el filtro selecciona GRUPOS completos, no filas individuales.
       // Buscar un miembro muestra todos los miembros y todas sus cuotas.
       const sociosPorNumero = new Map(socios.map((socio: any) => [Number(socio.NUMCENS), socio]));
       const familiasPorId = new Map(familiasListado.map((familia: any) => [Number(familia.ID_Familia), familia]));

       const cuotasConGrupo = cuotas.map((cuota: any) => {
         const socio = sociosPorNumero.get(Number(cuota.NUMCENS)) as any;
         const idOriginal = socio?.ID_Familia;
         const idFamilia = idOriginal == null || idOriginal === "" ? null : Number(idOriginal);
         const familia = idFamilia !== null ? familiasPorId.get(idFamilia) as any : null;
         // Un registro sin familia válida se muestra individualmente; nunca se descarta.
         const perteneceFamilia = idFamilia !== null && Number.isFinite(idFamilia) && !!familia;
         const grupoClave = perteneceFamilia ? `F-${idFamilia}` : `S-${cuota.NUMCENS}`;
         return {
           ...cuota,
           ID_Familia: perteneceFamilia ? idFamilia : null,
           Nombre_Familia: perteneceFamilia ? (familia?.Nombre_Familia || `Familia ${idFamilia}`) : "Sin familia",
           GrupoClave: grupoClave,
           EsFamilia: perteneceFamilia,
           PagadorFamilia: perteneceFamilia && Number(cuota.NUMCENS) === Number(familia?.Titular_NUMCENS)
             ? "Titular"
             : (cuota.NUMCENS_Pagador ?? (perteneceFamilia ? familia?.Titular_NUMCENS : cuota.NUMCENS) ?? "-"),
         };
       });

       const grupos = new Map<string, any[]>();
       cuotasConGrupo.forEach((cuota: any) => {
         const clave = cuota.GrupoClave as string;
         if (!grupos.has(clave)) grupos.set(clave, []);
         grupos.get(clave)!.push(cuota);
       });

       const busquedaFamilia = normalizarTexto(busquedaSocio);
       const cuotasFamiliaFiltradas = Array.from(grupos.entries())
         .filter(([, miembros]) => {
           const primero = miembros[0];
           if (filtroGrupoFamilia === "FAMILIAS" && !primero.EsFamilia) return false;
           if (filtroGrupoFamilia === "SIN_FAMILIA" && primero.EsFamilia) return false;

           // Los filtros determinan qué grupo aparece, pero no recortan sus miembros.
           const coincideFiltros = miembros.some((cuota: any) => {
             const pendiente = Number(cuota.Pendiente || 0);
             return (filtroTipoCuota === "TODOS" || cuota.IDCuota === filtroTipoCuota) &&
               (filtroEstadoCuota === "TODOS" || cuota.EstadoPago === filtroEstadoCuota) &&
               (filtroFormaPago === "TODAS" || cuota.Metodo === filtroFormaPago) &&
               (filtroPendiente === "TODOS" || (filtroPendiente === "SI" ? pendiente > 0 : pendiente <= 0));
           });
           const coincideBusqueda = !busquedaFamilia || miembros.some((cuota: any) =>
             normalizarTexto(`${cuota.ID_Familia ?? ""} ${cuota.Nombre_Familia} ${cuota.NUMCENS} ${cuota.Apellidos || ""} ${cuota.Nombre || ""}`)
               .includes(busquedaFamilia)
           );
           return coincideFiltros && coincideBusqueda;
         })
         .sort((a, b) => {
           const ca = a[1][0], cb = b[1][0];
           if (ca.EsFamilia !== cb.EsFamilia) return ca.EsFamilia ? -1 : 1;
           const nombreA = ca.EsFamilia ? ca.Nombre_Familia : `${ca.Apellidos || ""} ${ca.Nombre || ""}`;
           const nombreB = cb.EsFamilia ? cb.Nombre_Familia : `${cb.Apellidos || ""} ${cb.Nombre || ""}`;
           return String(nombreA).localeCompare(String(nombreB), "es", { sensitivity: "base" }) ||
             String(a[0]).localeCompare(String(b[0]), "es");
         })
         .flatMap(([, miembros]) => {
           const ordenados = [...miembros].sort((a: any, b: any) =>
             String(a.Apellidos || "").localeCompare(String(b.Apellidos || ""), "es", { sensitivity: "base" }) ||
             String(a.Nombre || "").localeCompare(String(b.Nombre || ""), "es", { sensitivity: "base" })
           );
           const totalCuotas = miembros.reduce((acc: number, c: any) => acc + Number(c.Importe || 0), 0);
           const totalPagado = miembros.reduce((acc: number, c: any) => acc + Number(c.TotalPagado || 0), 0);
           const totalPendiente = miembros.reduce((acc: number, c: any) => acc + Number(c.Pendiente || 0), 0);
           return ordenados.map((c: any, i: number) => ({
             ...c,
             PrimeroGrupo: i === 0,
             TotalGrupoCuotas: totalCuotas,
             TotalGrupoPagado: totalPagado,
             TotalGrupoPendiente: totalPendiente,
           }));
         });
       const totalFamiliasFiltradas = new Set(cuotasFamiliaFiltradas.filter((c: any) => c.EsFamilia).map((c: any) => c.GrupoClave)).size;
       const totalSinFamiliaFiltrados = new Set(cuotasFamiliaFiltradas.filter((c: any) => !c.EsFamilia).map((c: any) => c.GrupoClave)).size;

      const tiposCuota = Array.from(
        new Set(cuotas.map((cuota) => cuota.IDCuota).filter(Boolean))
      ).sort();
      
      const formasPago = Array.from(
        new Set(cuotas.map((cuota) => cuota.Metodo).filter(Boolean))
      ).sort();

      const estadosCuota = Array.from(
        new Set(cuotas.map((cuota) => cuota.EstadoPago).filter(Boolean))
      ).sort();

      const gruposPagadores = new Map<string,any>();
      for (const c of cuotas) {
        const extras = Array.isArray(c.PagadoresExtra) ? c.PagadoresExtra : [];
        const relaciones = extras.length ? extras.map((x:any)=>({
          clave:"extra:"+String(x.TitularCuenta||"").trim().toUpperCase()+":"+String(x.IBAN||"").replace(/\s/g,"").toUpperCase(),
          Pagador:"Repartido",NombrePagador:x.TitularCuenta,Metodo:c.Metodo,IBAN:x.IBAN,TitularCuenta:x.TitularCuenta,
        })) : [{
          clave:(c.IDPagadorExterno?"externo:"+c.IDPagadorExterno:"socio:"+(c.NUMCENS_Pagador??c.NUMCENS))+":"+c.Metodo,
          Pagador:c.IDPagadorExterno?"Externo "+c.IDPagadorExterno:(c.NUMCENS_Pagador??c.NUMCENS),
          NombrePagador:c.PagadorNombre,Metodo:c.Metodo,IBAN:c.IBANPagador,TitularCuenta:c.TitularCuentaPagador,
        }];
        for(const r of relaciones) {
          if (!gruposPagadores.has(r.clave)) gruposPagadores.set(r.clave,{...r,Socios:new Set<number>()});
          gruposPagadores.get(r.clave).Socios.add(Number(c.NUMCENS));
        }
      }
      const pagadores=Array.from(gruposPagadores.values()).map(p=>({...p,NumeroSocios:p.Socios.size})).sort((a,b)=>String(a.NombrePagador||"").localeCompare(String(b.NombrePagador||""),"es"));
      const pagadoresFiltrados = pagadores.filter((pagador) => {
        // Se conservan pagadores de baja que todavía pagan cuotas activas.
        const cumpleMetodo =
          filtroMetodoPagador === "TODOS" ||
          pagador.Metodo === filtroMetodoPagador;
      
        const cumpleIBAN =
          filtroIBAN === "TODOS" ||
          (filtroIBAN === "CON_IBAN" &&
            pagador.IBAN &&
            pagador.IBAN.trim() !== "") ||
          (filtroIBAN === "SIN_IBAN" &&
            (!pagador.IBAN || pagador.IBAN.trim() === ""));
      
        const textoPagador = normalizarTexto(
          `${pagador.NombrePagador || ""} ${pagador.Pagador || ""}`
        );
      
        const coincideBusqueda =
          normalizarTexto(busquedaSocio) === "" ||
          textoPagador.includes(normalizarTexto(busquedaSocio));
      
        return cumpleMetodo && cumpleIBAN && coincideBusqueda;
      });

      const pagadorSocios = cuotas.map(c=>{
        const extras=Array.isArray(c.PagadoresExtra)?c.PagadoresExtra:[];
        return {...c,PagadorVisible:extras.length?"Repartido":c.IDPagadorExterno?"Externo "+c.IDPagadorExterno:(c.NUMCENS_Pagador??c.NUMCENS),
          PagadorNombre:extras.length?extras.map((x:any)=>String(x.Porcentaje)+"% "+(x.TitularCuenta||"-")).join(" · "):c.PagadorNombre};
      })
  .filter((cuota) => {
    const socioRelacionado = socios.find(
      (socio) => Number(socio.NUMCENS) === Number(cuota.NUMCENS)
    );

    // El socio debe estar activo.
    // El pagador puede estar activo o de baja.
    if (
      !socioRelacionado ||
      socioRelacionado.Estado !== "Activo"
    ) {
      return false;
    }

    const coincideMetodo =
      filtroMetodoPagador === "TODOS" ||
      cuota.Metodo === filtroMetodoPagador;

    const textoBusqueda = normalizarTexto(
      `${cuota.PagadorNombre || ""} ${cuota.NUMCENS_Pagador || ""} ${cuota.Apellidos || ""} ${cuota.Nombre || ""} ${cuota.NUMCENS || ""}`
    );

    const coincideBusqueda =
      normalizarTexto(busquedaSocio) === "" ||
      textoBusqueda.includes(normalizarTexto(busquedaSocio));

    return coincideMetodo && coincideBusqueda;
  })
  .sort((a, b) => {
    const pagadorA = String(a.PagadorNombre || a.NUMCENS_Pagador || "");
    const pagadorB = String(b.PagadorNombre || b.NUMCENS_Pagador || "");

    const cmpPagador = pagadorA.localeCompare(pagadorB, "es");

    if (cmpPagador !== 0) return cmpPagador;

    const socioA = `${a.Apellidos || ""}, ${a.Nombre || ""}`;
    const socioB = `${b.Apellidos || ""}, ${b.Nombre || ""}`;

    return socioA.localeCompare(socioB, "es");
  });

const sociosMostrados = sociosBase
.filter((socio) => {
  const coincideSexo =
    filtroSexo === "TODOS" || socio.SEXE === filtroSexo;

  const coincideComision =
    filtroComision === "TODAS" || socio.Comision === filtroComision;

    const textoSocio = normalizarTexto(
      `${socio.Apellidos || ""} ${socio.Nombre || ""} ${socio.NUMCENS || ""}`
    );
    
    const coincideBusqueda =
      normalizarTexto(busquedaSocio) === "" ||
      textoSocio.includes(normalizarTexto(busquedaSocio));

  return coincideSexo && coincideComision && coincideBusqueda;
})
  .sort((a, b) => {
    if (orden === "NUMCENS") {
      return Number(a.NUMCENS || 0) - Number(b.NUMCENS || 0);
    }

    if (orden === "ANTIGUEDAD_DESC") {
      return (
        Number(b.Antiguedad_Orden || 0) -
        Number(a.Antiguedad_Orden || 0)
      );
    }
    
    if (orden === "ANTIGUEDAD_ASC") {
      return (
        Number(a.Antiguedad_Orden || 0) -
        Number(b.Antiguedad_Orden || 0)
      );
    }
    if (orden === "NACIMIENTO_ASC") {
      const fechaA = a["FECHA de NACIMIENTO"] || "9999-12-31";
      const fechaB = b["FECHA de NACIMIENTO"] || "9999-12-31";
    
      return fechaA.localeCompare(fechaB);
    }
    
    if (orden === "NACIMIENTO_DESC") {
      const fechaA = a["FECHA de NACIMIENTO"] || "";
      const fechaB = b["FECHA de NACIMIENTO"] || "";
    
      return fechaB.localeCompare(fechaA);
    }
    const nombreA = `${a.Apellidos || ""}, ${a.Nombre || ""}`.toLowerCase();
    const nombreB = `${b.Apellidos || ""}, ${b.Nombre || ""}`.toLowerCase();
    return nombreA.localeCompare(nombreB);
  });

  function tipoCuotaSocio(numcens: any) {
    const cuota = cuotas.find(
      (c) => Number(c.NUMCENS) === Number(numcens)
    );
  
    return cuota ? tipoCuotaVisible(cuota.IDCuota) : "-";
  }
  const cargosFiltrados = cargos
  .map((fila) => {
    const socio = socios.find(
      (s) => Number(s.NUMCENS) === Number(fila.NUMCENS)
    );

    return {
      ...fila,
      socio,
    };
  })
  .filter((fila) => {
    if (!fila.socio || fila.socio.Estado !== "Activo") {
      return false;
    }
    const coincideCategoria =
      filtroCategoriaCargo === "TODOS" ||
      fila.CategoriaCargo === filtroCategoriaCargo;
  
      const textoSocio = normalizarTexto(
        `${fila.socio?.Apellidos || ""} ${fila.socio?.Nombre || ""} ${fila.NUMCENS || ""}`
      );
      
      const coincideBusqueda =
        normalizarTexto(busquedaSocio) === "" ||
        textoSocio.includes(normalizarTexto(busquedaSocio));
  
    return coincideCategoria && coincideBusqueda;
  })

  .sort((a, b) => {
    if (ordenCargos === "CARGO_ASC") {
      return String(a.Cargo || "").localeCompare(
        String(b.Cargo || ""),
        "es",
        { sensitivity: "base" }
      );
    }
  
    if (ordenCargos === "CARGO_DESC") {
      return String(b.Cargo || "").localeCompare(
        String(a.Cargo || ""),
        "es",
        { sensitivity: "base" }
      );
    }
  
    const nombreA =
      `${a.socio?.Apellidos || ""}, ${a.socio?.Nombre || ""}`;
  
    const nombreB =
      `${b.socio?.Apellidos || ""}, ${b.socio?.Nombre || ""}`;
  
    if (ordenCargos === "NOMBRE_DESC") {
      return nombreB.localeCompare(nombreA, "es", {
        sensitivity: "base",
      });
    }
  
    return nombreA.localeCompare(nombreB, "es", {
      sensitivity: "base",
    });
  });

  // Usa los campos separados del socio cuando se conoce su NUMCENS.
  // Para pagadores externos, separa el texto solo si viene como "Apellidos, Nombre".
  function obtenerNombrePagador(pagador: any): { apellidos: string; nombre: string } {
    const socio = socios.find((s: any) =>
      Number(s.NUMCENS) === Number(pagador.Pagador)
    );
    if (socio) {
      return { apellidos: socio.Apellidos || "", nombre: socio.Nombre || "" };
    }
    const texto = String(pagador.NombrePagador || "").trim();
    const separador = texto.indexOf(",");
    if (separador >= 0) {
      return {
        apellidos: texto.slice(0, separador).trim(),
        nombre: texto.slice(separador + 1).trim(),
      };
    }
    // Evita adivinar los apellidos cuando no hay una separación fiable.
    return { apellidos: "", nombre: texto };
  }

  const listadoEconomico = ["CUOTAS","FAMILIAS","PAGADORES","PAGADOR_SOCIOS"].includes(listado);
  const noDisponible = listadoEconomico && (cargandoCuotas || !!errorCuotas);
  function exportarExcel() {
    if (noDisponible) return;
    let filas: any[] = [];
    let nombreArchivo = "listado.csv";
  
    if (listado === "FAMILIAS") {
      filas = cuotasFamiliaFiltradas.map((cuota: any) => ({
        "N.º familia": cuota.PrimeroGrupo && cuota.EsFamilia ? cuota.ID_Familia : "",
        Familia: cuota.PrimeroGrupo ? cuota.Nombre_Familia : "",
        Miembro: `${cuota.Apellidos || ""}, ${cuota.Nombre || ""} (${cuota.NUMCENS})`,
        Pagador: cuota.PagadorFamilia,
        Tipo: tipoCuotaVisible(cuota.IDCuota),
        "Cuota socio (€)": Number(cuota.Importe || 0),
        "Total grupo (€)": cuota.PrimeroGrupo ? Number(cuota.TotalGrupoCuotas.toFixed(2)) : "",
        "Pagado grupo (€)": cuota.PrimeroGrupo ? Number(cuota.TotalGrupoPagado.toFixed(2)) : "",
        "Pendiente grupo (€)": cuota.PrimeroGrupo ? Number(cuota.TotalGrupoPendiente.toFixed(2)) : "",
        "Forma pago": cuota.Metodo || "",
      }));
      nombreArchivo = `familias_y_sin_familia_${ejercicioSeleccionado || ""}.csv`;
    } else if (listado === "CUOTAS") {
      filas = cuotasFiltradas.map((cuota) => ({
        NUMCENS: cuota.NUMCENS || "",
        Apellidos: cuota.Apellidos || "",
        Nombre: cuota.Nombre || "",
        Tipo: tipoCuotaVisible(cuota.IDCuota),
        Importe: Number(cuota.Importe || 0).toFixed(2),
        Pagado: Number(cuota.TotalPagado || 0).toFixed(2),
        Pendiente: Number(cuota.Pendiente || 0).toFixed(2),
        "Forma pago": cuota.Metodo || "",
        Estado: cuota.EstadoPago || "",
      }));
  
      nombreArchivo = `cuotas_${ejercicioSeleccionado || ""}.csv`;
    
    } else if (listado === "NACIMIENTO") {
      filas = sociosNacimiento.map((socio) => ({
        NUMCENS: socio.NUMCENS || "",
        Apellidos: socio.Apellidos || "",
        Nombre: socio.Nombre || "",
        "Fecha nacimiento": socio["FECHA de NACIMIENTO"]
          ? new Date(
              `${socio["FECHA de NACIMIENTO"]}T00:00:00`
            ).toLocaleDateString("es-ES", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            })
          : "",
        Comisión: socio.Comision || "",
        Antigüedad: abreviarAntiguedad(
          socio.Antiguedad_Calculada
        ),
      }));
    
      nombreArchivo = "nacimiento.csv";

    } else if (listado === "PAGADORES") {
      filas = pagadoresFiltrados.map((pagador) => ({
        Pagador: pagador.Pagador || "",
        Apellidos: obtenerNombrePagador(pagador).apellidos,
        Nombre: obtenerNombrePagador(pagador).nombre,
        Método: pagador.Metodo || "",
        Titular: pagador.TitularCuenta || "",
        IBAN: pagador.IBAN || "",
        Socios: pagador.NumeroSocios || 0,
      }));
    
      nombreArchivo = "pagadores.csv";

    } else if (listado === "PAGADOR_SOCIOS") {
      filas = pagadorSocios.map((cuota) => ({
        "NUMCENS pagador":
          cuota.PagadorVisible ?? "",
        "Apellidos pagador": obtenerNombrePagador({
          Pagador: cuota.PagadorVisible,
          NombrePagador: cuota.PagadorNombre || `${cuota.Apellidos || ""}, ${cuota.Nombre || ""}`,
        }).apellidos,
        "Nombre pagador": obtenerNombrePagador({
          Pagador: cuota.PagadorVisible,
          NombrePagador: cuota.PagadorNombre || `${cuota.Apellidos || ""}, ${cuota.Nombre || ""}`,
        }).nombre,
        "NUMCENS socio":
          cuota.NUMCENS || "",
        "Apellidos socio": cuota.Apellidos || "",
        "Nombre socio": cuota.Nombre || "",
        Método:
          cuota.Metodo || "",
        Cuota:
          Number(cuota.Importe || 0).toFixed(2),
      }));
    
      nombreArchivo = "pagador_socios.csv";

    } else if (listado === "CARGOS") {
      filas = cargosFiltrados.map((fila) => ({
        NUMCENS: fila.NUMCENS || "",
        Apellidos: fila.socio?.Apellidos || "",
        Nombre: fila.socio?.Nombre || "",
        Comisión: fila.socio?.Comision || "",
        Cargo: fila.Cargo || "",
        Categoría:
          fila.CategoriaCargo === "REPRESENTATIVO"
            ? "Representativo"
            : fila.CategoriaCargo === "DIRECTIVO"
            ? "Directivo"
            : "Vocal",
      }));
    
      nombreArchivo = `cargos_${ejercicioSeleccionado || ""}.csv`;

    } else if (listado === "BANDA") {
      filas = sociosMostrados.map((socio) => ({
        NUMCENS: socio.NUMCENS || "",
        Apellidos: socio.Apellidos || "",
        Nombre: socio.Nombre || "",
        Comisión: socio.Comision || "",
        Sexo: socio.SEXE || "",
      }));
    
      nombreArchivo = "banda.csv";

    } else {
      filas = sociosMostrados.map((socio) => ({
        NUMCENS: socio.NUMCENS || "",
        Apellidos: socio.Apellidos || "",
        Nombre: socio.Nombre || "",
    
        ...((listado === "ACTIVOS" || listado === "BAJAS")
  ? {
      Teléfono: socio.TelefonoListado || "",
      "Origen teléfono":
        socio.OrigenTelefono === "Propio"
          ? "Propio"
          : socio.OrigenTelefono === "Titular"
          ? "Titular"
          : socio.OrigenTelefono === "Familiar"
          ? "Familiar"
          : "",
      Contacto: socio.ContactoTelefono || "",
    }
  : {}),
    
        "Fecha nacimiento": socio["FECHA de NACIMIENTO"]
          ? new Date(
              `${socio["FECHA de NACIMIENTO"]}T00:00:00`
            ).toLocaleDateString("es-ES", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            })
          : "",
    
        "Com/Sx": `${socio.Comision || "-"} / ${socio.SEXE || "-"}`,
    
        Antigüedad: abreviarAntiguedad(
          socio.Antiguedad_Calculada
        ),
      }));
    
      nombreArchivo =
        listado === "ACTIVOS"
          ? "socios_activos.csv"
          : listado === "BAJAS"
          ? "socios_baja.csv"
          : "listado.csv";
    }
  
    if (filas.length === 0) return;

const hoja = XLSX.utils.json_to_sheet(filas);

// Ajustar automáticamente el ancho de cada columna
const cabeceras = Object.keys(filas[0]);

hoja["!cols"] = cabeceras.map((cabecera) => {
  const anchoMaximo = Math.max(
    cabecera.length,
    ...filas.map((fila) =>
      String(fila[cabecera] ?? "").length
    )
  );

  return {
    wch: Math.min(anchoMaximo + 2, 45),
  };
});

// En Familias, enmarcar cada grupo con bordes reales en el archivo Excel.
// Solo cambia el aspecto de esta exportación, no los datos ni otros listados.
if (listado === "FAMILIAS") {
  const columnas = cabeceras.length;
  const borde = { style: "thin", color: { rgb: "64748B" } };
  const fondo = ["FFFFFF", "F1F5F9"];
  let grupo = -1;

  for (let i = 0; i < cuotasFamiliaFiltradas.length; i++) {
    const actual = cuotasFamiliaFiltradas[i];
    const anterior = cuotasFamiliaFiltradas[i - 1];
    const siguiente = cuotasFamiliaFiltradas[i + 1];
    const primera = !anterior || actual.GrupoClave !== anterior.GrupoClave;
    const ultima = !siguiente || actual.GrupoClave !== siguiente.GrupoClave;
    if (primera) grupo++;

    for (let c = 0; c < columnas; c++) {
      const direccion = XLSX.utils.encode_cell({ r: i + 1, c });
      const celda = hoja[direccion];
      if (!celda) continue;
      celda.s = {
        fill: { fgColor: { rgb: fondo[grupo % fondo.length] } },
        alignment: { vertical: "center" },
        font: primera && c < 2 ? { bold: true } : {},
        border: {
          ...(primera ? { top: borde } : {}),
          ...(ultima ? { bottom: borde } : {}),
          ...(c === 0 ? { left: borde } : {}),
          ...(c === columnas - 1 ? { right: borde } : {}),
        },
      };
    }
  }
  hoja["!rows"] = [{ hpt: 25 }, ...cuotasFamiliaFiltradas.map(() => ({ hpt: 22 }))];
  hoja["!freeze"] = { xSplit: 0, ySplit: 1 };
}

const libro = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(libro, hoja, "Listado");

XLSX.writeFile(
  libro,
  nombreArchivo.replace(".csv", ".xlsx")
);
  }

  const sociosNacimiento = socios
  .filter((socio) => {
    const fecha = socio["FECHA de NACIMIENTO"];
  
    if (!fechaNacimientoDesde || !fechaNacimientoHasta || !fecha) {
      return false;
    }
  
    const textoSocio = normalizarTexto(
      `${socio.Apellidos || ""} ${socio.Nombre || ""} ${socio.NUMCENS || ""}`
    );
  
    const coincideBusqueda =
      normalizarTexto(busquedaSocio) === "" ||
      textoSocio.includes(normalizarTexto(busquedaSocio));
  
    return (
      fecha >= fechaNacimientoDesde &&
      fecha <= fechaNacimientoHasta &&
      socio.Estado === "Activo" &&
      coincideBusqueda
    );
  })
  .sort((a, b) => {
    const nombreA = `${a.Apellidos || ""}, ${a.Nombre || ""}`.toLowerCase();
    const nombreB = `${b.Apellidos || ""}, ${b.Nombre || ""}`.toLowerCase();
    return nombreA.localeCompare(nombreB);
  });

  return (
    <div className="flex min-h-screen bg-zinc-100">
      {listado === "FAMILIAS" && (
        <style>{`@media print {
          @page { size: A4 landscape; margin: 8mm; }
          table { font-size: 9px !important; }
          th, td { padding: 3px 4px !important; }
          tr { break-inside: avoid; }
        }`}</style>
      )}
      <Sidebar />

      <main className="min-w-0 flex-1 p-8">
        <div className="mx-auto max-w-7xl">
        <section className="mb-8 border border-zinc-200 bg-white shadow-sm print:hidden">
          <div className="border-l-4 border-red-900 px-6 py-5">
  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
    <div>
      <h1 className="text-2xl font-bold text-zinc-900">
        Listados
      </h1>

      <p className="mt-2 text-sm text-zinc-600">
        Selecciona el tipo de listado que quieres consultar o imprimir.
      </p>
    </div>

    <div className="flex items-center gap-3">
      <span className="text-sm font-medium text-zinc-700">
        Ejercicio:
      </span>

      <select
        value={ejercicioSeleccionado || ""}
        onChange={(e) =>
          setEjercicioSeleccionado(Number(e.target.value))
        }
        className="border border-zinc-300 bg-white px-3 py-2 text-sm"
      >
        {ejercicios.map((ejercicio) => (
          <option
            key={ejercicio.Ejercicio}
            value={ejercicio.Ejercicio}
          >
            {ejercicio.Ejercicio}
          </option>
        ))}
      </select>
    </div>
  </div>
</div>
          </section>

          <section className="mb-4 flex flex-wrap gap-2 print:hidden">
          <BotonListado
  titulo="Antigüedad activos"
  activo={listado === "ACTIVOS"}
  onClick={() => setListado("ACTIVOS")}
/>
<BotonListado
  titulo="Nacimiento"
  activo={listado === "NACIMIENTO"}
  onClick={() => setListado("NACIMIENTO")}
/>

<BotonListado
  titulo="Socios de baja"
  activo={listado === "BAJAS"}
  onClick={() => setListado("BAJAS")}
/>

<BotonListado
  titulo="Cuotas"
  activo={listado === "CUOTAS"}
  onClick={() => setListado("CUOTAS")}
/>

 <BotonListado
   titulo="Familias"
   activo={listado === "FAMILIAS"}
   onClick={() => setListado("FAMILIAS")}
/>

 <BotonListado
   titulo="Banda"
  activo={listado === "BANDA"}
  onClick={() => setListado("BANDA")}
/>

<BotonListado
  titulo="Pagadores"
  activo={listado === "PAGADORES"}
  onClick={() => setListado("PAGADORES")}
/>

<BotonListado
  titulo="Pagador/Socios"
  activo={listado === "PAGADOR_SOCIOS"}
  onClick={() => setListado("PAGADOR_SOCIOS")}
/>

<BotonListado
  titulo="Directivos y cargos"
  activo={listado === "CARGOS"}
  onClick={() => setListado("CARGOS")}
/>

          </section>

          {listado && (
  <section className="mt-8 border border-zinc-200 bg-white">
    <div className="flex items-center justify-between bg-zinc-100 px-4 py-3">
      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-700">
  {listado === "ACTIVOS" && "Socios activos"}
  {listado === "NACIMIENTO" && "Nacimiento"}
  {listado === "BAJAS" && "Socios de baja"}
   {listado === "CUOTAS" && "Cuotas"}
   {listado === "FAMILIAS" && "Familias y miembros"}
  {listado === "BANDA" && "Banda"}
  {listado === "PAGADORES" && "Pagadores"}
  {listado === "PAGADOR_SOCIOS" && "Pagador / Socios"}
  {listado === "CARGOS" && "Directivos y cargos"}
</h2>
{listadoEconomico && cargandoCuotas && <p className="text-xs text-zinc-500">Consultando Contabilidad V2…</p>}
{listadoEconomico && errorCuotas && <p role="alert" className="text-xs text-red-900">{errorCuotas}</p>}
{listado === "PAGADORES" && <Link href="/pagadores" className="text-xs text-red-900 underline print:hidden">Gestionar pagadores externos</Link>}



<p className="text-xs text-zinc-500">
   {listado === "CUOTAS"
    ? `Mostrando ${cuotasFiltradas.length} cuotas`
     : listado === "FAMILIAS"
     ? `Mostrando ${new Set(cuotasFamiliaFiltradas.map((c: any) => c.NUMCENS)).size} socios · ${totalFamiliasFiltradas} familias · ${totalSinFamiliaFiltrados} sin familia`
    : listado === "NACIMIENTO"
    ? `Mostrando ${sociosNacimiento.length} socios`
    : listado === "CARGOS"
    ? `Mostrando ${cargosFiltrados.length} socios`
    : listado === "PAGADORES"
    ? `Mostrando ${pagadoresFiltrados.length} pagadores`
    : listado === "PAGADOR_SOCIOS"
    ? `Mostrando ${pagadorSocios.length} relaciones`
    : `Mostrando ${sociosMostrados.length} socios`}
</p>
      </div>

      <div className="flex gap-2 print:hidden">

      <input
  type="text"
  value={busquedaSocio}
  onChange={(e) => setBusquedaSocio(e.target.value)}
  placeholder={listado === "FAMILIAS" ? "Buscar familia o socio..." : "Buscar socio..."}
  className="w-64 border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-red-900"
/>
  <button
    onClick={exportarExcel} disabled={noDisponible}
    className="bg-zinc-700 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
  >
    Exportar Excel
  </button>

  <button
    onClick={() => window.print()} disabled={noDisponible}
    className="bg-red-900 px-4 py-2 text-sm font-medium text-white hover:bg-red-950"
  >
    Imprimir
  </button>
</div>
    </div>

    {(listado === "ACTIVOS" || listado === "BAJAS") && (

    <div className="border-t border-zinc-200 bg-white px-4 py-4">
    <div className="flex flex-wrap items-center gap-6">
    <GrupoFiltro titulo="Sexo">
      <FiltroButton active={filtroSexo === "TODOS"} onClick={() => setFiltroSexo("TODOS")}>
        Todos
      </FiltroButton>
      <FiltroButton active={filtroSexo === "H"} onClick={() => setFiltroSexo("H")}>
        Hombres
      </FiltroButton>
      <FiltroButton active={filtroSexo === "M"} onClick={() => setFiltroSexo("M")}>
        Mujeres
      </FiltroButton>
    </GrupoFiltro>

    <GrupoFiltro titulo="Comisión">
      <FiltroButton active={filtroComision === "TODAS"} onClick={() => setFiltroComision("TODAS")}>
        Todas
      </FiltroButton>
      <FiltroButton active={filtroComision === "MAY"} onClick={() => setFiltroComision("MAY")}>
        Mayores
      </FiltroButton>
      <FiltroButton active={filtroComision === "INF"} onClick={() => setFiltroComision("INF")}>
        Infantiles
      </FiltroButton>
    </GrupoFiltro>

    <GrupoFiltro titulo="Orden">
      <FiltroButton active={orden === "NOMBRE"} onClick={() => setOrden("NOMBRE")}>
        Nombre
      </FiltroButton>
      <FiltroButton active={orden === "NUMCENS"} onClick={() => setOrden("NUMCENS")}>
        NUMCENS
      </FiltroButton>
      <FiltroButton active={orden === "ANTIGUEDAD_DESC"} onClick={() => setOrden("ANTIGUEDAD_DESC")}>
        Antigüedad +
      </FiltroButton>
      <FiltroButton active={orden === "ANTIGUEDAD_ASC"} onClick={() => setOrden("ANTIGUEDAD_ASC")}>
        Antigüedad -
      </FiltroButton>
      <FiltroButton
  active={orden === "NACIMIENTO_ASC"}
  onClick={() => setOrden("NACIMIENTO_ASC")}
>
  Nacimiento +
</FiltroButton>

<FiltroButton
  active={orden === "NACIMIENTO_DESC"}
  onClick={() => setOrden("NACIMIENTO_DESC")}
>
  Nacimiento -
</FiltroButton>
    </GrupoFiltro>
  </div>
</div>
 )}

{listado === "NACIMIENTO" && (
  <div className="border-t border-zinc-200 bg-white px-4 py-4">
    <div className="flex flex-wrap items-center gap-4">
      <label className="flex items-center gap-2 text-xs font-semibold text-zinc-600">
        Nacidos desde:
        <input
          type="date"
          value={fechaNacimientoDesde}
          onChange={(e) => setFechaNacimientoDesde(e.target.value)}
          className="border border-zinc-300 px-2 py-1 text-xs font-normal"
        />
      </label>

      <label className="flex items-center gap-2 text-xs font-semibold text-zinc-600">
        Hasta:
        <input
          type="date"
          value={fechaNacimientoHasta}
          onChange={(e) => setFechaNacimientoHasta(e.target.value)}
          className="border border-zinc-300 px-2 py-1 text-xs font-normal"
        />
      </label>
    </div>
  </div>
)}

{listado === "CARGOS" && (
  <div className="border-t border-zinc-200 bg-white px-4 py-4">
    <div className="flex flex-wrap items-center gap-6">
      <GrupoFiltro titulo="Categoría">
        <FiltroButton
          active={filtroCategoriaCargo === "TODOS"}
          onClick={() => setFiltroCategoriaCargo("TODOS")}
        >
          Todos
        </FiltroButton>

        <FiltroButton
          active={filtroCategoriaCargo === "REPRESENTATIVO"}
          onClick={() => setFiltroCategoriaCargo("REPRESENTATIVO")}
        >
          Representativos
        </FiltroButton>

        <FiltroButton
          active={filtroCategoriaCargo === "DIRECTIVO"}
          onClick={() => setFiltroCategoriaCargo("DIRECTIVO")}
        >
          Directivos
        </FiltroButton>

        <FiltroButton
          active={filtroCategoriaCargo === "VOCAL"}
          onClick={() => setFiltroCategoriaCargo("VOCAL")}
        >
          Vocales
        </FiltroButton>
      </GrupoFiltro>
    </div>
  </div>
)}

{(listado === "CUOTAS" || listado === "FAMILIAS") && (
  <div className="border-t border-zinc-200 bg-white px-4 py-4 print:hidden">
    <div className="flex flex-wrap items-center gap-4">
      {listado === "FAMILIAS" && (
        <SelectFiltro
          label="Agrupación"
          value={filtroGrupoFamilia}
          onChange={setFiltroGrupoFamilia}
          opciones={["TODOS", "FAMILIAS", "SIN_FAMILIA"]}
        />
      )}
      <SelectFiltro
        label="Tipo"
        value={filtroTipoCuota}
        onChange={setFiltroTipoCuota}
        opciones={["TODOS", ...tiposCuota]}
        formatoOpcion={tipoCuotaVisible}
      />

      {listado === "CUOTAS" && (
        <SelectFiltro
          label="Estado"
          value={filtroEstadoCuota}
          onChange={setFiltroEstadoCuota}
          opciones={["TODOS", ...estadosCuota]}
        />
      )}

      <SelectFiltro
        label="Forma pago"
        value={filtroFormaPago}
        onChange={setFiltroFormaPago}
        opciones={["TODAS", ...formasPago]}
      />

      <SelectFiltro
        label="Pendiente"
        value={filtroPendiente}
        onChange={setFiltroPendiente}
        opciones={["TODOS", "SI", "NO"]}
      />
    </div>
  </div>
)}

{(listado === "CUOTAS" || listado === "FAMILIAS") && (
  <div className="hidden border-t border-zinc-200 px-4 py-2 text-xs text-zinc-600 print:flex print:flex-wrap print:items-center print:gap-x-6">
    {listado === "FAMILIAS" && <span><strong>Agrupación:</strong> {filtroGrupoFamilia === "SIN_FAMILIA" ? "Sin familia" : filtroGrupoFamilia === "FAMILIAS" ? "Familias" : "Todos"}</span>}
    <span>
      <strong>Tipo:</strong>{" "}
      {filtroTipoCuota === "TODOS" ? "Todos" : tipoCuotaVisible(filtroTipoCuota)}
    </span>

    {listado === "CUOTAS" && (
      <span>
        <strong>Estado:</strong>{" "}
        {filtroEstadoCuota === "TODOS" ? "Todos" : filtroEstadoCuota}
      </span>
    )}

    <span>
      <strong>Forma pago:</strong>{" "}
      {filtroFormaPago === "TODAS" ? "Todas" : filtroFormaPago}
    </span>

    <span>
      <strong>Pendiente:</strong>{" "}
      {filtroPendiente === "TODOS"
        ? "Todos"
        : filtroPendiente === "SI"
        ? "Sí"
        : "No"}
    </span>
  </div>
)}

    <div className="overflow-x-auto">
      <table className={listado === "FAMILIAS" ? "w-full table-fixed text-xs" : "w-full text-sm"}>
      {listado === "FAMILIAS" && (
        <colgroup>
          <col style={{ width: "7%" }} />
          <col style={{ width: "12%" }} />
          <col style={{ width: "25%" }} />
          <col style={{ width: "7%" }} />
          <col style={{ width: "9%" }} />
          <col style={{ width: "8%" }} />
          <col style={{ width: "10%" }} />
          <col style={{ width: "8%" }} />
          <col style={{ width: "8%" }} />
          <col style={{ width: "6%" }} />
        </colgroup>
      )}
      <thead className="bg-zinc-50 text-left text-xs uppercase text-zinc-600">
  <tr>
    {listado === "NACIMIENTO" ? (
      <>
        <th className="px-4 py-3">NUMCENS</th>
        <th className="px-4 py-3">Socio</th>
        <th className="px-4 py-3">Fecha nacimiento</th>
        <th className="px-4 py-3">Comisión</th>
        <th className="px-4 py-3">Antigüedad</th>
      </>
    ) : listado === "BANDA" ? (
      <>
        <th className="px-4 py-3">NUMCENS</th>
        <th className="px-4 py-3">Socio</th>
        <th className="px-4 py-3">Comisión</th>
        <th className="px-4 py-3">Sexo</th>
      </>
    ) : listado === "FAMILIAS" ? (
      <>
        <th className="px-2 py-3">N.º familia</th>
        <th className="px-2 py-3">Familia</th>
        <th className="px-2 py-3">Miembro</th>
        <th className="px-2 py-3">Pagador</th>
        <th className="px-2 py-3">Tipo</th>
        <th className="px-2 py-3 text-right">Cuota</th>
        <th className="px-2 py-3 text-right">Total familia / socio</th>
        <th className="px-2 py-3 text-right">Pagado</th>
        <th className="px-2 py-3 text-right">Pendiente</th>
        <th className="px-2 py-3">Forma pago</th>
      </>
    ) : listado === "CUOTAS" ? (
      <>
        <th className="px-4 py-3">NUMCENS</th>
        <th className="px-4 py-3">Socio</th>
        <th className="px-4 py-3">Tipo</th>
        <th className="px-4 py-3 text-right">Importe</th>
        <th className="px-4 py-3 text-right">Pagado</th>
        <th className="px-4 py-3 text-right">Pendiente</th>
        <th className="px-4 py-3">Forma pago</th>
        <th className="px-4 py-3">Estado</th>
      </>
    ) : listado === "PAGADOR_SOCIOS" ? (
      <>
        <th className="w-24 px-4 py-3">NUMCENS pagador</th>
        <th className="px-4 py-3">Pagador</th>
        <th className="w-24 px-4 py-3">NUMCENS socio</th>
        <th className="px-4 py-3">Socio</th>
        <th className="px-4 py-3">Método</th>
        <th className="w-28 px-4 py-3 text-right">Cuota</th>
        <th className="px-4 py-3 print:hidden">Acciones</th>
      </>
    ) : listado === "PAGADORES" ? (
      <>
        <th className="w-8 px-4 py-3">Pagador</th>
        <th className="px-4 py-3">Nombre</th>
        <th className="w-20 px-4 py-3">Método</th>
        <th className="px-4 py-3">Titular</th>
        <th className="px-4 py-3 whitespace-nowrap">IBAN</th>
        <th className="w-16 px-4 py-3 text-right">Socios</th>
        <th className="px-4 py-3 print:hidden">Acciones</th>
      </>
    ) : listado === "CARGOS" ? (
      <>
        <th className="px-4 py-3">NUMCENS</th>
        <th className="px-4 py-3">
  <button
    type="button"
    onClick={() =>
      setOrdenCargos((actual) =>
        actual === "NOMBRE_ASC" ? "NOMBRE_DESC" : "NOMBRE_ASC"
      )
    }
    className="flex items-center gap-1 font-semibold uppercase hover:text-red-900"
  >
    Socio
    <span className="text-[10px]">
      {ordenCargos === "NOMBRE_ASC"
        ? "↑"
        : ordenCargos === "NOMBRE_DESC"
        ? "↓"
        : "↕"}
    </span>
  </button>
</th>
        <th className="px-4 py-3">Comisión</th>
        <th className="px-4 py-3">
  <button
    type="button"
    onClick={() =>
      setOrdenCargos((actual) =>
        actual === "CARGO_ASC" ? "CARGO_DESC" : "CARGO_ASC"
      )
    }
    className="flex items-center gap-1 font-semibold uppercase hover:text-red-900"
  >
    Cargo
    <span className="text-[10px]">
      {ordenCargos === "CARGO_ASC"
        ? "↑"
        : ordenCargos === "CARGO_DESC"
        ? "↓"
        : "↕"}
    </span>
  </button>
</th>
        <th className="px-4 py-3">Categoría</th>
        <th className="w-20 px-4 py-3 text-center print:hidden">
  Editar
</th>
      </>
    ) : (
      <>
        <th className="px-4 py-3">NUMCENS</th>
        <th className="px-4 py-3">Socio</th>
        <th className="px-4 py-3">Teléfono / contacto</th>
        <th className="px-4 py-3">Fecha nacimiento</th>
        <th className="px-4 py-3">Com/Sx</th>
        <th className="px-4 py-3 text-right">Antigüedad</th>
      </>
    )}
  </tr>
</thead>

<tbody>
  {listado === "NACIMIENTO" ? (
    sociosNacimiento.map((socio) => (
      <tr
        key={socio.NUMCENS}
        className="border-t border-zinc-200 hover:bg-red-50"
      >
        <td className="px-4 py-3 text-zinc-600">
          {socio.NUMCENS}
        </td>

        <td className="px-4 py-3 font-medium text-zinc-900">
          <LinkSocio numcens={socio.NUMCENS}>
            {socio.Apellidos}, {socio.Nombre}
          </LinkSocio>
        </td>

        <td className="px-4 py-3">
          {socio["FECHA de NACIMIENTO"]
            ? new Date(
                `${socio["FECHA de NACIMIENTO"]}T00:00:00`
              ).toLocaleDateString("es-ES", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
              })
            : "-"}
        </td>

        <td className="px-4 py-3">
          {socio.Comision || "-"}
        </td>

        <td className="px-4 py-3">
          {abreviarAntiguedad(socio.Antiguedad_Calculada)}
        </td>
      </tr>
    ))
  ) : listado === "FAMILIAS" ? (
    cuotasFamiliaFiltradas.map((cuota: any, index: number) => {
      const primeraFamilia = cuota.PrimeroGrupo;
      return (
        <tr key={`${cuota.GrupoClave}-${cuota.IDCuotaSocio ?? cuota.NUMCENS}-${index}`} className={`border-t border-zinc-200 hover:bg-red-50 ${primeraFamilia ? "border-t-2 border-t-zinc-400" : ""}`}>
          <td className="px-2 py-2 text-zinc-600">{cuota.EsFamilia ? cuota.ID_Familia : "—"}</td>
          <td className="px-2 py-2 break-words font-medium">
            {primeraFamilia ? (cuota.EsFamilia
              ? <Link href={`/familias/${cuota.ID_Familia}`} className="text-red-900 hover:underline">{cuota.Nombre_Familia}</Link>
              : <span className="text-zinc-500">Sin familia</span>) : ""}
          </td>
          <td className="px-2 py-2 break-words">
            <LinkSocio numcens={cuota.NUMCENS}>{cuota.Apellidos}, {cuota.Nombre}</LinkSocio>
            <span className="ml-1 text-[10px] font-normal text-zinc-400">({cuota.NUMCENS})</span>
          </td>
          <td className="px-2 py-2 break-words">{cuota.PagadorFamilia}</td>
          <td className="px-2 py-2 break-words">{tipoCuotaVisible(cuota.IDCuota)}</td>
          <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums">{Number(cuota.Importe || 0).toFixed(2)} €</td>
          <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums font-semibold">{primeraFamilia ? `${Number(cuota.TotalGrupoCuotas).toFixed(2)} €` : ""}</td>
          <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums text-green-700 font-medium">{primeraFamilia ? `${Number(cuota.TotalGrupoPagado).toFixed(2)} €` : ""}</td>
          <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums text-red-700 font-medium">{primeraFamilia ? `${Number(cuota.TotalGrupoPendiente).toFixed(2)} €` : ""}</td>
          <td className="px-2 py-2 break-words">{cuota.Metodo || "-"}</td>
        </tr>
      );
    })
  ) : listado === "CUOTAS" ? (
    cuotasFiltradas.map((cuota) => (
      <tr
        key={cuota.IDCuotaSocio}
        className="border-t border-zinc-200 hover:bg-red-50"
      >
        <td className="px-4 py-3 text-zinc-600">
          {cuota.NUMCENS}
        </td>

        <td className="px-4 py-3 font-medium text-zinc-900">
          <LinkSocio numcens={cuota.NUMCENS}>
            {cuota.Apellidos}, {cuota.Nombre}
          </LinkSocio>
        </td>

        <td className="px-4 py-3 text-zinc-600">
          {tipoCuotaVisible(cuota.IDCuota)}
        </td>

        <td className="px-4 py-3 text-right">
          {Number(cuota.Importe || 0).toFixed(2)} €
        </td>

        <td className="px-4 py-3 text-right text-green-700">
          {Number(cuota.TotalPagado || 0).toFixed(2)} €
        </td>

        <td className="px-4 py-3 text-right font-medium text-red-700">
          {Number(cuota.Pendiente || 0).toFixed(2)} €
        </td>

        <td className="px-4 py-3 text-zinc-600">
          {cuota.Metodo || "-"}
        </td>

        <td className="px-4 py-3 text-zinc-600">
          {cuota.EstadoPago || "-"}
        </td>
      </tr>
    ))
  ) : listado === "PAGADOR_SOCIOS" ? (
    pagadorSocios.map(cuota=>(
      <tr key={cuota.IDCuotaSocio} className="border-t border-zinc-200 hover:bg-red-50">
        <td className="px-4 py-3">{cuota.PagadorVisible}</td>
        <td className="px-4 py-3">{cuota.PagadorNombre || "-"}</td>
        <td className="px-4 py-3">{cuota.NUMCENS}</td>
        <td className="px-4 py-3"><LinkSocio numcens={cuota.NUMCENS}>{cuota.Apellidos}, {cuota.Nombre}</LinkSocio></td>
        <td className="px-4 py-3">{cuota.Metodo || "-"}</td>
        <td className="px-4 py-3 text-right">{Number(cuota.Importe||0).toFixed(2)} €</td>
        <td className="px-4 py-3 print:hidden"><EditarPagoSocioV2 numcens={Number(cuota.NUMCENS)} ejercicio={Number(ejercicioSeleccionado||0)} disabled={ejercicioSeleccionado!==ejercicioActivo} onGuardado={actualizarPagoV2}/></td>
      </tr>
    ))
  ) : listado === "PAGADORES" ? (
    pagadoresFiltrados.map(pagador=>(
      <tr key={pagador.clave} className="border-t border-zinc-200 hover:bg-red-50">
        <td className="px-4 py-3">{pagador.Pagador}</td>
        <td className="px-4 py-3">{typeof pagador.Pagador==="number"?<LinkSocio numcens={pagador.Pagador}>{pagador.NombrePagador || "-"}</LinkSocio>:pagador.NombrePagador || "-"}</td>
        <td className="px-4 py-3">{pagador.Metodo || "-"}</td>
        <td className="px-4 py-3">{pagador.TitularCuenta || "-"}</td>
        <td className="px-4 py-3 whitespace-nowrap">{pagador.IBAN || "-"}</td>
        <td className="px-4 py-3 text-right">{pagador.NumeroSocios}</td>
        <td className="px-4 py-3 print:hidden">
          {String(pagador.clave).startsWith("extra:") ? <span className="text-xs text-zinc-500">Editar en el socio</span> : <div className="flex flex-wrap gap-2">
            <EditarCuentaPagadorV2 ejercicio={Number(ejercicioSeleccionado||0)} pagador={String(pagador.clave).startsWith("socio:")?Number(String(pagador.clave).split(":")[1]):null} externo={String(pagador.clave).startsWith("externo:")?Number(String(pagador.clave).split(":")[1]):null} disabled={ejercicioSeleccionado!==ejercicioActivo} onGuardado={actualizarPagoV2}/>
            <AplicarFormaPagadorV2 ejercicio={Number(ejercicioSeleccionado||0)} pagador={String(pagador.clave).startsWith("socio:")?Number(String(pagador.clave).split(":")[1]):null} externo={String(pagador.clave).startsWith("externo:")?Number(String(pagador.clave).split(":")[1]):null} socios={cuotas.filter(c=>pagador.Socios.has(Number(c.NUMCENS)))} disabled={ejercicioSeleccionado!==ejercicioActivo} onGuardado={actualizarPagoV2}/>
          </div>}
        </td>
      </tr>
    ))
  ) : listado === "CARGOS" ? (
    cargosFiltrados.map((fila) => (
      <tr
        key={fila.ID}
        className="border-t border-zinc-200 hover:bg-red-50"
      >
        <td className="px-4 py-3 text-zinc-600">
          {fila.NUMCENS}
        </td>

        <td className="px-4 py-3 font-medium text-zinc-900">
          <LinkSocio numcens={fila.NUMCENS}>
            {fila.socio?.Apellidos || "-"}, {fila.socio?.Nombre || "-"}
          </LinkSocio>
        </td>

        <td className="px-4 py-3 text-zinc-600">
          {fila.socio?.Comision || "-"}
        </td>

        <td className="px-4 py-3">
          <span
            className={
              fila.CategoriaCargo === "REPRESENTATIVO"
                ? "bg-amber-100 px-2 py-1 text-xs font-bold text-amber-800"
                : fila.CategoriaCargo === "DIRECTIVO"
                ? "bg-red-100 px-2 py-1 text-xs font-semibold text-red-800"
                : "bg-zinc-200 px-2 py-1 text-xs font-semibold text-zinc-700"
            }
          >
            {fila.Cargo || "-"}
          </span>
        </td>

        <td className="px-4 py-3 text-zinc-600">
  {fila.CategoriaCargo === "REPRESENTATIVO"
    ? "Representativo"
    : fila.CategoriaCargo === "DIRECTIVO"
    ? "Directivo"
    : "Vocal"}
</td>

<td className="px-4 py-3 text-center print:hidden">
  <EditarCargoHistorial
    id={Number(fila.ID)}
    numcens={Number(fila.NUMCENS)}
    ejercicio={Number(fila.Ejercicio)}
    ejercicioActivo={ejercicioActivo}
    cargoInicial={fila.Cargo}
    categoriaInicial={fila.CategoriaCargo}
    soloBoton={true}
    onGuardado={() =>
      setRecargarCargos((valor) => valor + 1)
    }
  />
</td>

</tr>
    ))
  ) : (
    sociosMostrados.map((socio) => (
      <tr
        key={socio.NUMCENS}
        className="border-t border-zinc-200 hover:bg-red-50"
      >
        {listado === "BANDA" ? (
          <>
            <td className="px-4 py-3 text-zinc-600">
              {socio.NUMCENS}
            </td>

            <td className="px-4 py-3 font-medium text-zinc-900">
              <LinkSocio numcens={socio.NUMCENS}>
                {socio.Apellidos}, {socio.Nombre}
              </LinkSocio>
            </td>

            <td className="px-4 py-3 text-zinc-600">
              {socio.Comision || "-"}
            </td>

            <td className="px-4 py-3 text-zinc-600">
              {socio.SEXE || "-"}
            </td>
          </>
        ) : (
          <>
            <td className="px-4 py-3 text-zinc-600">
              {socio.NUMCENS}
            </td>

            <td className="px-4 py-3 font-medium text-zinc-900">
              <LinkSocio numcens={socio.NUMCENS}>
                {socio.Apellidos}, {socio.Nombre}
              </LinkSocio>
            </td>

            <td className="px-4 py-3">
  {socio.TelefonoListado ? (
    <div>
      <div className="font-medium text-zinc-900">
        {socio.OrigenTelefono === "Titular"
          ? "T · "
          : socio.OrigenTelefono === "Familiar"
          ? "F · "
          : ""}
        {socio.TelefonoListado}
      </div>

      {socio.OrigenTelefono !== "Propio" &&
        socio.ContactoTelefono && (
          <div className="text-xs text-zinc-500">
            {socio.ContactoTelefono}
          </div>
        )}
    </div>
  ) : (
    <span className="text-zinc-400">-</span>
  )}
</td>

            <td className="px-4 py-3 text-zinc-600">
              {socio["FECHA de NACIMIENTO"]
                ? new Date(
                    `${socio["FECHA de NACIMIENTO"]}T00:00:00`
                  ).toLocaleDateString("es-ES", {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                  })
                : "-"}
            </td>

            <td className="px-4 py-3 text-zinc-600">
              {socio.Comision || "-"} / {socio.SEXE || "-"}
            </td>

            <td className="px-4 py-3 text-right font-medium">
              {abreviarAntiguedad(socio.Antiguedad_Calculada)}
            </td>
          </>
        )}
      </tr>
    ))
  )}
</tbody>
      </table>
    </div>
  </section>
)}

{error && (
  <div className="mt-4 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
    Error: {error}
  </div>
)}

        </div>
      </main>
    </div>
  );
}

function BotonListado({
    titulo,
    activo,
    onClick,
  }: {
    titulo: string;
    activo: boolean;
    onClick: () => void;
  }) {
    return (
      <button
        onClick={onClick}
        className={
            activo
              ? "shrink-0 border border-red-900 bg-red-900 px-4 py-2 text-sm text-white"
              : "shrink-0 border border-zinc-200 bg-white px-4 py-2 text-sm hover:border-red-900 hover:bg-red-50"
          }
      >

<span
  className={
    activo
      ? "font-medium text-white"
      : "font-medium text-zinc-800"
  }
>
  {titulo}
</span>
      </button>
    );
  }
  function GrupoFiltro({
    titulo,
    children,
  }: {
    titulo: string;
    children: React.ReactNode;
  }) {
    return (
      <div>
        <p className="mr-2 text-xs font-semibold text-zinc-600">
          {titulo}
        </p>
  
        <div className="flex flex-wrap gap-2">{children}</div>
      </div>
    );
  }
  
  function FiltroButton({
    active,
    onClick,
    children,
  }: {
    active: boolean;
    onClick: () => void;
    children: React.ReactNode;
  }) {
    return (
      <button
        onClick={onClick}
        className={
          active
            ? "bg-red-900 px-4 py-2 text-sm font-medium text-white"
            : "bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-200"
        }
      >
        {children}
      </button>
    );
  }

  function SelectFiltro({
    label,
    value,
    onChange,
    opciones,
    formatoOpcion,
  }: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    opciones: string[];
    formatoOpcion?: (opcion: string) => string;
  }) {
    return (
      <label className="flex items-center gap-2 text-xs font-semibold text-zinc-600">
        {label}:
  
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="border border-zinc-300 bg-white px-2 py-1 text-xs font-normal text-zinc-700"
        >
          {opciones.map((opcion) => (
            <option key={opcion} value={opcion}>
              {formatoOpcion ? formatoOpcion(opcion) : opcion}
            </option>
          ))}
        </select>
      </label>
    );
  }