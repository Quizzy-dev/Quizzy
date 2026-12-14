# Quizzy

Quizzes de canciones: elegís una por ronda. Es una página estática, sin servidor propio.

## Archivos

```
index.html        inicio y juego
crear.html        editor para armar quizzes nuevos
estilos.css       colores y diseño
util.js           funciones chicas compartidas
app.js            lógica del juego y reproductor de muestras
crear.js          lógica del editor y buscador de canciones
votos.js          votos (desactivados por ahora)
datos/
  quizzes.json    lista de quizzes que aparecen en el inicio
  rock.json       Rock clásico 1970–1999
  pop.json        Pop en inglés 1980–1999
```

## Probarlo en tu compu

Abrir `index.html` con doble clic no funciona, porque el navegador bloquea la lectura de los JSON.
Instalá la extensión **Live Server** en VS Code, hacé clic derecho en `index.html` y elegí **Open with Live Server**.

## Publicarlo en GitHub Pages

1. Subí la carpeta a un repositorio nuevo de GitHub.
2. En el repositorio: **Settings → Pages**.
3. En **Source** elegí **Deploy from a branch**, la rama `main` y la carpeta `/ (root)`.
4. Esperá un par de minutos y GitHub te da el link.

## Agregar un quiz

1. Abrí `crear.html`, armalo y tocá **Descargar archivo**.
2. Guardalo en `datos/` (por ejemplo `datos/pop-en-espanol.json`).
3. Agregá `"pop-en-espanol"` a la lista de `datos/quizzes.json`.
4. Subí los cambios.

También podés escribir el JSON a mano. Cada quiz tiene este formato:

```json
{
  "nombre": "Rock clásico",
  "epoca": "1970–1999",
  "rondas": [
    {
      "id": "rock-1977",
      "titulo": "1977",
      "canciones": [
        { "titulo": "Barracuda", "artista": "Heart" }
      ]
    }
  ]
}
```

Cada ronda lleva 4 canciones. El `id` de cada ronda tiene que ser único dentro del quiz.
Si cambiás las canciones de una ronda, conviene cambiarle el `id` para que las elecciones guardadas no queden pegadas a la canción vieja.

## Muestras de audio y buscador

- El botón ▶ busca la canción en la **API de iTunes** (gratis, sin clave) y reproduce una muestra de unos 30 segundos. Si no la encuentra, ofrece un link a YouTube.
- El editor busca en **MusicBrainz** (gratis, sin clave). El año es el del primer lanzamiento. El álbum puede ser un recopilatorio, así que conviene revisarlo.

## Activar los votos más adelante

En `votos.js` hay dos funciones vacías, `registrar` y `obtener`, con las instrucciones. Con una base como Firebase o Supabase alcanza con completarlas: `app.js` ya las llama y muestra los porcentajes si `obtener` devuelve datos.

Mientras tanto, lo que elegís se guarda solo en tu navegador.
