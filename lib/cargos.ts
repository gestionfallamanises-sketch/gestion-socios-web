export function etiquetaCategoriaCargo(valor:unknown):string {
  switch(valor){
    case "REPRESENTATIVO":return "Representativo";
    case "DIRECTIVO":return "Directivo";
    case "VOCAL":return "Vocal";
    default:return "Sin categoría";
  }
}
