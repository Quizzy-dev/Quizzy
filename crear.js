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

/* ---------- Búsqueda en MusicBrainz (gratis, sin clave, ~1 consulta por segundo) ---------- */

async function buscar(texto) {
  const url = 'https://musicbrainz.org/ws/2/recording/?fmt=json&limit=20&query=' + encodeURIComponent(texto);
  const r = await fetch(url);
  if (!r.ok) throw new Error('MusicBrainz respondió ' + r.status);
  const grabaciones = (await r.json()).recordings || [];
  const unicas = new Map();
  grabaciones.forEach(g => {
    const artista = (g['artist-credit'] || []).map(a => (a.name || '') + (a.joinphrase || '')).join('');
    const item = {
      titulo: g.title || '',
      artista,
      anio: (g['first-release-date'] || '').slice(0, 4),
      album: (g.releases && g.releases[0] && g.releases[0].title) || ''
    };
    const clave = norm(item.titulo) + '|' + norm(item.artista);
    const previo = unicas.get(clave);
    // Si hay varias versiones, nos quedamos con la más antigua.
    if (!previo || (item.anio && (!previo.anio || item.anio < previo.anio))) unicas.set(clave, item);
  });
  return [...unicas.values()].slice(0, 8);
}

/* ---------- Formulario ---------- */

const datosExtra = c => [c.anio, c.album].filter(Boolean).join(' · ');

function filaCancion(c) {
  const cancion = el('input', { type: 'text', 'aria-label': 'Canción', placeholder: 'Título de la canción', value: c.titulo, autocomplete: 'off' });
  const artista = el('input', { type: 'text', 'aria-label': 'Artista', placeholder: 'Artista', value: c.artista, autocomplete: 'off' });
  const extra = el('small', { class: 'mute' }, datosExtra(c));
  const sugerencias = el('ul', { class: 'sugerencias' });
  sugerencias.hidden = true;
  let espera = null;
  let ultima = 0;

  const aviso = texto => sugerencias.replaceChildren(el('li', { class: 'aviso' }, texto));

  const mostrar = lista => {
    if (!lista.length) return aviso('Sin resultados. Escribí el artista a mano.');
    sugerencias.replaceChildren(...lista.map(x => el('li', {},
      el('button', {
        type: 'button',
        onclick: () => {
          Object.assign(c, x);
          cancion.value = x.titulo;
          artista.value = x.artista;
          extra.textContent = datosExtra(c);
          sugerencias.hidden = true;
          salida();
        }
      }, el('strong', {}, x.titulo), ' — ' + x.artista, el('small', {}, datosExtra(x))))));
  };

  cancion.addEventListener('input', () => {
    c.titulo = cancion.value;
    c.anio = '';
    c.album = '';
    extra.textContent = '';
    salida();
    clearTimeout(espera);
    const texto = cancion.value.trim();
    if (texto.length < 3) { sugerencias.hidden = true; return; }
    espera = setTimeout(async () => {
      const mio = ++ultima;
      aviso('Buscando…');
      sugerencias.hidden = false;
      try {
        const lista = await buscar(texto);
        if (mio === ultima) mostrar(lista);
      } catch (e) {
        if (mio === ultima) aviso('No se pudo buscar ahora. Podés escribir el título y el artista a mano.');
      }
    }, 700);
  });
  cancion.addEventListener('keydown', e => { if (e.key === 'Escape') sugerencias.hidden = true; });
  artista.addEventListener('input', () => { c.artista = artista.value; salida(); });

  return el('div', { class: 'slot' }, cancion, artista, extra, sugerencias);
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
      el('div', { class: 'slots' }, ...r.canciones.map(filaCancion)));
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
