// Administrador de la web: cambia fotos guardando directo en el repositorio de GitHub.
// La clave (token) vive solo en este equipo y viaja solo a api.github.com.
'use strict';
// La clave nunca se carga en una página sin candado
if(location.protocol==='http:'&&location.hostname.endsWith('zinguertech.com'))location.replace('https:'+location.href.slice(5));
const REPO = 'zinguertech/zinguertech.github.io', RAMA = 'main';
const $ = id => document.getElementById(id);
const leer = k => { try { return localStorage.getItem('zt-' + k); } catch { return null; } };
const anotar = (k, v) => { try { v == null ? localStorage.removeItem('zt-' + k) : localStorage.setItem('zt-' + k, v); } catch { /* sin guardado */ } };

/* ---------- GitHub ---------- */
let clave = leer('clave');
async function gh(ruta, op = {}) {
  let r;
  try {
    r = await fetch(`https://api.github.com/repos/${REPO}/${ruta}`, {
      method: op.metodo || 'GET', cache: 'no-store', credentials: 'omit',
      headers: { Authorization: 'Bearer ' + clave, Accept: op.crudo ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' },
      body: op.cuerpo && JSON.stringify(op.cuerpo),
    });
  } catch { throw new Error('No hay conexión. Probá de nuevo.'); }
  if (!r.ok) {
    const e = new Error(r.status === 401 ? 'La clave no sirve o ya venció. Tocá Salir y creá una nueva.'
      : r.status === 403 || r.status === 404 ? 'La clave no tiene permiso para cambiar tu web. Revisá que hayas elegido el repositorio zinguertech.github.io.'
      : `GitHub no pudo guardar el cambio (error ${r.status}). Probá de nuevo.`);
    e.estado = r.status; throw e;
  }
  return op.crudo ? r.text() : r.json();
}

/* ---------- Cambios sobre el HTML ---------- */
const NOMBRE = /^(.+?)(-\d{13})?\.(jpe?g|png|webp)$/i;
const base = src => { const m = src.split(/[?#]/)[0].split('/').pop().match(NOMBRE); return m && m[1]; };
const esc = t => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const regBase = b => `img/${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:-\\d{13})?\\.(?:jpe?g|png|webp)`;
function atributo(tag, n, v) {
  const limpio = tag.replace(new RegExp(`\\s${n}="[^"]*"`), '');
  return v == null ? limpio : limpio.replace(/\s*\/?>$/, () => ` ${n}="${esc(v)}">`);
}
// c: {ruta, rutaCelular, ancho, alto, posicion, alt, pie}; lo que falta no se toca. n: cuál, si la foto está en más de un lugar.
function cambiarHtml(html, b, c, n = 0) {
  const re = new RegExp(`<img\\b[^>]*\\ssrc="${regBase(b)}"[^>]*>`, 'g');
  const m = [...html.matchAll(re)][n];
  if (!m) throw new Error('No encontré esa foto en la web. Recargá la página y probá de nuevo.');
  let tag = m[0];
  if (c.ruta) {
    tag = tag.replace(/\ssrc="[^"]*"/, () => ` src="${esc(c.ruta)}"`);
    if (/\swidth="/.test(tag)) tag = atributo(atributo(tag, 'width', String(c.ancho)), 'height', String(c.alto));
  }
  if (c.posicion != null) tag = atributo(tag, 'style', `object-position:${c.posicion}% ${c.posicion}%`);
  if (c.alt != null) tag = atributo(tag, 'alt', c.alt);
  let antes = html.slice(0, m.index), despues = html.slice(m.index + m[0].length);
  if (c.pie != null) despues = despues.replace(/^\s*<figcaption>[^<]*<\/figcaption>/, () => `<figcaption>${esc(c.pie)}</figcaption>`);
  if (c.rutaCelular) {
    const i = antes.lastIndexOf('<source ');
    antes = antes.slice(0, i) + antes.slice(i).replace(/srcset="[^"]*"/, () => `srcset="${esc(c.rutaCelular)}"`);
  }
  return antes + tag + despues;
}
const cambiarContador = (html, codigo) => {
  const re = /(<meta name="zt-visitas" content=")[^"]*(">)/;
  if (!re.test(html)) throw new Error('La web no tiene preparado el contador.');
  return html.replace(re, (_, a, z) => a + codigo + z);
};

// Un solo commit con las fotos y el HTML: si algo falla, la web queda como estaba.
async function guardarEnWeb(mensaje, archivos, editar) {
  const hojas = [];
  for (const a of archivos) {
    const { sha } = await gh('git/blobs', { metodo: 'POST', cuerpo: { content: a.base64, encoding: 'base64' } });
    hojas.push({ path: a.ruta, mode: '100644', type: 'blob', sha });
  }
  for (let intento = 0; ; intento++) {
    const punta = (await gh(`git/ref/heads/${RAMA}`)).object.sha;
    const arbol = (await gh(`git/commits/${punta}`)).tree.sha;
    const html = await gh(`contents/index.html?ref=${punta}`, { crudo: true });
    const nuevo = editar(html);
    if (nuevo === html && !hojas.length) return;
    const t = await gh('git/trees', { metodo: 'POST', cuerpo: { base_tree: arbol, tree: [...hojas, { path: 'index.html', mode: '100644', type: 'blob', content: nuevo }] } });
    const c = await gh('git/commits', { metodo: 'POST', cuerpo: { message: mensaje, tree: t.sha, parents: [punta] } });
    try { await gh(`git/refs/heads/${RAMA}`, { metodo: 'PATCH', cuerpo: { sha: c.sha, force: false } }); return; }
    catch (e) { if (![409, 422].includes(e.estado) || intento > 1) throw e; } // alguien guardó en el medio: se rehace sobre lo nuevo
  }
}

/* ---------- Fotos ---------- */
// Achica la foto y, al redibujarla, le saca la ubicación y los demás datos del teléfono.
async function preparar(origen, maxAncho, maxAlto) {
  const f = Math.min(1, maxAncho / origen.width, maxAlto / origen.height);
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(origen.width * f); lienzo.height = Math.round(origen.height * f);
  const p = lienzo.getContext('2d');
  p.fillStyle = '#fff'; p.fillRect(0, 0, lienzo.width, lienzo.height);
  p.drawImage(origen, 0, 0, lienzo.width, lienzo.height);
  const blob = await new Promise(r => lienzo.toBlob(r, 'image/jpeg', .82));
  const url = await new Promise((si, no) => { const l = new FileReader(); l.onload = () => si(l.result); l.onerror = no; l.readAsDataURL(blob); });
  return { blob, ancho: lienzo.width, alto: lienzo.height, base64: url.split(',')[1] };
}

/* ---------- Pantallas ---------- */
const error = (caja, e) => { const p = caja.querySelector('.error'); p.textContent = e ? e.message : ''; p.hidden = !e; };
async function ocupado(boton, texto, tarea) {
  const antes = boton.textContent; boton.disabled = true; boton.textContent = texto;
  try { return await tarea(); } finally { boton.disabled = false; boton.textContent = antes; }
}
let relojAviso;
function avisar(t, seg) { clearTimeout(relojAviso); $('aviso').textContent = t; $('aviso').hidden = !t; if (seg) relojAviso = setTimeout(() => { $('aviso').hidden = true; }, seg * 1000); }

$('crear').href = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({
  name: 'Administrador de la web', description: 'Cambiar fotos de la web desde /editar/', target_name: 'ZinguerTech', expires_in: '366', contents: 'write' });

$('form-entrada').addEventListener('submit', async ev => {
  ev.preventDefault(); const f = ev.currentTarget; error(f);
  clave = $('clave').value.trim();
  try {
    // Crear un blob suelto no cambia nada, pero confirma que la clave puede escribir.
    await ocupado(f.querySelector('button'), 'Entrando…', () => gh('git/blobs', { metodo: 'POST', cuerpo: { content: 'ok', encoding: 'utf-8' } }));
    anotar('clave', clave); $('clave').value = ''; mostrar();
  } catch (e) { clave = null; error(f, e.estado === 401 ? new Error('Esa clave no es correcta. Copiala de nuevo completa.') : e); }
});
$('salir').addEventListener('click', () => { ['clave', 'gc-clave'].forEach(k => anotar(k)); clave = null; mostrar(); });
document.querySelectorAll('[data-cerrar]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));

function mostrar() {
  $('entrada').hidden = !!clave; $('panel').hidden = !clave;
  if (clave) { anotar('no-contar', '1'); $('web').src = '../?editar=' + Date.now(); } else $('web').removeAttribute('src');
}

$('web').addEventListener('load', () => {
  const d = $('web').contentDocument;
  if (!d || !d.querySelector('.hero-foto')) return;
  const estilo = d.createElement('style');
  estilo.textContent = 'main img{cursor:pointer}main img{outline:3px dashed #1A86C7;outline-offset:-3px}.prob img{outline-color:#fff}.hero{cursor:pointer}.movil{display:none!important}';
  d.head.append(estilo);
  d.addEventListener('click', ev => {
    const link = ev.target.closest('a');
    if (link && (link.getAttribute('href') || '').startsWith('#')) return;
    if (ev.target.closest('.lista button, summary')) return;
    ev.preventDefault();
    if (ev.target.closest('video')) return avisar('El video no se cambia desde acá.', 5);
    const img = ev.target.closest('main img') || (ev.target.closest('.hero') && d.querySelector('.hero-foto img'));
    if (img) abrirHoja(img);
  }, true);
});

let actual = null;
function abrirHoja(img) {
  const caja = img.getBoundingClientRect(), pie = img.nextElementSibling;
  const suBase = i => base(i.dataset.nueva || i.getAttribute('src') || '');
  actual = { img, n: [...img.ownerDocument.querySelectorAll('main img')].filter(i => suBase(i) === suBase(img)).indexOf(img), base: base(img.dataset.nueva || img.getAttribute('src')), portada: !!img.closest('.hero-foto'), pie: pie && pie.tagName === 'FIGCAPTION' ? pie : null, origen: null, anterior: null };
  error($('hoja')); $('archivo').value = ''; $('chica').hidden = true;
  $('muestra').src = img.currentSrc || img.src;
  $('muestra').style.objectPosition = $('web').contentWindow.getComputedStyle(img).objectPosition;
  const marco = document.querySelector('.marco'), prop = caja.width / caja.height;
  marco.style.aspectRatio = prop; marco.style.width = `min(100%, calc(46dvh * ${prop}))`;
  $('acomodar').value = 50; actual.movida = false;
  $('alt').value = img.alt; $('bloque-alt').hidden = actual.portada; $('alt').required = !actual.portada;
  $('bloque-pie').hidden = !actual.pie; $('pie').value = actual.pie ? actual.pie.textContent : ''; $('pie').required = !!actual.pie;
  $('hoja').showModal(); $('hoja').scrollTop = 0;
  cargarAnteriores(actual);
}
async function cargarAnteriores(a) {
  $('bloque-anteriores').hidden = true; $('anteriores').replaceChildren();
  if (a.portada) return; // la portada son dos archivos (compu y celular)
  let lista;
  try { lista = (await gh(`git/trees/${RAMA}?recursive=1`)).tree; } catch { return; }
  if (actual !== a) return;
  const re = new RegExp(`^${regBase(a.base)}$`), puesta = (a.img.dataset.nueva || a.img.getAttribute('src')).split('?')[0];
  lista.map(x => x.path).filter(p => re.test(p) && p !== puesta).reverse().forEach(p => {
    const b = document.createElement('button'), i = document.createElement('img');
    b.type = 'button'; b.setAttribute('aria-label', 'Volver a esta foto'); i.src = '../' + p; i.alt = '';
    b.append(i); b.addEventListener('click', () => { a.anterior = p; a.origen = null; $('chica').hidden = true; $('muestra').src = i.src; recentrar(); });
    $('anteriores').append(b); $('bloque-anteriores').hidden = false;
  });
}
const recentrar = () => { $('acomodar').value = 50; $('muestra').style.objectPosition = '50% 50%'; actual.movida = true; };
$('acomodar').addEventListener('input', () => { const v = $('acomodar').value; actual.movida = true; $('muestra').style.objectPosition = `${v}% ${v}%`; });
$('archivo').addEventListener('change', async () => {
  const f = $('archivo').files[0], a = actual; if (!f) return; error($('hoja'));
  try {
    const o = await createImageBitmap(f); if (actual !== a) return;
    a.origen = o; a.anterior = null; $('muestra').src = URL.createObjectURL(f);
    $('chica').hidden = Math.max(o.width, o.height) >= (a.portada ? 1400 : 700); recentrar();
  } catch { error($('hoja'), new Error('No pude abrir esa foto. Probá con otra o con una captura de pantalla de la foto.')); }
});

$('form-foto').addEventListener('submit', async ev => {
  ev.preventDefault(); error($('hoja')); const a = actual, c = {}, archivos = [];
  try {
    await ocupado($('guardar'), 'Guardando…', async () => {
      if (a.movida) c.posicion = Number($('acomodar').value);
      if (!a.portada) c.alt = $('alt').value.trim();
      if (a.pie) c.pie = $('pie').value.trim();
      let vista = null;
      if (a.origen) {
        const sello = Date.now(), g = await preparar(a.origen, a.portada ? 1920 : 1400, a.portada ? 1920 : 1400);
        c.ruta = `img/${a.base}-${sello}.jpg`; c.ancho = g.ancho; c.alto = g.alto; archivos.push({ ruta: c.ruta, base64: g.base64 });
        if (a.portada) { const m = await preparar(a.origen, 1640, 1230); c.rutaCelular = `img/${a.base}-celular-${sello}.jpg`; archivos.push({ ruta: c.rutaCelular, base64: m.base64 }); }
        vista = URL.createObjectURL(g.blob);
      } else if (a.anterior) {
        c.ruta = a.anterior; c.ancho = $('muestra').naturalWidth; c.alto = $('muestra').naturalHeight; vista = $('muestra').src;
      }
      await guardarEnWeb('Foto cambiada desde el administrador: ' + (c.alt || 'portada'), archivos, h => cambiarHtml(h, a.base, c, a.n));
      if (vista) { a.img.dataset.nueva = c.ruta; const s = a.portada && a.img.parentElement.querySelector('source'); if (s) s.remove(); a.img.src = vista; }
      if (a.movida) a.img.style.objectPosition = `${c.posicion}% ${c.posicion}%`;
      if (!a.portada) a.img.alt = c.alt;
      if (a.pie) a.pie.textContent = c.pie;
    });
    $('hoja').close(); esperarPublicacion(c.ruta);
  } catch (e) { error($('hoja'), e); }
});
let espera = 0;
async function esperarPublicacion(ruta) {
  const yo = ++espera;
  if (!ruta) return avisar('Guardado. En uno o dos minutos se ve en tu web.', 10);
  avisar('Guardado. Se está publicando, tarda uno o dos minutos…');
  for (let i = 0; i < 24; i++) {
    await new Promise(r => setTimeout(r, 15000)); if (yo !== espera) return;
    try { if ((await (await fetch('../?v=' + Date.now(), { cache: 'no-store' })).text()).includes(ruta)) return avisar('Listo, la foto nueva ya está en tu web.', 12); } catch { /* sigue esperando */ }
  }
  avisar('El cambio quedó guardado, pero GitHub está tardando en publicarlo. Miralo más tarde.');
}

/* ---------- Visitas (GoatCounter) ---------- */
async function gc(ruta, q) {
  let r;
  try { r = await fetch(`https://${leer('gc-codigo')}.goatcounter.com/api/v0/${ruta}?${new URLSearchParams(q)}`, { cache: 'no-store', credentials: 'omit', headers: { Authorization: 'Bearer ' + leer('gc-clave'), 'Content-Type': 'application/json' } }); }
  catch { throw new Error('No pude conectar con el contador. Revisá el código y tu conexión.'); }
  if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'La clave del contador no es correcta o no tiene permiso para leer.' : `El contador no respondió bien (error ${r.status}).`);
  return r.json();
}
$('ver-visitas').addEventListener('click', () => { pantallaVisitas(); $('visitas').showModal(); });
function pantallaVisitas() {
  const listo = !!(leer('gc-codigo') && leer('gc-clave'));
  $('form-visitas').hidden = listo; $('datos-visitas').hidden = !listo;
  $('gc-codigo').value = leer('gc-codigo') || '';
  if (listo) cargarVisitas(Number(document.querySelector('.periodos [aria-pressed=true]').dataset.dias));
}
$('form-visitas').addEventListener('submit', async ev => {
  ev.preventDefault(); const f = ev.currentTarget; error(f);
  const codigo = $('gc-codigo').value.trim();
  anotar('gc-codigo', codigo); anotar('gc-clave', $('gc-clave').value.trim());
  try {
    await ocupado(f.querySelector('.btn:not(.claro)'), 'Conectando…', async () => {
      await gc('stats/total', {});
      await guardarEnWeb('Contador de visitas conectado', [], h => cambiarContador(h, codigo));
    });
    $('gc-clave').value = ''; pantallaVisitas();
  } catch (e) { anotar('gc-clave'); error(f, e); }
});
document.querySelector('.periodos').addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return;
  document.querySelectorAll('.periodos button').forEach(x => x.setAttribute('aria-pressed', x === b));
  cargarVisitas(Number(b.dataset.dias));
});
const fecha = d => new Date(d + 'T12:00').toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
function lista(ul, filas) {
  ul.replaceChildren(...(filas.length ? filas : [['Todavía no hay visitas', '']]).map(([n, v]) => {
    const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('b');
    a.textContent = n; b.textContent = v; li.append(a, b); return li;
  }));
}
let pedido = 0;
async function cargarVisitas(dias) {
  const yo = ++pedido, caja = $('datos-visitas'); error(caja); $('total').textContent = '…';
  const desde = dias ? new Date() : new Date('2026-12-01T00:00');
  if (dias) desde.setDate(desde.getDate() - dias + 1);
  desde.setHours(0, 0, 0, 0);
  const hasta = new Date(); hasta.setHours(23, 0, 0, 0);
  const q = { start: desde.toISOString(), end: hasta.toISOString() };
  try {
    const [t, l, o] = await Promise.all([gc('stats/total', q), gc('stats/locations', { ...q, limit: 8 }), gc('stats/toprefs', { ...q, limit: 8 })]);
    const ar = l.stats.some(x => x.id === 'AR') ? (await gc('stats/locations/AR', { ...q, limit: 10 })).stats : [];
    if (yo !== pedido) return;
    $('total').textContent = t.total.toLocaleString('es-AR');
    const ds = t.stats || [], max = Math.max(1, ...ds.map(x => x.daily));
    $('barras').replaceChildren(...ds.map(x => {
      const c = document.createElement('div'), i = document.createElement('i');
      c.tabIndex = 0; c.dataset.texto = `${fecha(x.day)}: ${x.daily} ${x.daily === 1 ? 'visita' : 'visitas'}`; c.setAttribute('aria-label', c.dataset.texto); c.setAttribute('role', 'img');
      i.style.height = x.daily / max * 100 + '%'; c.append(i); return c;
    }));
    $('desde').textContent = ds.length > 1 ? fecha(ds[0].day) : ''; $('hasta').textContent = ds.length ? fecha(ds[ds.length - 1].day) : '';
    const paises = new Intl.DisplayNames('es', { type: 'region' });
    const pais = x => { try { return x.id ? paises.of(x.id) : 'Sin datos'; } catch { return x.name || 'Sin datos'; } };
    const prov = ar.filter(x => x.name && x.name !== '(unknown)');
    const resto = l.stats.flatMap(x => {
      if (x.id !== 'AR' || !prov.length) return [[pais(x), x.count]];
      const falta = x.count - prov.reduce((s, p) => s + p.count, 0);
      return [...prov.map(p => [`${p.name}, Argentina`, p.count]), ...(falta > 0 ? [['Argentina, sin provincia', falta]] : [])];
    });
    lista($('lugares'), resto); lista($('origenes'), o.stats.map(x => [x.name || 'Directo o por WhatsApp', x.count]));
  } catch (e) { if (yo === pedido) { $('total').textContent = '—'; error(caja, e); } }
}

mostrar();
