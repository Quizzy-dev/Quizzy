/*
  Los votos están desactivados por ahora: no se guarda ni se muestra nada.

  Para activarlos más adelante (con Firebase, Supabase u otra base de datos)
  solo hay que reemplazar estas dos funciones; app.js ya las llama:

  - registrar(quizId, rondaId, indice): se llama cuando alguien elige una canción.
    "indice" es la posición de la canción elegida (0 a 3).
  - obtener(quizId, rondaId): tiene que devolver una promesa con la cantidad de
    votos de cada opción, por ejemplo [12, 3, 20, 5], o null si no hay datos.
    Si devuelve datos, la página muestra el porcentaje de cada opción.
*/
window.Votos = {
  registrar(quizId, rondaId, indice) {},
  obtener(quizId, rondaId) {
    return Promise.resolve(null);
  }
};
