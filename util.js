/* Funciones chicas que usan las dos páginas. */

// Crea un elemento: el('button', {class:'x', onclick: fn}, 'texto', otroElemento)
function el(tag, props, ...hijos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  n.append(...hijos.filter(h => h != null && h !== false));
  return n;
}

// Minúsculas, sin tildes ni símbolos: sirve para comparar títulos y armar nombres de archivo.
function norm(t) {
  return String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

function enYouTube(c) {
  return 'https://www.youtube.com/results?search_query=' + encodeURIComponent(c.titulo + ' ' + c.artista);
}
