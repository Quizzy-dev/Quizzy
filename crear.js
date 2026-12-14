/* Editor de quizzes: arma el archivo JSON y busca canciones en MusicBrainz. */

const CLAVE = 'quizzy:borrador';
const $ = id => document.getElementById(id);

const cancionVacia = () => ({ titulo: '', artista: '', anio: '', album: '' });
const rondaVacia = () => ({ titulo: '', canciones: [cancionVacia(), cancionVacia(), cancionVacia(), cancionVacia()] });

let quiz = leerBorrador() || { nombre: '', epoca: '', rondas: [rondaVacia()] };

function leerBorrador() {
  try {
    const q = JSON.parse(localStorage.getItem(CLAVE));
    return q && Array.isArray(q.rondas) && q.rondas.length ? q : null;
  } catch (e) { return null; }
}
function guardarBorrador() {
  try { localStorage.setItem(CLAVE, JSON.stringify(quiz)); } catch (e) {}
}

/* ---------- Respaldo: MusicBrainz (gratis, sin clave, máximo 1 consulta por segundo) ---------- */

const ESPERA_ENTRE_CONSULTAS = 1100;
let proximaConsulta = 0;

const palabrasLimpias = t => t.replace(/[+\-&|!(){}\[\]^"~*?:\\\/]/g, ' ').trim().split(/\s+/).filter(Boolean);
// La última palabra se busca por prefijo, así aparecen resultados mientras todavía escribís.
const conPrefijo = palabras => palabras.map((p, i) => (i === palabras.length - 1 && p.length >= 2 ? p + '*' : p)).join(' AND ');

// "back in bla" -> recording:(back AND in AND bla*), y opcionalmente el artista y el año.
function consultaPorPrefijo(texto, artista = '', anio = '') {
  const titulo = palabrasLimpias(texto);
  if (!titulo.length) return '';
  let q = 'recording:(' + conPrefijo(titulo) + ')';
  const autor = palabrasLimpias(artista);
  if (autor.length) q += ' AND artist:(' + conPrefijo(autor) + ')';
  if (anio) q += ' AND firstreleasedate:' + anio;
  return q;
}

const VERSION_RARA = /\b(live|en vivo|demo|remix|remaster(?:ed)?|acoustic|instrumental|karaoke|session|rehearsal|bootleg|mix|edit|version)\b/i;

// Versiones que no son la grabación original: "(Live ...)", "- Remastered 2011" o notas como "live, 2004".
function esVersion(x) {
  if (VERSION_RARA.test(x.nota)) return true;
  const resto = x.titulo.split(/[(\[]| [-–—] /).slice(1).join(' ');
  return VERSION_RARA.test(resto);
}

// Sin año: gana el año más antiguo. Con año: gana el más cercano.
const distancia = (x, anio) => (x.anio ? (anio ? Math.abs(Number(x.anio) - Number(anio)) : Number(x.anio)) : 9999);

function procesar(grabaciones, anio) {
  const grupos = new Map();
  grabaciones.forEach(g => {
    const x = {
      titulo: g.title || '',
      artista: (g['artist-credit'] || []).map(a => (a.name || '') + (a.joinphrase || '')).join(''),
      anio: (g['first-release-date'] || '').slice(0, 4),
      album: (g.releases && g.releases[0] && g.releases[0].title) || '',
      nota: g.disambiguation || '',
      puntaje: Number(g.score) || 0
    };
    const clave = norm(x.titulo) + '|' + norm(x.artista);
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(x);
  });
  const lista = [...grupos.values()].map(grupo => {
    const originales = grupo.filter(x => !esVersion(x));
    const base = originales.length ? originales : grupo;
    const mejor = base.reduce((a, b) => (distancia(b, anio) < distancia(a, anio) ? b : a));
    return Object.assign({}, mejor, {
      puntaje: Math.max(...grupo.map(x => x.puntaje)),
      version: originales.length === 0
    });
  });
  // Primero las canciones originales; con año, las más cercanas a ese año.
  lista.sort((a, b) => (a.version - b.version) || (anio ? distancia(a, anio) - distancia(b, anio) : 0) || b.puntaje - a.puntaje);
  return lista.slice(0, 8);
}

async function consultar(query, senal, anio) {
  // Espera su turno sin reservarlo: si seguís escribiendo, esta consulta se cancela sin gastar tiempo.
  while (Date.now() < proximaConsulta) {
    if (senal.aborted) throw new DOMException('Cancelada', 'AbortError');
    await new Promise(r => setTimeout(r, Math.min(proximaConsulta - Date.now(), 150)));
  }
  if (senal.aborted) throw new DOMException('Cancelada', 'AbortError');
  proximaConsulta = Date.now() + ESPERA_ENTRE_CONSULTAS;
  const url = 'https://musicbrainz.org/ws/2/recording/?fmt=json&limit=100&query=' + encodeURIComponent(query);
  const r = await fetch(url, { signal: senal });
  if (!r.ok) throw new Error('MusicBrainz respondió ' + r.status);
  return procesar((await r.json()).recordings || [], anio);
}

// pista = { artista, anio }: el artista (si lo escribió la persona) y el año de la ronda.
async function buscarEnMusicBrainz(texto, senal, pista) {
  const intentos = [];
  if (pista.anio) intentos.push(consultaPorPrefijo(texto, pista.artista, pista.anio));
  if (pista.artista) intentos.push(consultaPorPrefijo(texto, pista.artista));
  intentos.push(consultaPorPrefijo(texto));
  intentos.push(texto); // por si escribió "título artista" todo junto
  let respaldo = [];
  for (const q of intentos) {
    const lista = await consultar(q, senal, pista.anio);
    if (lista.some(x => !x.version)) return lista;  // hay una versión original: listo
    if (!respaldo.length) respaldo = lista;          // solo en vivo o remasterizadas: seguimos probando
  }
  return respaldo;
}

/* ---------- Búsqueda principal: iTunes (gratis, sin clave) ----------
   Ordena por popularidad y entiende texto libre ("its my life bon jovi"),
   así que encuentra mejor las canciones conocidas. */

const ALBUM_EN_VIVO = /\b(live|en vivo|unplugged|acoustic|demo|karaoke|tribute)\b/i;

function procesarItunes(resultados, anio) {
  const grupos = new Map();
  resultados.forEach((g, orden) => {
    if (!g.trackName) return;
    const x = {
      titulo: g.trackName,
      artista: g.artistName || '',
      anio: (g.releaseDate || '').slice(0, 4),
      album: g.collectionName || '',
      nota: '',
      orden
    };
    x.version = esVersion(x) || ALBUM_EN_VIVO.test(x.album);
    const clave = norm(x.titulo) + '|' + norm(x.artista);
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(x);
  });
  const lista = [...grupos.values()].map(grupo => {
    const originales = grupo.filter(x => !x.version);
    const base = originales.length ? originales : grupo;
    // La versión de la ronda (o la más antigua): suele ser el álbum original y no un recopilatorio.
    const mejor = base.reduce((a, b) => (distancia(b, anio) < distancia(a, anio) ? b : a));
    return Object.assign({}, mejor, { version: originales.length === 0, orden: Math.min(...grupo.map(x => x.orden)) });
  });
  // Primero las originales; con año, las de ese año o cercanas; y dentro de cada grupo, el orden de popularidad de iTunes.
  const nivel = x => (!anio ? 0 : distancia(x, anio) <= 1 ? 0 : distancia(x, anio) <= 3 ? 1 : 2);
  lista.sort((a, b) => (a.version - b.version) || (nivel(a) - nivel(b)) || (a.orden - b.orden));
  return lista.slice(0, 8);
}

async function buscarEnItunes(texto, senal, pista) {
  const termino = (texto + ' ' + pista.artista).trim();
  const url = 'https://itunes.apple.com/search?media=music&entity=song&limit=50&term=' + encodeURIComponent(termino);
  const r = await fetch(url, { signal: senal });
  if (!r.ok) throw new Error('iTunes respondió ' + r.status);
  return procesarItunes((await r.json()).results || [], pista.anio);
}

// Primero iTunes; si no encuentra una versión original o falla, prueba con MusicBrainz.
async function buscar(texto, senal, pista) {
  let respaldo = [];
  try {
    const lista = await buscarEnItunes(texto, senal, pista);
    if (lista.some(x => !x.version)) return lista;
    respaldo = lista;
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    console.warn('iTunes no respondió, pruebo con MusicBrainz', e);
  }
  try {
    const lista = await buscarEnMusicBrainz(texto, senal, pista);
    if (lista.length) return lista;
  } catch (e) {
    if (e.name === 'AbortError' || !respaldo.length) throw e;
  }
  return respaldo;
}

// Abre la lista hacia arriba cuando abajo no hay lugar (por ejemplo, con el teclado del teléfono).
function ubicar(lista, primero, ultimo) {
  const vv = window.visualViewport;
  const tope = vv ? vv.offsetTop : 0;
  const alto = vv ? vv.height : window.innerHeight;
  const debajo = tope + alto - ultimo.getBoundingClientRect().bottom - 12;
  const encima = primero.getBoundingClientRect().top - tope - 12;
  const subir = debajo < 160 && encima > debajo;
  lista.classList.toggle('arriba', subir);
  lista.style.maxHeight = Math.max(120, Math.min(256, subir ? encima : debajo)) + 'px';
}

/* ---------- Formulario ---------- */

const datosExtra = c => [c.anio, c.album].filter(Boolean).join(' · ');

function filaCancion(c, ronda) {
  const cancion = el('input', { type: 'text', 'aria-label': 'Canción', placeholder: 'Título de la canción', value: c.titulo, autocomplete: 'off' });
  const artista = el('input', { type: 'text', 'aria-label': 'Artista', placeholder: 'Artista (opcional)', value: c.artista, autocomplete: 'off' });
  const extra = el('small', { class: 'mute' }, datosExtra(c));
  const sugerencias = el('ul', { class: 'sugerencias' });
  sugerencias.hidden = true;
  let espera = null;
  let controlador = null;
  let ultima = 0;
  let artistaManual = false; // true si la persona escribió el artista (no se completó solo)

  const aviso = texto => {
    sugerencias.replaceChildren(el('li', { class: 'aviso' }, texto));
    sugerencias.hidden = false;
    ubicar(sugerencias, cancion, artista);
  };

  const mostrar = lista => {
    if (!lista.length) return aviso('Sin resultados. Escribí el artista a mano.');
    sugerencias.replaceChildren(...lista.map(x => el('li', {},
      el('button', {
        type: 'button',
        onclick: () => {
          Object.assign(c, { titulo: x.titulo, artista: x.artista, anio: x.anio, album: x.album });
          cancion.value = x.titulo;
          artista.value = x.artista;
          artistaManual = false;
          extra.textContent = datosExtra(c);
          sugerencias.hidden = true;
          salida();
        }
      }, el('strong', {}, x.titulo), ' — ' + x.artista,
        el('small', {}, [x.anio, x.album, x.nota].filter(Boolean).join(' · '))))));
    sugerencias.hidden = false;
    ubicar(sugerencias, cancion, artista);
  };

  const lanzar = async () => {
    clearTimeout(espera);
    if (controlador) controlador.abort();
    const texto = cancion.value.trim();
    if (texto.length < 2) { sugerencias.hidden = true; return; }
    const anio = (ronda.titulo.match(/\b(?:19|20)\d{2}\b/) || [''])[0]; // el año del título de la ronda
    const pista = { artista: artistaManual ? artista.value.trim() : '', anio };
    const mio = ++ultima;
    controlador = new AbortController();
    if (sugerencias.hidden) aviso('Buscando…');
    try {
      const lista = await buscar(texto, controlador.signal, pista);
      if (mio === ultima) mostrar(lista);
    } catch (e) {
      if (mio === ultima && e.name !== 'AbortError') {
        console.error(e);
        aviso('No se pudo buscar ahora. Podés escribir el título y el artista a mano.');
      }
    }
  };

  const programar = () => {
    clearTimeout(espera);
    if (cancion.value.trim().length < 2) {
      if (controlador) controlador.abort();
      ultima++;
      sugerencias.hidden = true;
      return;
    }
    if (sugerencias.hidden) aviso('Buscando…');
    espera = setTimeout(lanzar, 350);
  };

  // Busca solo, a medida que escribís: no hace falta apretar Enter.
  cancion.addEventListener('input', () => {
    c.titulo = cancion.value;
    c.anio = '';
    c.album = '';
    extra.textContent = '';
    salida();
    programar();
  });
  // Si escribís el artista, la búsqueda se afina.
  artista.addEventListener('input', () => {
    artistaManual = true;
    c.artista = artista.value;
    salida();
    programar();
  });
  const teclas = e => {
    if (e.key === 'Escape') sugerencias.hidden = true;
    if (e.key === 'Enter') { e.preventDefault(); lanzar(); } // con Enter busca sin esperar
  };
  cancion.addEventListener('keydown', teclas);
  artista.addEventListener('keydown', teclas);

  return el('div', { class: 'slot' }, el('div', { class: 'par' }, cancion, artista, sugerencias), extra);
}

function pintarRondas() {
  $('rondas').replaceChildren(...quiz.rondas.map((r, ri) => {
    const titulo = el('input', { type: 'text', placeholder: 'Ej.: 1985', value: r.titulo, autocomplete: 'off' });
    titulo.addEventListener('input', () => { r.titulo = titulo.value; salida(); });
    const quitar = el('button', {
      type: 'button', class: 'btn', disabled: quiz.rondas.length === 1,
      onclick: () => { quiz.rondas.splice(ri, 1); pintarRondas(); salida(); }
    }, 'Quitar ronda');
    return el('div', { class: 'ronda' },
      el('div', { class: 'ronda-cab' }, el('label', {}, 'Ronda ' + (ri + 1) + ': título (por ejemplo, el año)', titulo), quitar),
      el('div', { class: 'slots' }, ...r.canciones.map(c => filaCancion(c, r))));
  }));
}

/* ---------- Archivo de salida ---------- */

function nombreArchivo() {
  return (norm(quiz.nombre).replace(/ /g, '-') || 'mi-quiz');
}

function armar() {
  const id = nombreArchivo();
  return {
    nombre: quiz.nombre.trim(),
    epoca: quiz.epoca.trim(),
    rondas: quiz.rondas.map((r, i) => ({
      id: id + '-' + (i + 1),
      titulo: r.titulo.trim() || 'Ronda ' + (i + 1),
      canciones: r.canciones.map(c => {
        const o = { titulo: c.titulo.trim(), artista: c.artista.trim() };
        if (c.anio) o.anio = c.anio;
        if (c.album) o.album = c.album;
        return o;
      })
    }))
  };
}

function problemas() {
  const lista = [];
  if (!quiz.nombre.trim()) lista.push('Falta el nombre del quiz.');
  quiz.rondas.forEach((r, i) => r.canciones.forEach((c, k) => {
    if (!c.titulo.trim() || !c.artista.trim()) lista.push('Ronda ' + (i + 1) + ', canción ' + (k + 1) + ': falta el título o el artista.');
  }));
  return lista;
}

function salida() {
  guardarBorrador();
  const lista = problemas();
  $('avisos').replaceChildren(...lista.slice(0, 5).map(t => el('p', {}, t)),
    ...(lista.length > 5 ? [el('p', {}, 'Y ' + (lista.length - 5) + ' más.')] : []));
  $('salida').value = JSON.stringify(armar(), null, 2);
  $('descargar').disabled = $('copiar').disabled = lista.length > 0;
  $('estado').textContent = '';
}

$('descargar').addEventListener('click', () => {
  const blob = new Blob([$('salida').value + '\n'], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: nombreArchivo() + '.json' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  $('estado').textContent = 'Guardalo como datos/' + nombreArchivo() + '.json y agregá "' + nombreArchivo() + '" en datos/quizzes.json.';
});

$('copiar').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('salida').value);
    $('estado').textContent = 'Texto copiado.';
  } catch (e) {
    $('salida').select();
    $('estado').textContent = 'Seleccioné el texto: copialo con Ctrl+C.';
  }
});

$('agregar').addEventListener('click', () => { quiz.rondas.push(rondaVacia()); pintarRondas(); salida(); });

$('borrar').addEventListener('click', () => {
  quiz = { nombre: '', epoca: '', rondas: [rondaVacia()] };
  $('nombre').value = $('epoca').value = '';
  pintarRondas();
  salida();
});

$('importar').addEventListener('change', e => {
  const archivo = e.target.files[0];
  if (!archivo) return;
  const lector = new FileReader();
  lector.onload = () => {
    try {
      const q = JSON.parse(lector.result);
      if (!Array.isArray(q.rondas) || !q.rondas.length) throw new Error('sin rondas');
      quiz = {
        nombre: q.nombre || '',
        epoca: q.epoca || '',
        rondas: q.rondas.map(r => ({
          titulo: r.titulo || '',
          canciones: [0, 1, 2, 3].map(k => Object.assign(cancionVacia(), (r.canciones || [])[k]))
        }))
      };
      $('nombre').value = quiz.nombre;
      $('epoca').value = quiz.epoca;
      pintarRondas();
      salida();
    } catch (err) {
      $('estado').textContent = 'Ese archivo no parece un quiz de Quizzy.';
    }
    e.target.value = '';
  };
  lector.readAsText(archivo);
});

$('nombre').addEventListener('input', () => { quiz.nombre = $('nombre').value; salida(); });
$('epoca').addEventListener('input', () => { quiz.epoca = $('epoca').value; salida(); });

// Cierra las sugerencias al tocar en otro lado.
document.addEventListener('click', e => {
  if (!e.target.closest('.slot')) document.querySelectorAll('.sugerencias').forEach(u => { u.hidden = true; });
});

$('nombre').value = quiz.nombre;
$('epoca').value = quiz.epoca;
pintarRondas();
salida();
