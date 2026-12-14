/* Quizzy: lista de quizzes, rondas y reproductor de muestras. */

const vista = document.getElementById('vista');
const botonInicio = document.getElementById('inicio');
const CLAVE = 'quizzy:elecciones';

const quizzes = new Map(); // id del quiz -> datos
let ids = [];              // ids en el orden de datos/quizzes.json
let elecciones = leer();   // { idQuiz: { idRonda: indiceElegido } }
let aviso = null;          // párrafo donde se muestran avisos de la ronda actual

function leer() {
  try { return JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch (e) { return {}; }
}
function guardar() {
  try { localStorage.setItem(CLAVE, JSON.stringify(elecciones)); } catch (e) {}
}

/* ---------- Carga de datos ---------- */

async function cargarTodo() {
  if (ids.length) return;
  const r = await fetch('datos/quizzes.json');
  if (!r.ok) throw new Error('No se pudo leer datos/quizzes.json');
  const lista = (await r.json()).quizzes || [];
  const datos = await Promise.all(lista.map(async id => {
    try {
      const x = await fetch('datos/' + id + '.json');
      if (!x.ok) return null;
      const q = await x.json();
      q.id = id;
      return q;
    } catch (e) { return null; }
  }));
  datos.forEach(q => {
    if (q && Array.isArray(q.rondas) && q.rondas.length) {
      quizzes.set(q.id, q);
      ids.push(q.id);
    }
  });
}

/* ---------- Rutas: #  = inicio, #rock = quiz "rock" ---------- */

async function ruta() {
  detener();
  const id = decodeURIComponent(location.hash.slice(1));
  botonInicio.hidden = !id;
  vista.replaceChildren(el('p', { class: 'info' }, 'Cargando…'));
  try {
    await cargarTodo();
  } catch (e) {
    vista.replaceChildren(el('p', {}, 'No pude cargar los quizzes. Si abriste el archivo con doble clic, probá con la extensión Live Server de VS Code o subilo a GitHub Pages.'));
    return;
  }
  if (!id) return hall();
  const q = quizzes.get(id);
  if (!q) {
    vista.replaceChildren(el('p', {}, 'No encontré ese quiz.'), el('a', { class: 'btn', href: '#' }, 'Ir al inicio'));
    return;
  }
  jugar(q);
}

function hall() {
  const lista = el('div', { class: 'lista' });
  ids.forEach(id => {
    const q = quizzes.get(id);
    const hechas = q.rondas.filter(r => (elecciones[id] || {})[r.id] !== undefined).length;
    const estado = hechas === 0 ? 'sin empezar' : hechas === q.rondas.length ? 'completado' : hechas + ' de ' + q.rondas.length;
    lista.append(el('a', { class: 'tarjeta', href: '#' + encodeURIComponent(id) },
      el('strong', {}, q.nombre),
      el('span', { class: 'mute' }, (q.epoca ? q.epoca + ' · ' : '') + estado)));
  });
  vista.replaceChildren(el('h2', {}, 'Elegí un quiz'), lista);
}

/* ---------- Juego ---------- */

function jugar(q) {
  const mias = () => (elecciones[q.id] = elecciones[q.id] || {});
  let i = q.rondas.findIndex(r => mias()[r.id] === undefined);
  if (i < 0) i = q.rondas.length;

  const pintar = () => {
    detener();
    if (i >= q.rondas.length) return final();
    const r = q.rondas[i];
    const elegida = mias()[r.id];

    const opciones = el('div', { class: 'opciones' });
    r.canciones.forEach((c, k) => {
      const clases = 'op' + (elegida === k ? ' mia' : '') + (elegida !== undefined && elegida !== k ? ' fuera' : '');
      const boton = el('button', {
        class: clases,
        'aria-pressed': String(elegida === k),
        onclick: () => {
          mias()[r.id] = k;
          guardar();
          Votos.registrar(q.id, r.id, k);
          pintar();
        }
      }, el('span', { class: 't' }, c.titulo, el('small', {}, c.artista)));
      const play = el('button', {
        class: 'play',
        'aria-label': 'Escuchar muestra de ' + c.titulo,
        onclick: () => alternar(play, c)
      }, '▶');
      opciones.append(el('div', { class: 'celda' }, boton, play));
    });

    aviso = el('p', { class: 'info', 'aria-live': 'polite' });
    const siguiente = el('button', {
      class: 'siguiente',
      onclick: () => { i++; pintar(); }
    }, i === q.rondas.length - 1 ? 'Ver mis elegidas' : 'Siguiente');
    siguiente.hidden = elegida === undefined;

    vista.replaceChildren(
      el('p', { class: 'paso' }, q.nombre + ' · ronda ' + (i + 1) + ' de ' + q.rondas.length),
      el('progress', { max: q.rondas.length, value: i, 'aria-label': 'Progreso' }),
      el('div', { class: 'fila' }, el('h2', {}, r.titulo), el('p', { class: 'consigna' }, 'Elegí una canción')),
      opciones, aviso, siguiente
    );

    if (elegida !== undefined) {
      Votos.obtener(q.id, r.id).then(c => mostrarVotos(c, opciones, elegida)).catch(() => {});
    }
  };

  const final = () => {
    vista.replaceChildren(
      el('p', { class: 'paso' }, 'Terminaste'),
      el('h2', {}, 'Tus elegidas'),
      el('div', { class: 'resumen' }, ...q.rondas.map(r => {
        const c = r.canciones[mias()[r.id]];
        return el('p', {}, el('strong', {}, r.titulo + ': '), c ? c.titulo + ' · ' + c.artista : 'sin elegir');
      })),
      el('div', { class: 'acciones' },
        el('button', { class: 'primario', onclick: () => { elecciones[q.id] = {}; guardar(); i = 0; pintar(); } }, 'Jugar de nuevo'),
        el('a', { class: 'btn', href: '#' }, 'Volver al inicio'))
    );
  };

  pintar();
}

// Solo se usa si votos.js devuelve datos: muestra el porcentaje de cada opción.
function mostrarVotos(conteos, opciones, elegida) {
  if (!Array.isArray(conteos)) return;
  const total = conteos.reduce((a, b) => a + b, 0);
  if (!total) return;
  opciones.querySelectorAll('.op').forEach((b, k) => {
    const p = Math.round(conteos[k] * 100 / total);
    b.append(el('span', { class: 'pct' }, p + '%'), el('div', { class: 'relleno', style: 'width:' + p + '%' }));
  });
  if (aviso) aviso.textContent = 'El ' + Math.round(conteos[elegida] * 100 / total) + '% eligió esta canción';
}

/* ---------- Muestras de audio (API de iTunes, gratis y sin clave) ---------- */

const audio = new Audio();
const muestras = new Map(); // "titulo|artista" -> url o null
let sonando = null;         // botón ▶ que está sonando
let pedido = 0;             // sirve para ignorar respuestas que llegan tarde

audio.addEventListener('ended', () => detener());

async function buscarMuestra(c) {
  const clave = c.titulo + '|' + c.artista;
  if (muestras.has(clave)) return muestras.get(clave);
  const url = 'https://itunes.apple.com/search?media=music&entity=song&limit=10&term=' +
    encodeURIComponent(c.titulo + ' ' + c.artista);
  const r = await fetch(url);
  if (!r.ok) throw new Error('iTunes respondió ' + r.status);
  const resultados = (await r.json()).results || [];
  const titulo = norm(c.titulo);
  const artista = norm(c.artista.split(/ y | & |, | ft\.? /i)[0]);
  const conTitulo = resultados.filter(x => x.previewUrl && norm(x.trackName).includes(titulo));
  const hit = conTitulo.find(x => norm(x.artistName).includes(artista)) || conTitulo[0];
  const resultado = hit ? hit.previewUrl : null;
  muestras.set(clave, resultado);
  return resultado;
}

async function alternar(boton, c) {
  if (sonando === boton) { detener(); return; }
  detener();
  const mio = ++pedido;
  boton.textContent = '…';
  let url = null;
  try { url = await buscarMuestra(c); } catch (e) {}
  if (mio !== pedido) { boton.textContent = '▶'; return; }
  if (!url) { boton.textContent = '▶'; sinMuestra(c); return; }
  audio.src = url;
  try {
    await audio.play();
  } catch (e) {
    if (mio === pedido) { boton.textContent = '▶'; sinMuestra(c); }
    return;
  }
  if (mio !== pedido) return;
  sonando = boton;
  boton.textContent = '❚❚';
  boton.setAttribute('aria-label', 'Pausar');
  if (aviso) aviso.replaceChildren();
}

function detener() {
  pedido++;
  audio.pause();
  if (sonando) {
    sonando.textContent = '▶';
    sonando.setAttribute('aria-label', 'Escuchar muestra');
    sonando = null;
  }
}

function sinMuestra(c) {
  if (!aviso) return;
  aviso.replaceChildren('No encontré una muestra de «' + c.titulo + '». ',
    el('a', { href: enYouTube(c), target: '_blank', rel: 'noopener' }, 'Buscarla en YouTube'));
}

window.addEventListener('hashchange', ruta);
ruta();
