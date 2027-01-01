/* Manual de OpenFOAM: todo sale de window.MANUAL (datos.js, lo genera construir.py). Funciona también abierto como fichero. */
"use strict";
const M = window.MANUAL || { secciones: [], arbol: [], fallos: [], glosario: [], plantillas: [], temas: [], catalogos: {}, rutas: {} };
const $ = id => document.getElementById(id);
function el(etq, at = {}, ...hijos) {
  const n = document.createElement(etq);
  for (const [k, v] of Object.entries(at)) {
    if (v == null || v === false) continue;
    if (k === "text") n.textContent = v; else if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? "" : v);
  }
  n.append(...hijos.flat(Infinity).filter(x => x != null && x !== false));
  return n;
}
const llano = s => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const slug = s => llano(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const PAGS = M.secciones.flatMap(s => s.paginas.map(p => ({ ...p, sec: s, ruta: s.id + "/" + p.id })));
const porRuta = new Map(PAGS.map(p => [p.ruta, p]));
const FASES = { malla: "Malla", arranque: "Arranque", calculo: "Cálculo", resultados: "Resultados", python: "Python", maquina: "Máquina" };

/* ---- código en color; en los diccionarios, las palabras clave del árbol llevan su explicación */
const CLAVES = new Map();
for (const a of M.arbol) for (const c of a.claves || []) if (/^[A-Za-z_]\w+$/.test(c.k) && !CLAVES.has(c.k)) CLAVES.set(c.k, c.v.replace(/[`*]/g, ""));
const RE = {
  foam: /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|^[ \t]*#\w+)|("[^"\n]*")|(\$?[A-Za-z_][\w.]*)|([-+]?\b\d[\d.]*(?:e[-+]?\d+)?\b)/gim,
  cpp: /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|^[ \t]*#\w+)|("(?:\\.|[^"\\\n])*")|(\b(?:const|if|else|for|while|return|class|public|private|void|scalar|vector|label|word|auto|template|typename|namespace|new|override|virtual)\b)|(\b\d[\d.]*(?:e[-+]?\d+)?\b)/gim,
  python: /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(\b(?:def|return|import|from|as|if|elif|else|for|while|in|not|and|or|is|with|try|except|finally|raise|class|lambda|None|True|False|yield|pass|break|continue)\b)|(\b\d[\d.]*(?:e[-+]?\d+)?\b)/gim,
  bash: /((?:^|(?<=\s))#[^\n]*)|("(?:\\.|[^"\\])*"|'[^']*')|(\b(?:if|then|else|elif|fi|for|do|done|while|case|esac|in|function|export|source|cd|exit|return)\b)|((?!))/gm,
};
function colorea(txt, leng) {
  const re = RE[{ sh: "bash", shell: "bash", py: "python", "c++": "cpp", c: "cpp", openfoam: "foam" }[leng] || leng], sal = document.createDocumentFragment();
  if (!re) { sal.append(txt); return sal; }
  const foam = re === RE.foam; let u = 0, m; re.lastIndex = 0;
  while ((m = re.exec(txt))) {
    if (!m[0]) { re.lastIndex++; continue; }
    if (m.index > u) sal.append(txt.slice(u, m.index));
    const s = m[0], ayuda = foam && m[3] ? CLAVES.get(s) : null;
    const cl = m[1] ? "k-com" : m[2] ? "k-txt" : m[4] ? "k-num" : foam ? (ayuda ? "k-gl" : "") : "k-cla";
    sal.append(cl ? el("span", { class: cl, title: ayuda, text: s }) : s);
    u = m.index + s.length;
  }
  sal.append(txt.slice(u));
  return sal;
}
async function copiar(txt, boton) {
  let bien = true;
  try { await navigator.clipboard.writeText(txt); }
  catch (e) {                                            // sin HTTPS el navegador no deja usar clipboard
    const t = el("textarea", { style: "position:fixed;opacity:0" }); t.value = txt; document.body.append(t); t.select();
    bien = document.execCommand("copy"); t.remove(); boton.focus();
  }
  const era = boton.dataset.era ||= boton.textContent; boton.textContent = bien ? "Copiado" : "No se pudo copiar"; setTimeout(() => boton.textContent = era, 1600);
}
/* Identifica un fragmento por su contenido, sin comentarios ni espacios: igual que huella() de construir.py. Si cambia el fragmento, deja de constar como probado. */
function huella(txt) { let h = 2166136261; for (const c of txt.replace(/\/\/[^\n]*/g, "").replace(/\s+/g, "")) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; return h.toString(16).padStart(8, "0"); }
const sello = (txt, leng) => { const d = leng === "foam" && (M.probado || {})[huella(txt)]; return d ? el("small", { class: "sello" }, el("b", { text: "Probado" }), " " + d) : null; };
const codigo = (txt, leng, titulo) => el("div", { class: "cod" },
  el("div", { class: "cod-c" }, el("span", { text: titulo || { foam: "OpenFOAM", bash: "Terminal", python: "Python", cpp: "C++" }[leng] || "Texto" }), el("button", { type: "button", text: "Copiar", onclick: e => copiar(txt.replace(/\n*$/, "\n"), e.target) })),
  el("pre", { tabindex: "0" }, el("code", {}, colorea(txt, leng))), sello(txt, leng));

/* ---- Markdown */
const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/* Fórmulas: $…$ y $$…$$, solo en los textos «A fondo» (en el resto, $ es de las variables de OpenFOAM). Se pintan con MathML, que ya trae el navegador. */
let conMat = false;
const matReg = (n, nivel, re, bl) => ({ name: n, level: nivel, start: s => { if (!conMat) return; const i = s.search(bl ? /\n\$\$/ : /\$/); return i < 0 ? undefined : i; }, tokenizer(s) { const m = conMat && re.exec(s); return m ? { type: n, raw: m[0], tex: m[1].trim() } : undefined; }, renderer: t => `<span class="mat${bl ? " mb" : ""}" data-x="${encodeURIComponent(t.tex)}"></span>` });
marked.use({ extensions: [matReg("matB", "block", /^\$\$([\s\S]+?)\$\$(?:\n|$)/, true), matReg("matL", "inline", /^\$(?!\s)([^$\n]+?)\$(?![\w])/)] });
marked.use({ gfm: true, renderer: {
  code: (c, info) => { const [, l, t] = /^(\S*)(?:.*?title="([^"]*)")?/.exec(info || ""); return `<pre data-l="${esc(l || "")}" data-t="${esc(t || "")}">${esc(c)}</pre>`; },
  html: h => esc(typeof h === "string" ? h : h.text),
} });
const NOTAS = { TRUCO: "Truco", FALLO: "Esto falla", OJO: "Ojo", MEDIDO: "Comprobado", REGLA: "Regla" };
/* Una figura: dibujo vectorial (figuras/X.svg, dentro de datos.js) o imagen (web/img/X.webp). escala: [mapa, mínimo, máximo] */
function figura(id, pie, escala) {
  const svg = M.figuras[id];
  const f = el("figure", { class: "fig" }, svg ? el("div", { class: "fsvg", tabindex: "0" }) : el("img", { src: `img/${id}.webp`, alt: llana(pie), loading: "lazy" }), escala && el("div", { class: "escala" }, el("span", { text: escala[1] }), el("i", { class: escala[0] }), el("span", { text: escala[2] })), pie && el("figcaption", {}, enLinea(pie)));
  if (svg) f.firstChild.innerHTML = svg;
  return f;
}
function prosa(md, base, mat) {
  const n = el("div", { class: "prosa" });
  conMat = !!mat; try { n.innerHTML = DOMPurify.sanitize(marked.parse(md || "")); } finally { conMat = false; }
  for (const x of n.querySelectorAll(".mat")) { const tex = decodeURIComponent(x.dataset.x); katex.render(tex, x, { output: "mathml", displayMode: x.classList.contains("mb"), throwOnError: false }); if (x.classList.contains("mb")) x.tabIndex = 0; }
  for (const p of n.querySelectorAll("pre")) p.replaceWith(codigo(p.textContent.replace(/\n$/, ""), p.dataset.l, p.dataset.t));
  for (const t of n.querySelectorAll("table")) { const c = el("div", { class: "tabla", tabindex: "0" }); t.replaceWith(c); c.append(t); }
  for (const b of n.querySelectorAll("blockquote")) {
    const p = b.firstElementChild, m = p && /^\s*\[!(\w+)\][ \t]*\n?/.exec(p.textContent);
    if (!m || !NOTAS[m[1].toUpperCase()]) continue;
    const t = p.firstChild; t.textContent = t.textContent.replace(/^\s*\[!\w+\]\s*/, "");
    if (!p.textContent.trim() && !p.children.length) p.remove();
    b.replaceWith(el("div", { class: "nota " + m[1].toLowerCase() }, el("b", { text: NOTAS[m[1].toUpperCase()] }), ...b.childNodes));
  }
  for (const i of n.querySelectorAll('img[src^="fig/"]')) { const p = i.parentElement, f = figura(i.getAttribute("src").slice(4), i.alt); if (p.tagName === "P" && p.childNodes.length === 1) p.replaceWith(f); else i.replaceWith(f); }
  if (base) { const vistos = new Set();
    for (const h of n.querySelectorAll("h2, h3")) {
      let s = slug(h.textContent) || "apartado"; while (vistos.has(s)) s += "-2"; vistos.add(s);
      h.id = "a-" + s; h.dataset.t = h.textContent; h.append(el("a", { class: "ancla", href: `#/${base}/${s}`, "aria-label": "Enlace a este apartado", text: "#" }));
    } }
  for (const a of n.querySelectorAll("a[href^=http]")) { a.target = "_blank"; a.rel = "noopener"; }
  return n;
}
const enLinea = md => { const n = prosa(md); return n.children.length === 1 && n.firstChild.tagName === "P" ? [...n.firstChild.childNodes] : [n]; };

/* ---- vistas */
const TEMAS = M.temas.map(t => ({ ...t, bloques: t.bloques.map(b => ({ ...b, pags: b.paginas.map(r => porRuta.get(r)).filter(Boolean) })) })).map(t => ({ ...t, pags: t.bloques.flatMap(b => b.pags) }));
const deTema = (xs, id) => { const t = TEMAS.find(x => x.id === id); return xs.filter(x => t && t.pags.some(p => p.ruta === x.pagina)); };    // archivos o fallos cuya página es de ese tema
const temaCat = c => TEMAS.find(t => (t.catalogos || []).includes(c));
const llana = s => (s || "").replace(/\]\([^)]*\)/g, "").replace(/[\[`*]/g, "");
const quieto = matchMedia("(prefers-reduced-motion: reduce)");
function mueve(f) {                                       // cambios que se deslizan donde el navegador sabe hacerlo; si no, directos
  const foco = document.activeElement && document.activeElement.dataset.f, g = () => { f(); if (foco) { const n = document.querySelector(`[data-f="${CSS.escape(foco)}"]`); if (n) n.focus({ preventScroll: true }); } };
  if (document.startViewTransition && !quieto.matches) document.startViewTransition(g); else g();
}
const bloque = (cl, n, tit, ...h) => el("section", { class: "bq " + cl }, tit && el("h2", {}, n && el("i", { text: n }), tit), ...h);
const cabecera = (tit, que, ...h) => el("div", { class: "cabt" }, el("div", {}, h, el("h1", { text: tit })), que && el("p", { class: "res", text: que }));
const lista = (xs, cl) => el("ul", { class: cl }, xs.map(x => el("li", {}, enLinea(x))));

/* ---- piezas del caso: la portada las lista y cada una tiene su lista al lado */
let PIEZA = null;                                          // la pieza en la que se está: una guía puede salir en varias
const PIEZAS = (M.caso || []).map(f => ({ ...f, t: TEMAS.find(t => t.id === f.pieza) })).filter(f => f.t);
const deCatalogo = t => (t.catalogos || []).find(c => M.catalogos[c] && M.catalogos[c].fichas.length);
const rotulo1 = (C, f) => C.titular ? f[C.titular] : f.id;
function piezaDe(r, p) {                                   // primero donde ya se estaba; luego la de la página; luego quien la tenga de atajo
  const suya = t => t.pags.some(q => q.ruta === p.ruta), atajo = t => (t.atajos || []).some(x => x.a === r);
  return PIEZA && (suya(PIEZA) || atajo(PIEZA)) ? PIEZA : TEMAS.find(t => t.id !== "empezar" && suya(t)) || TEMAS.find(t => t.id !== "empezar" && atajo(t)) || TEMAS.find(suya);
}
function miga(t, ...mas) {                                 // Montar / pieza (con la lista de las demás) / …
  const sep = () => el("span", { text: "/" });
  return el("nav", { class: "miga", "aria-label": "Dónde estás" }, t && t.id === "empezar" ? el("a", { href: "#/guias", text: "Guías" }) : el("a", { href: "#/", text: "Montar" }), sep(),
    t && t.id === "empezar" ? el("span", { text: t.titulo }) : t && el("details", { class: "salta" }, el("summary", { text: t.titulo }), el("div", {}, PIEZAS.map((f, i) => el("a", { href: "#/tema/" + f.t.id, "aria-current": f.t === t && "true" }, el("i", { text: i + 1 }), f.t.titulo)))),
    mas.filter(Boolean).map(x => [sep(), x]));
}

/* ---- portada */
function portada() {
  document.title = "Manual de OpenFOAM";
  const caja = el("input", { type: "search", placeholder: "kOmega, entrada por caudal, bounding k…", "aria-label": "Buscar en el manual", autocomplete: "off" }), sal = el("div", { class: "resl" });
  conSugerencias(caja, sal, 7);
  const fila = f => { const c = deCatalogo(f.t), n = c && M.catalogos[c].fichas.length;
    return el("div", { class: "pz" }, el("i", { text: PIEZAS.indexOf(f) + 1 }), el("div", { class: "pzt" }, el("a", { href: "#/tema/" + f.t.id, text: f.t.titulo }), el("p", {}, f.ficheros.map(x => el("a", { href: "#/arbol/" + x, text: x.replace(/^(system|constant)\//, "") })))),
      el("div", { class: "pzo" }, f.directos.map(x => el("a", { class: "bot", href: "#/" + x.a, text: x.t, onclick: () => PIEZA = f.t })), el("a", { class: "mas", href: "#/tema/" + f.t.id, text: n ? `los ${n}` : "todo" }))); };
  const pie = [["#/empezar/plantear", "Empezar de cero", "Un caso entero en ocho pasos."], ["#/plantillas", "Partir de un caso hecho", `${M.plantillas.length} casos que se copian y funcionan.`], ["#/empezar/adaptar/que-fichero-tocas-para-cada-cambio", "¿Qué fichero toco?", "Para cada cambio, el fichero y la línea."], ["#/fallos", "Algo ha fallado", "Pega el log y te dice qué ha pasado."]];
  return el("div", { class: "pag" }, el("section", { class: "bq busq" }, el("h1", { text: "¿Qué quieres montar?" }), el("div", {}, el("label", { class: "lema" }, caja), sal)),
    [...new Set(PIEZAS.map(f => f.grupo))].map(g => el("section", { class: "bq piezas" }, el("h2", { text: g }), PIEZAS.filter(f => f.grupo === g).map(fila))),
    el("nav", { class: "cuatro", "aria-label": "Otras entradas" }, pie.map(([h, t, d]) => el("a", { class: "gu", href: h }, el("b", { text: t }), el("small", { text: d })))));
}

/* ---- todas las guías, en una pantalla */
function guias() {
  document.title = "Guías · Manual de OpenFOAM";
  const enl = (h, t, d) => el("a", { href: h, title: d && llana(d) }, t), emp = TEMAS.find(t => t.id === "empezar"), pags = ps => ps.map(p => enl("#/" + p.ruta, p.titulo, p.resumen));
  const fila = (t, xs, h) => el("div", { class: "gf" }, el("h2", {}, h ? el("a", { href: h, text: t }) : t), el("div", {}, xs));
  return el("div", { class: "pag" }, cabecera("Guías", "Todo lo que hay escrito, en una pantalla."),
    el("section", { class: "bq guiast" }, fila("Empezar de cero", pags(emp.bloques[0].pags)),
      fila("Para consultar", [...pags(emp.bloques.slice(1).flatMap(b => b.pags)), enl("#/arbol", "Qué hace cada archivo"), enl("#/glosario", "Glosario")]),
      PIEZAS.filter(f => f.t.pags.length).map(f => fila(f.t.titulo, pags(f.t.pags), "#/tema/" + f.t.id))));
}

/* ---- la lista de una pieza: sus opciones, lo que se suele querer hacer y sus guías */
const ESTADO = {};
const estrecho = () => innerWidth <= 1000;
function lado(t, aqui, indice) {                           // aqui: ruta abierta; indice: apartados de la guía abierta
  const cid = deCatalogo(t), C = cid && M.catalogos[cid], E = ESTADO[t.id] ||= { q: "", f: {}, dec: -1, ayuda: false, tareas: false };
  const enl = (h, x, sub, cl) => el("a", { class: cl, href: "#/" + h, "aria-current": h === aqui && "page" }, el("b", { text: x }), sub && el("small", { text: sub }));
  const guia = p => [enl(p.ruta, p.titulo.replace(/^(\d+)\.\s*/, "$1. ")), indice && p.ruta === indice.ruta && el("div", { class: "sub" }, indice.xs.map(x => el("a", { href: `#/${p.ruta}/${x.s}`, "data-s": "a-" + x.s, "aria-current": `${p.ruta}/${x.s}` === aqui && "page", onclick: x.al }, x.t)))];
  const tareas = [(t.atajos || []).length > 0 && el("h3", { text: "Quiero…" }), (t.atajos || []).map(x => enl(x.a, x.t)), t.bloques.map(b => b.pags.length > 0 && [el("h3", { text: b.titulo && t.bloques.length > 1 ? b.titulo : "Guías enteras" }), b.pags.map(guia)]),
    (t.plantillas || []).length > 0 && [el("h3", { text: "Casos hechos" }), t.plantillas.map(n => M.plantillas.find(p => p.nombre === n)).filter(Boolean).map(p => enl("plantillas/" + p.nombre, p.titulo || p.nombre))]];
  const nav = el("details", { class: "bq lado" + (C ? "" : " tar"), open: !estrecho() || !aqui }, el("summary", {}, el("h2", { text: C ? C.titulo : t.titulo })));
  if (!C) { nav.append(el("nav", { "aria-label": t.titulo }, tareas)); return nav; }
  const por = new Map(C.fichas.map(f => [f.id, f])), lis = el("nav", { "aria-label": C.titulo }), ayu = el("div", { class: "ayu" });
  const f1 = (f, sub) => enl(`catalogo/${cid}/${f.id}`, rotulo1(C, f), sub && llana(f.que), "m");
  const pinta = () => {
    const d = C.decisiones[E.dec], q = llano(E.q), filtra = !!(q || d || Object.values(E.f).some(Boolean));
    const pasa = f => (!q || llano([f.id, f.nombre, f.grupo, f.que].join(" ")).includes(q)) && C.filtros.every(x => !E.f[x.k] || (f.filtros[x.k] || []).includes(E.f[x.k])) && (!d || d.fichas.includes(f.id));
    const ve = (d ? d.fichas.map(i => por.get(i)) : C.fichas).filter(pasa), dest = C.fichas.filter(f => f.destacada);
    lis.replaceChildren(...[filtra ? [el("h3", {}, `${ve.length} de ${C.fichas.length} `, el("button", { class: "lim", type: "button", text: "Quitar filtros", onclick: () => { Object.assign(E, { q: "", f: {}, dec: -1 }); caja.value = ""; pinta(); } })), d && el("p", { class: "porque" }, enLinea(d.porque)), ve.map(f => f1(f, true)), !ve.length && el("p", { class: "vacio", text: "Ninguno cumple todo eso." })]
      : [C.decisiones.some(x => x.id) && [el("h3", { text: "Situaciones, con todos sus campos" }), C.decisiones.filter(x => x.id).map(x => enl(`situacion/${cid}/${x.id}`, x.titulo))], dest.length < C.fichas.length && [el("h3", { text: "Los más usados" }), dest.map(f => f1(f, true))], [...new Set(C.fichas.map(f => f.grupo))].map(g => [g, C.fichas.filter(f => f.grupo === g && (!f.destacada || dest.length === C.fichas.length))]).filter(x => x[1].length).map(([g, fs]) => [el("h3", { text: g }), fs.map(f => f1(f))])]].flat(Infinity).filter(Boolean));
    ayu.replaceChildren(...C.filtros.map(x => el("div", { class: "fg" }, el("b", { text: x.titulo }), x.valores.map(v => el("button", { class: "chip", type: "button", "aria-pressed": String(E.f[x.k] === v), text: v, onclick: () => { E.f[x.k] = E.f[x.k] === v ? null : v; pinta(); } })))),
      el("div", { class: "fg" }, el("b", { text: "O tu situación" })), ...C.decisiones.map((x, i) => el("button", { class: "dec", type: "button", "aria-pressed": String(i === E.dec), onclick: () => { E.dec = E.dec === i ? -1 : i; pinta(); } }, enLinea(x.si))));
  };
  const caja = el("input", { class: "filtra", type: "search", value: E.q, placeholder: `Filtrar los ${C.fichas.length}…`, "aria-label": "Filtrar la lista", oninput: e => { E.q = e.target.value.trim(); pinta(); } });
  pinta();
  const ple = (k, tit, h) => el("details", { class: "ple", open: E[k], ontoggle: e => E[k] = e.target.open }, el("summary", { text: tit }), h);
  if (indice) E.tareas = true;
  nav.append(caja, ple("ayuda", "¿No sabes cuál? Elige por situación", ayu), ple("tareas", "Tareas y guías", el("nav", { "aria-label": "Tareas y guías" }, tareas)), lis);
  return nav;
}
const conLado = (t, aqui, indice, ...der) => el("div", { class: "dos con" }, lado(t, aqui, indice), el("article", {}, ...der));

/* ---- una pieza: abre directamente lo primero que se suele buscar */
function tema(id) {
  const t = TEMAS.find(x => x.id === id); if (!t) return nada();
  if (id === "empezar") return pagina(t.pags[0]);
  PIEZA = t; const cid = deCatalogo(t), fila = PIEZAS.find(f => f.t === t);
  if (cid) { const d = fila && fila.directos.map(x => x.a.split("/")).find(x => /^(catalogo|situacion)$/.test(x[0]) && x[1] === cid); return d && d[0] === "situacion" ? situacion(cid, d[2]) : opcion(cid, d ? d[2] : (M.catalogos[cid].fichas.find(f => f.destacada) || M.catalogos[cid].fichas[0]).id); }
  const a = (fila ? fila.directos[0].a : t.pags[0].ruta).split("/"); return pagina(porRuta.get(a[0] + "/" + a[1]), a.slice(2).join("/"));
}

/* ---- el caso entero con una opción: la plantilla y lo que cambia en ella (montaje.py) */
function casoEntero(cid, f) {                              // f: una ficha, o una situación de contornos con sus ficheros
  const x = (M.montajes || {})[cid + "/" + f.id], p = x && M.plantillas.find(y => y.nombre === x.base); if (!p) return null;
  const nom = new Set((f.configurar || []).map(y => nomFich(y.titulo))), orden = r => (r.startsWith("constant/") ? 0 : r.startsWith("0/") ? 1 : r.startsWith("system/") ? 2 : 3);
  const sobra = r => /\.(fvDOM|DES)$|^All|^README/.test(r), fs = Object.keys(p.ficheros).filter(r => !x.fuera.includes(r));
  const pon = (r, marca, cl) => ({ titulo: r, codigo: x.nuevo[r] ?? x.cambia[r] ?? p.ficheros[r], marca, cl, base: x.cambia[r] && p.ficheros[r] });
  const suyos = [...Object.keys(x.nuevo).map(r => pon(r, "nuevo", "crear")), ...Object.keys(x.cambia).map(r => pon(r, "cambia", "cambia")), ...fs.filter(r => nom.has(r) && !(r in x.cambia) && !(r in x.nuevo)).map(r => pon(r, x.ya ? "" : "igual", "igual"))].sort((a, b) => orden(a.titulo) - orden(b.titulo));
  const resto = fs.filter(r => !suyos.some(y => y.titulo === r) && !sobra(r)).map(r => pon(r, "igual", "igual")).sort((a, b) => orden(a.titulo) - orden(b.titulo));
  const dest = `~/OpenFOAM/Casos/${f.id}`, todo = { ...x.nuevo, ...x.cambia };
  const guion = () => [`# Un caso nuevo con ${f.id}, a partir de la plantilla ${x.base}. No lo pegues encima de un caso tuyo.`, M.publico && `git clone ${M.publico.repo}`, "mkdir -p ~/OpenFOAM/Casos", `cp -r ${M.publico ? M.publico.repo.split("/").pop() : "~/OpenFOAM/manual"}/plantillas/${x.base} ${dest} && cd ${dest}`, x.fuera.length > 0 && "rm " + x.fuera.join(" "),
    ...Object.entries(todo).map(([r, t]) => `cat > ${r} <<'FIN'\n${t.replace(/\n*$/, "\n")}FIN`), x.ya && x.ya !== "./Allrun" ? x.ya : "./Allrun"].filter(Boolean).join("\n") + "\n";
  return { x, p, suyos, resto, guion };
}

const barraCaso = ce => el("div", { class: "sobre" }, el("p", {}, ce.x.ya ? ["La plantilla ", el("a", { href: "#/plantillas/" + ce.x.base, text: ce.x.base }), " ya lo trae montado: cópiala y lanza ", el("code", { text: ce.x.ya }), "."]
  : ["El caso entero, sobre la plantilla ", el("a", { href: "#/plantillas/" + ce.x.base, text: ce.x.base }), ". En amarillo, lo que cambia.", ce.x.fuera.length > 0 && [" Sobra ", ce.x.fuera.map((r, i) => [i ? ", " : "", el("code", { text: r })]), "."]], ce.x.probado && [" ", el("b", { text: "Probado" }), ": " + ce.x.probado + "."]),
  el("button", { type: "button", class: "fuerte", text: "Copiar el caso entero", title: "Las órdenes que crean el caso entero, para pegar en una terminal", onclick: ev => copiar(ce.guion(), ev.target) }));

/* ---- una situación de contornos: todos los campos juntos */
function situacion(cid, id) {
  const C = M.catalogos[cid], d = C && C.decisiones.find(x => x.id === id); if (!d) return nada();
  const t = PIEZA = temaCat(cid), ce = casoEntero(cid, { id: d.id, configurar: d.ficheros.map(r => ({ titulo: r })) }); document.title = d.titulo + " · Manual de OpenFOAM";
  if (ce.resto.length) ce.resto[0].antes = el("h3", { text: "El resto del caso, igual" });
  const xs = [...ce.suyos, ...ce.resto], e = xs.findIndex(x => x.cl !== "igual");
  return el("div", { class: "pag" }, miga(t, el("span", { text: d.titulo })), conLado(t, `situacion/${cid}/${id}`, null, el("div", { class: "opc" }, el("div", {}, el("h1", { text: d.titulo }), el("p", { class: "res" }, enLinea(d.porque)))), barraCaso(ce), pestanas(xs, "", "Los ficheros", Math.max(0, e)),
    bloque("", "", "Los tipos que usa, uno a uno", el("div", { class: "pars" }, d.fichas.map(i => C.fichas.find(f => f.id === i)).map(f => el("a", { class: "par", href: `#/catalogo/${cid}/${f.id}` }, el("b", { text: rotulo1(C, f) }), el("small", { text: llana(f.que) })))))));
}

/* ---- una opción: su código primero, y debajo cómo se monta, qué hace y cuándo no */
const LENG = f => /\.py$/.test(f) ? "python" : /(^|\/)All|\.sh$|^(orden|terminal)/i.test(f) ? "bash" : /\.(C|H)$/.test(f) ? "cpp" : "foam";
function pestanas(xs, n, tit, elegida, alElegir) {         // ficheros a la izquierda, código a la derecha
  const der = el("div", { class: "codigo", role: "tabpanel" }), tabs = el("div", { class: "tabs", role: "tablist", "aria-label": tit }, el("h2", {}, n && el("i", { text: n }), tit));
  const pinta = x => { if (!x.base) return colorea(x.codigo.replace(/\n$/, ""), LENG(x.titulo));    // marca lo que no está en la plantilla
    const ya = new Set(x.base.split("\n").map(limpiaLinea)); return x.codigo.replace(/\n$/, "").split("\n").map(l => el("span", { class: limpiaLinea(l) && !ya.has(limpiaLinea(l)) && !/^FoamFile/.test(l) ? "lin dif" : "lin" }, colorea(l, LENG(x.titulo)), "\n")); };
  const pon = i => { [...tabs.querySelectorAll("button")].forEach((b, j) => { b.setAttribute("aria-selected", String(i === j)); b.tabIndex = i === j ? 0 : -1; }); const x = xs[i];
    der.replaceChildren(el("pre", { class: "entra", tabindex: "0" }, el("code", { class: x.base && "porlin" }, pinta(x))), el("button", { class: "copia", type: "button", text: "Copiar", onclick: e => copiar(x.codigo.replace(/\n*$/, "\n"), e.target) }), sello(x.codigo, LENG(x.titulo)) || ""); };
  xs.forEach((x, i) => tabs.append(x.antes || "", el("button", { type: "button", role: "tab", onclick: () => { pon(i); if (alElegir) alElegir(x); },
    onkeydown: e => { const k = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!k) return; e.preventDefault(); const b = tabs.querySelectorAll("button")[(i + k + xs.length) % xs.length]; b.click(); b.focus(); } }, el("span", {}, parte(x.titulo)), x.marca && el("small", { class: x.cl && "e-" + x.cl, text: x.marca }))));
  if (xs.length) pon(Math.max(0, elegida || 0));
  return el("section", { class: "bq c12 conf" }, tabs, der);
}
const parte = s => s.split(/(?<=\/)/).flatMap(x => [el("wbr"), x]);    // la ruta se parte por la barra, no a mitad de palabra
const nomFich = s => s.split(" ")[0];
const verArchivo = s => { const r = nomFich(s); return M.arbol.some(a => a.ruta === r) ? r : null; };
const comparaCon = (cid, ids) => {                         // «Comparar con»: primero los parecidos
  const C = M.catalogos[cid], por = new Map(C.fichas.map(f => [f.id, f])), lib = C.fichas.filter(x => !ids.includes(x.id)), par = [...new Set(ids.flatMap(i => por.get(i).parecidas || []))].map(i => por.get(i)).filter(x => x && lib.includes(x)), op = x => el("option", { value: x.id, text: rotulo1(C, x) });
  return el("label", { class: "ccon" }, ids.length > 1 ? "Añadir" : "Comparar con", el("select", { onchange: e => { if (e.target.value) location.hash = `#/comparar/${cid}/${[...ids, e.target.value].join("/")}`; } }, el("option", { value: "", text: "elige otro…" }),
    par.length > 0 && el("optgroup", { label: "Parecidos" }, par.map(op)), [...new Set(C.fichas.map(x => x.grupo))].map(g => [g, lib.filter(x => x.grupo === g && !par.includes(x))]).filter(x => x[1].length).map(([g, xs]) => el("optgroup", { label: g }, xs.map(op)))));
};
const FICH = {};                                           // el fichero que se estaba mirando sigue abierto al pasar a otra opción
function opcion(cid, id, ver) {
  const C = M.catalogos[cid], f = C && C.fichas.find(x => x.id === id); if (!f) return nada();
  const t = PIEZA = temaCat(cid), rot = x => rotulo1(C, x), yo = `catalogo/${cid}/${id}`, k = f.configurar || [];
  document.title = rot(f) + " · Manual de OpenFOAM";
  const fs = (f.fallos || []).map(i => M.fallos.find(x => x.id === i)).filter(Boolean), pars = (f.parecidas || []).map(i => C.fichas.find(x => x.id === i)).filter(Boolean), ps = (f.paginas || []).map(r => porRuta.get(r)).filter(Boolean);
  if (ver === "a-fondo" && f.fondo) { document.title = rot(f) + ", ecuaciones · Manual de OpenFOAM"; return el("div", { class: "pag" }, miga(t, el("a", { href: "#/" + yo, text: rot(f) }), el("span", { text: "Ecuaciones" })), el("div", { class: "opc" }, el("h1", { text: rot(f) }), el("p", { class: "ir" }, el("a", { class: "bot", href: "#/" + yo, text: "← Ver su código" }))), aFondo(f, yo + "/a-fondo", pars.filter(x => x.fondo), cid, rot, ps)); }
  const datos = [f.grupo, ...C.comparar.map(c => [c, llana(f.comparar[c.k] || "")]).filter(([, x]) => x && x.length < 26).map(([c, x]) => /^(coste|robustez)/i.test(c.titulo) && !llano(x).startsWith(llano(c.titulo)) ? c.titulo.toLowerCase() + " " + x : x)].slice(0, 5);
  const ce = casoEntero(cid, f);
  if (ce) { const extra = k.filter(x => /^Coef/.test(x.titulo)).map(x => ({ ...x, titulo: "Cambiar sus coeficientes", marca: "opcional" })); if (ce.resto.length) ce.resto[0].antes = el("h3", { text: "El resto del caso, igual" }); ce.xs = [...ce.suyos, ...extra, ...ce.resto]; }
  const deSobra = ce && /^(Copia la plantilla|Quita (k y omega )?de `fv|Borra `0\/k|Es el mismo caso|Añade `div\(nonl|La plantilla \[|Crea `0\/kt)/, pasos = (f.pasos || []).filter(x => !deSobra || !deSobra.test(x));
  const xs = ce ? ce.xs : k, e = xs.findIndex(x => nomFich(x.titulo) === FICH[cid]);
  const sobre = ce && barraCaso(ce);
  return el("div", { class: "pag" }, miga(t, el("span", { text: rot(f) })), conLado(t, yo, null,
    el("div", { class: "opc" }, el("div", {}, el("h1", { text: rot(f) }), el("p", { class: "res" }, enLinea(f.que)), el("p", { class: "datos" }, datos.map(x => el("span", { text: x })))), el("div", { class: "acc" }, comparaCon(cid, [id]), f.fondo && el("a", { class: "bot", href: `#/${yo}/a-fondo`, text: "Ecuaciones" }))),
    sobre, xs.length > 0 && pestanas(xs, "", xs.length === 1 ? "El fichero" : "Los ficheros", e < 0 ? 0 : e, x => FICH[cid] = nomFich(x.titulo)),
    (pasos.length > 0 || ce || f.tutorial) && bloque("pasos", "", ce ? "Para llevarlo a tu caso" : "Cómo se monta", (pasos.length > 0 || ce) && el("ol", {}, ce && el("li", { text: "Pon tus nombres de contorno y tus valores de entrada en cada fichero de 0/." }), pasos.map(x => el("li", {}, enLinea(x)))), f.tutorial && el("p", { class: "tut" }, "Tutorial que lo usa: ", el("code", { text: "$FOAM_TUTORIALS/" + f.tutorial.replace(/^.*tutorials\//, "") }))),
    el("section", { class: "bq uno" + (f.foto ? "" : " sinfoto") }, f.foto && el("div", { class: "ufoto" }, figura(f.foto.img, f.foto.pie, f.foto.escala)),
      el("div", { class: "utxt" }, el("h2", { text: "Qué hace" }), el("p", {}, enLinea(f.como || f.que)), el("h4", { text: "Para qué sirve" }), el("p", {}, enLinea(f.usar)), el("h4", { text: "Cuándo no" }), el("p", {}, enLinea(f.evitar))),
      el("dl", { class: "udat" }, C.comparar.filter(c => f.comparar[c.k]).map(c => el("div", {}, el("dt", { text: c.titulo }), el("dd", {}, enLinea(f.comparar[c.k]))))),
      el("div", { class: "ucara" }, el("div", {}, el("h4", { text: "A favor" }), lista(f.ventajas || [], "pro")), el("div", {}, el("h4", { text: "En contra" }), lista(f.inconvenientes || [], "con")))),
    (fs.length > 0 || ps.length > 0) && el("section", { class: "bq ucara" }, fs.length > 0 && el("div", {}, el("h4", { text: "Fallos típicos" }), el("ul", { class: "fa" }, fs.map(y => el("li", {}, el("a", { href: "#/fallos/" + y.id }, llana(y.sintoma)))))), ps.length > 0 && el("div", {}, el("h4", { text: "Para saber más" }), el("ul", { class: "fa" }, ps.map(y => el("li", {}, el("a", { href: "#/" + y.ruta, text: y.titulo }))))))));
}

/* ---- comparar: qué cambia en los ficheros y en qué se diferencian */
const limpiaLinea = l => l.replace(/\/\/.*$/, "").replace(/\s+/g, " ").trim();
function comparar(cid, ids) {
  const C = M.catalogos[cid], sel = C ? [...new Set(ids)].map(i => C.fichas.find(f => f.id === i)).filter(Boolean) : []; if (!sel.length) return nada();
  if (sel.length === 1) return opcion(cid, sel[0].id);
  const t = PIEZA = temaCat(cid), rot = x => rotulo1(C, x), ruta = xs => `#/comparar/${cid}/${xs.map(x => x.id).join("/")}`, [a, b] = sel;
  document.title = sel.map(rot).join(" / ") + " · Manual de OpenFOAM";
  const ces = sel.map(x => casoEntero(cid, x)), enteros = ces.every(x => x && x.x.base === ces[0].x.base);
  const cod = x => enteros ? new Map(((y) => [...y.suyos, ...y.resto])(casoEntero(cid, x)).map(y => [y.titulo, y.codigo])) : new Map((x.configurar || []).map(y => [nomFich(y.titulo), y.codigo])), cs = sel.map(cod), fichs = [...new Set(cs.flatMap(c => [...c.keys()]))], dos = sel.length === 2;
  const igual = (x, y) => x != null && y != null && huella(x) === huella(y);
  const estado = f => cs.every(c => igual(c.get(f), cs[0].get(f))) ? "igual" : dos && !cs[1].has(f) ? "quitar" : dos && !cs[0].has(f) ? "crear" : "cambia";
  const orden = { crear: 0, quitar: 1, cambia: 2, igual: 3 }, xs = fichs.map(f => ({ f, e: estado(f) })).sort((x, y) => orden[x.e] - orden[y.e]);
  const der = el("div", { class: "lados" }), izq = el("div", { class: "tabs", role: "tablist", "aria-label": "Ficheros" }, el("h2", { text: "Los ficheros" }));
  const pinta = f => { FICH[cid] = f; for (const y of izq.querySelectorAll("button")) y.setAttribute("aria-selected", String(y.dataset.n === f));
    der.replaceChildren(...sel.map((x, i) => { const c = cs[i].get(f), otros = new Set(cs.flatMap((m, j) => j === i ? [] : (m.get(f) || "").split("\n").map(limpiaLinea)));
      return el("div", { class: "codigo" }, el("h3", {}, el("a", { href: `#/catalogo/${cid}/${x.id}`, text: rot(x) }), c && el("button", { type: "button", text: "Copiar", onclick: e => copiar(c.replace(/\n*$/, "\n"), e.target) })),
        c == null ? el("p", { class: "vacio", text: "No lleva este fichero." }) : el("pre", { tabindex: "0" }, el("code", {}, c.replace(/\n$/, "").split("\n").map(l => el("span", { class: limpiaLinea(l) && !otros.has(limpiaLinea(l)) ? "lin dif" : "lin" }, colorea(l, "foam"), "\n"))))); })); };
  izq.append(...xs.map(x => el("button", { type: "button", role: "tab", "data-n": x.f, onclick: () => pinta(x.f) }, el("span", {}, parte(x.f)), el("small", { class: "e-" + x.e, text: x.e }))));
  if (xs.length) pinta((xs.find(x => x.f === FICH[cid] && x.e !== "igual") || xs.find(x => x.e === "cambia") || xs[0]).f);
  const foto = f => f.foto ? figura(f.foto.img, f.foto.pie, f.foto.escala) : "";
  const fila = (tt, g, cl) => sel.some(x => { const v = g(x); return v && v.length !== 0; }) && el("tr", { class: cl }, el("th", { scope: "row", text: tt }), sel.map(x => el("td", {}, g(x))));
  return el("div", { class: "pag" }, miga(t, el("span", { text: "Comparar" })),
    el("div", { class: "opc" }, el("div", {}, el("h1", { text: sel.map(rot).join(dos ? " → " : " · ") }), el("p", { class: "res", text: dos ? `Lo que hay que tocar para pasar de ${rot(a)} a ${rot(b)}.` : "Sus ficheros y sus diferencias, lado a lado." })),
      el("div", { class: "acc" }, dos && el("button", { type: "button", text: "Dar la vuelta", onclick: () => location.hash = ruta([b, a]) }), sel.length < 3 && comparaCon(cid, sel.map(x => x.id)), !dos && sel.slice(1).map(x => el("a", { class: "bot", href: ruta(sel.filter(y => y !== x)), text: "Quitar " + rot(x) })))),
    xs.length > 0 && el("section", { class: "bq conf comp n" + sel.length }, izq, der),
    bloque("", "", "En qué se diferencian", el("div", { class: "tabla", tabindex: "0" }, el("table", { class: "t n" + sel.length }, el("thead", {}, el("tr", {}, el("td"), sel.map(x => el("th", { scope: "col" }, el("a", { href: `#/catalogo/${cid}/${x.id}`, text: rot(x) }))))),
      el("tbody", {}, fila("Cómo se ve", foto, "fot"), fila("Qué hace", x => enLinea(x.como || x.que)), fila("Para qué sirve", x => enLinea(x.usar)), fila("Cuándo no", x => enLinea(x.evitar)),
        C.comparar.map(c => fila(c.titulo, x => enLinea(x.comparar[c.k] || ""), new Set(sel.map(x => x.comparar[c.k] || "")).size === 1 ? "igual" : "")), fila("A favor", x => lista(x.ventajas || [], "pro")), fila("En contra", x => lista(x.inconvenientes || [], "con")))))));
}

/* ---- «A fondo»: el texto largo de una ficha (afondo/CATALOGO/ID.md), con su índice al lado */
function aFondo(f, base, pars, cid, rot, ps) {
  const c = prosa(f.fondo, base, true), hs = [...c.querySelectorAll("h2")];
  hs.forEach((h, i) => { h.prepend(el("i", { text: i + 1 })); });
  return el("div", { class: "dos" }, el("nav", { class: "bq saltos", "aria-label": "Apartados" }, el("h2", { text: "Ir a" }), hs.map((h, i) => el("a", { href: `#/${base}/${h.id.slice(2)}`, "data-s": h.id, onclick: () => h.scrollIntoView({ behavior: quieto.matches ? "auto" : "smooth" }) }, el("i", { text: i + 1 }), el("span", { text: h.dataset.t }))),
      pars.length > 0 && [el("h2", { class: "otras", text: "Otras a fondo" }), pars.map(x => el("a", { href: `#/catalogo/${cid}/${x.id}/a-fondo` }, el("i", { text: "→" }), el("span", { text: rot(x) })))]),
    el("article", {}, el("section", { class: "bq hondo" }, c), ps.length > 0 && el("p", { class: "ir" }, ps.map(p => el("a", { class: "bot", href: "#/" + p.ruta, text: p.titulo })))));
}

/* ---- página: si se pide un apartado, ese va primero y abierto; el resto de la guía, debajo y plegado */
function pagina(p, apartado = "") {
  const ruta = p.ruta + (apartado ? "/" + apartado : ""), t = PIEZA = piezaDe(ruta, p), ps = t ? t.pags : [], i = ps.findIndex(x => x.ruta === p.ruta), a = ps[i - 1], s = ps[i + 1], seguida = /^\d+\./.test(p.titulo);
  const cuerpo = prosa(p.texto, p.ruta), intro = el("div", { class: "prosa" }), bls = []; let b = null;
  for (const n of [...cuerpo.childNodes]) {
    if (n.nodeName === "H2") { b = { h: n, d: el("div", { class: "prosa" }) }; bls.push(b); n.querySelector(".ancla").remove(); }
    else (b ? b.d : intro).append(n);
  }
  const ele = !seguida && apartado && bls.find(x => x.h.id === "a-" + apartado || x.d.querySelector("#" + CSS.escape("a-" + apartado))), nombre = ele && ele.h.dataset.t;
  document.title = (nombre ? nombre + " · " : "") + p.titulo + " · Manual de OpenFOAM";
  const dets = new Map(bls.filter(x => x !== ele).map((x, k) => [x, el("details", { class: "bl", id: x.h.id, open: seguida || !ele && k === 0 }, el("summary", {}, el("i", { text: bls.indexOf(x) + 1 }), el("h2", {}, ...x.h.childNodes), el("em")), el("div", { class: "dentro" }, x.d))]));
  const indice = { ruta: p.ruta, xs: bls.map(x => ({ s: x.h.id.slice(2), t: x.h.dataset.t, al: seguida ? () => dets.get(x).scrollIntoView({ behavior: quieto.matches ? "auto" : "smooth" }) : null })) };
  const todo = v => dets.forEach(d => d.open = v), cods = ele ? [...ele.d.querySelectorAll(".cod")].filter(c => /[\w.]\/\w|^(All|\w+\.(py|C|H)\b)/.test(c.querySelector(".cod-c span").textContent)) : [];
  const pliega = dets.size > 1 && !seguida && el("p", { class: "cuenta" }, el("span", { text: ele ? `El resto de esta guía: ${p.titulo}` : `${dets.size} apartados` }), el("span", {}, el("button", { class: "lim", type: "button", text: "Abrir todo", onclick: () => todo(true) }), " ", el("button", { class: "lim", type: "button", text: "Plegar todo", onclick: () => todo(false) })));
  return el("div", { class: "pag" }, miga(t, ele ? el("a", { href: "#/" + p.ruta, text: p.titulo }) : el("span", { text: p.titulo })),
    conLado(t, ele || seguida ? ruta : p.ruta, indice, el("div", { class: "opc" }, el("div", {}, el("h1", {}, ele ? [...ele.h.cloneNode(true).childNodes] : p.titulo), !ele && el("p", { class: "res", text: p.resumen }))),
      ele ? el("section", { class: "bq elegido", id: ele.h.id }, cods.length > 1 && el("p", { class: "toca" }, el("b", { text: "Toca" }), cods.map(c => el("button", { class: "chip", type: "button", text: c.querySelector(".cod-c span").textContent, onclick: () => c.scrollIntoView({ behavior: quieto.matches ? "auto" : "smooth" }) }))), ele.d) : intro.childNodes.length > 0 && el("section", { class: "bq intro" }, intro),
      pliega, [...dets.values()],
      !ele && el("nav", { class: "pie", "aria-label": "Anterior y siguiente" }, a && el("a", { class: "q", href: "#/" + a.ruta }, el("i", { text: "←" }), el("span", {}, el("small", { text: "Antes" }), el("b", { text: a.titulo }))), s && el("a", { class: "q", href: "#/" + s.ruta }, el("i", { text: "→" }), el("span", {}, el("small", { text: "Después" }), el("b", { text: s.titulo })))),
      !M.publico && el("p", { class: "origen" }, "Para corregir esta página: ", el("code", { text: "~/OpenFOAM/manual/" + p.fichero }))));
}

/* ---- archivos, fallos, plantillas y glosario */
function lateral(rutas, elegida, destino, marca) {
  const nav = el("nav", { class: "bq rama", "aria-label": "Ficheros" }), carp = r => r.includes("/") ? r.slice(0, r.lastIndexOf("/")) : "";
  const orden = d => d === "" ? 9 : d.startsWith("0") ? 0 : d.startsWith("constant") ? 1 : d.startsWith("system") ? 2 : 3;
  for (const d of [...new Set(rutas.map(carp))].sort((a, b) => orden(a) - orden(b) || a.localeCompare(b))) nav.append(el("h3", { text: d ? d + "/" : "Raíz del caso" }),
    ...rutas.filter(x => carp(x) === d).map(r => el("a", { href: destino + r, "aria-current": r === elegida && "true" }, r.slice(d ? d.length + 1 : 0), marca && marca(r) && el("small", { text: marca(r) }))));
  return nav;
}
const enlacePagina = r => porRuta.has(r) && el("p", { class: "ir" }, el("a", { class: "bot", href: "#/" + r, text: porRuta.get(r).titulo }));
function seElige(ruta) {                                   // las opciones que escriben este fichero
  const xs = Object.entries(M.catalogos).map(([cid, C]) => [cid, C, C.fichas.filter(f => (f.configurar || []).some(k => nomFich(k.titulo) === ruta))]).filter(x => x[2].length);
  return xs.length > 0 && bloque("", "", "Se elige en", xs.map(([cid, C, fs]) => { const d = fs.filter(f => f.destacada), v = (d.length ? d : fs).slice(0, 6), t = temaCat(cid); return el("p", { class: "toca" }, el("b", { text: t.titulo }), v.map(f => el("a", { class: "bot chip", href: `#/catalogo/${cid}/${f.id}`, text: rotulo1(C, f) })), fs.length > v.length && el("a", { href: "#/tema/" + t.id, text: "y más" })); }));
}
function arbol(ruta) {
  const f = M.arbol.find(a => a.ruta === ruta) || M.arbol.find(a => a.ruta === "system/controlDict") || M.arbol[0]; if (!f) return nada();
  document.title = f.ruta + " · Manual de OpenFOAM";
  const OBL = { siempre: "obligatorio", segun: "a veces" };
  return el("div", { class: "pag" }, cabecera("Qué hace cada archivo", "Elige un fichero del caso."), porRuta.has("empezar/diccionarios") && el("p", { class: "ir sube" }, el("a", { class: "bot", href: "#/empezar/diccionarios", text: "Cómo se escribe cualquiera de ellos" })),
    el("div", { class: "dos" }, lateral(M.arbol.map(a => a.ruta), f.ruta, "#/arbol/", r => OBL[M.arbol.find(a => a.ruta === r).obligatorio]),
      el("div", { class: "pila entra" }, bloque("fich", "", f.ruta, el("p", { class: "que" }, enLinea(f.que)), f.cuando && el("p", {}, el("b", { text: "Cuándo hace falta: " }), enLinea(f.cuando)), f.detalle && prosa(f.detalle), enlacePagina(f.pagina)),
        seElige(f.ruta), f.ejemplo && codigo(f.ejemplo.replace(/\n$/, ""), LENG(f.ruta), "Ejemplo de " + f.ruta),
        (f.claves || []).length > 0 && bloque("", "", "Qué lleva dentro", el("dl", { class: "claves" }, f.claves.flatMap(c => [el("dt", { text: c.k }), el("dd", {}, enLinea(c.v))]))))));
}
const palabras = s => new Set(llano(s).match(/[a-z_][a-z0-9_:]{3,}/g) || []);
function parecido(f, texto) {                            // 0-1: qué parte del mensaje conocido aparece en lo pegado
  if (!f.mensaje) return 0;
  const mens = palabras(f.mensaje), pegado = palabras(texto); if (mens.size < 2) return llano(texto).includes(llano(f.mensaje)) ? 1 : 0;
  let n = 0; for (const p of mens) if (pegado.has(p)) n++;
  return n / mens.size;
}
/* Lee un log pegado: qué dice el error, dónde está, cómo iba el cálculo y qué fallos conocidos encajan. Todo en el navegador. */
const esLog = t => /FOAM FATAL|FOAM Warning|^(Time|ExecutionTime) =|Solving for|sigFpe|\*\*\*|command not found|remove log file/m.test(t);
function cerca(mal, xs) {                                 // el nombre válido más parecido al que está mal escrito
  const d = (a, b) => { let f = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const g = [i]; for (let j = 1; j <= b.length; j++) g[j] = Math.min(f[j] + 1, g[j - 1] + 1, f[j - 1] + (a[i - 1] !== b[j - 1])); f = g; } return f[b.length]; };
  const m = mal.toLowerCase(), r = xs.map(x => [d(m, x.toLowerCase()), x]).sort((a, b) => a[0] - b[0])[0];
  return r && r[0] <= Math.max(2, mal.length / 4) ? r[1] : "";
}
function leeLog(txt) {
  const t = txt.replace(/\r/g, "").replace(/^sigFpe :.*$/gm, ""), nums = re => [...t.matchAll(re)].map(m => +m[1]), S = {}, ult = a => a[a.length - 1];
  const i = t.search(/FOAM FATAL/), fin = i < 0 ? -1 : t.slice(i).search(/FOAM (exiting|aborting|parallel run exiting)/), E = i < 0 ? "" : t.slice(i, fin < 0 ? i + 60000 : i + fin);
  const ts = [...t.matchAll(/^Time = ([^\s]+)/gm)].map(m => m[1]), co = nums(/^Courant Number mean: \S+ max: (\S+)/gm), dt = nums(/^deltaT = (\S+)/gm), rec = (t.match(/^bounding /gm) || []).length;
  S.fpe = /sigFpe::sigHandler|(?<!sigSegv::)sigHandler\(int\)|Floating point exception|Excepción de coma flotante/.test(t); S.pronto = ts.length > 0 && ts.length < 60;
  S.deltat = dt.length > 5 && ult(dt) < Math.max(...dt) / 1000; S.courant = co.length > 5 && ult(co) > 10 && ult(co) > 5 * co.slice(0, -5).sort((a, b) => a - b)[Math.floor((co.length - 5) / 2)]; S.recorta = rec > 5 && /bounding /.test(t.slice(-4000));
  const casa = f => (f.firmas || []).some(x => x.split(" && ").every(c => c.split("|").every(y => /^@/.test(y)) ? c.split("|").some(y => S[y.slice(1)]) : c[0] === "!" ? !new RegExp(c.slice(1)).test(t) : new RegExp(c.split("|").filter(y => y[0] !== "@").join("|"), "m").test(t) || c.split("|").some(y => y[0] === "@" && S[y.slice(1)])));
  const xs = M.fallos.filter(casa), justos = xs.filter(f => !f.general), propios = justos.length ? justos : xs;
  const lin = E.split("\n").slice(1).map(x => x.trim()).filter(Boolean), corte = lin.findIndex(x => /^(file: |From function|Valid |\d+$|\($|Available )/.test(x)), frase = lin.slice(0, corte < 0 ? 4 : Math.max(corte, 1)).slice(0, 4).join("\n");
  const fi = /^file: (\S+?)(?: (?:from|at) line (\d+)(?: to line (\d+))?)?\.?$/m.exec(E) || /cannot find file "?([^"\n]+)"?/.exec(E) || /in dictionary "([^"\n]+)"/.exec(E);
  let fich = "", dentro = ""; if (fi) { const m = /(?:^|\/)((?:0|constant|system)\/.*)$/.exec(fi[1]), ruta = m ? m[1] : fi[1].split("/").slice(-1)[0], a = M.arbol.filter(x => ruta === x.ruta || ruta.startsWith(x.ruta + "/")).sort((x, y) => y.ruta.length - x.ruta.length)[0], c = ruta.split("/"); fich = a ? a.ruta : /^(0|constant|system)$/.test(c[0]) ? c.slice(0, 2).join("/") : ruta; dentro = ruta.slice(fich.length + 1).replace(/\//g, " → "); }
  const mal = (/Unknown (?:null-constructable )?(?:\S+ )?(?:type )?(\S+?)(?: for patch.*)?$/m.exec(E) || /configuration file (\S+)/.exec(E) || /Cannot find (?:cellZone|faceZone|cellSet) (\S+)/.exec(E) || /^(\S+) is not in enumeration/m.exec(E) || [])[1], lista = /\n\s*\d*\s*\(([\s\S]*?)\n?\)/.exec(E.slice(E.search(/Valid |Available |enumeration/)));
  const quiza = mal && lista ? cerca(mal, lista[1].split(/\s+/).filter(x => /^\w/.test(x))) : "";
  return { S, frase, fich, dentro, l1: fi && fi[2], l2: fi && fi[3], mal, quiza, fallos: propios, fatal: i >= 0, fin: /^End\s*$/m.test(t.slice(-3000)), t: ult(ts), co: ult(co), dt, rec, cont: ult(nums(/continuity errors : sum local = (\S+),/g).map(Math.abs)), sol: /^(Time|ExecutionTime) =/m.test(t), fallaMalla: (/Failed \d+ mesh checks/.exec(t) || [])[0], converge: (/(?:SIMPLE|PIMPLE) solution converged in \d+ iterations/.exec(t) || [])[0] };
}
function fichaLog(r) {
  const n = x => x >= 1e4 || x < 1e-3 && x > 0 ? x.toExponential(1).replace(".", ",") : String(+x.toPrecision(3)).replace(".", ","), fila = (k, ...v) => [el("dt", { text: k }), el("dd", {}, v)], arch = M.arbol.some(a => a.ruta === r.fich);
  const tit = r.fatal ? "OpenFOAM se ha parado con un error" : r.S.fpe ? "Se ha parado por una operación imposible" : r.fallaMalla ? "La malla no pasa la revisión" : r.fin ? "Ha llegado al final" : r.sol ? "El log se corta sin llegar a End" : "Esto es lo que se reconoce";
  const sen = [r.S.deltat && `El paso de tiempo se ha hundido: de ${n(Math.max(...r.dt))} a ${n(r.dt[r.dt.length - 1])} s. Está divergiendo.`, r.S.courant && `El Courant máximo se ha disparado hasta ${n(r.co)}.`, r.S.recorta && `Sigue recortando valores negativos de la turbulencia al final (${r.rec} veces en total).`, r.S.fpe && "Una división por cero o un número demasiado grande. Casi siempre es la última consecuencia: mira qué creció antes.", !r.fatal && !r.S.fpe && !r.fin && r.sol && "O sigue calculando, o se cortó desde fuera: falta de memoria, apagón o una orden de parar."].filter(Boolean);
  return el("section", { class: "bq lectura", role: "status" }, el("h2", {}, tit), r.frase && codigo(r.frase, "text", "Lo que dice"), sen.length > 0 && el("ul", {}, sen.map(x => el("li", { text: x }))),
    el("dl", { class: "claves" }, r.fich && fila("Dónde", arch ? el("a", { href: "#/arbol/" + r.fich, text: r.fich }) : el("code", { text: r.fich }), r.dentro && ` → ${r.dentro}`, r.l1 && (r.l2 && r.l2 !== r.l1 ? `, líneas ${r.l1} a ${r.l2}` : `, línea ${r.l1}`)),
      r.quiza && r.quiza !== r.mal && fila("¿Querías decir…?", el("code", { text: r.quiza }), " en lugar de ", el("code", { text: r.mal })), r.converge && fila("Convergencia", "Se paró solo: los residuos bajaron de lo que pide ", el("code", { text: "residualControl" }), "."), r.fallaMalla && fila("checkMesh", el("code", { text: r.fallaMalla })), r.t && fila("Último instante", r.t)),
    el("p", { class: "n", text: r.fallos.length ? (r.fallos.length === 1 ? "Encaja con este fallo:" : "Encaja con estos fallos, del más probable al menos:") : r.fin && !r.fatal ? "No hay ningún error conocido en el log. Que acabe no quiere decir que el resultado valga." : "No es un fallo conocido del manual. Empieza por el primer error del log, no por el último." }),
    !r.fallos.length && r.fin && !r.fatal && enlacePagina("resultados/convergencia-validacion"));
}
function fallos(id) {
  document.title = "Algo ha fallado · Manual de OpenFOAM";
  const sal = el("div", { class: "pila" }), cuenta = el("p", { class: "n", role: "status" }), caja = el("textarea", { class: "campo", id: "error", placeholder: "Pega aquí el final del log, o el log entero.   También vale describirlo: «la presión oscila»" });
  const abre = el("input", { type: "file", id: "logfich", class: "oculto", onchange: async e => { const f = e.target.files[0]; if (!f) return; const g = 3e6; caja.value = f.size > 2 * g ? await f.slice(0, 2e5).text() + "\n" + await f.slice(-g).text() : await f.text(); e.target.value = ""; pinta(); } });
  let fase = "", tm = /^@/.test(id || "") && TEMAS.some(t => "@" + t.id === id) ? id.slice(1) : "";
  const uno = f => el("details", { class: "bl fallo", id: "f-" + f.id, open: f.id === id }, el("summary", {}, el("span", {}, el("b", {}, enLinea(f.sintoma)), el("small", { text: FASES[f.fase] || "" })), el("em")),
    el("div", { class: "dentro prosa" }, f.mensaje && codigo(f.mensaje, "text", "Mensaje"), el("h3", { text: "Por qué pasa" }), el("p", {}, enLinea(f.causa)), el("h3", { text: "Cómo se arregla" }), prosa(f.arreglo), enlacePagina(f.pagina)));
  function pinta() {
    const q = caja.value.trim(), pal = llano(q).split(/\s+/).filter(Boolean), largo = q.length > 60 || q.includes("\n");
    if (esLog(q) || largo && M.fallos.some(f => !f.general && f.mensaje && q.includes(f.mensaje.split("\n")[0]))) {
      const l = leeLog(q); cuenta.textContent = l.fallos.length ? "" : "Sin fallos conocidos en el log.";
      return sal.replaceChildren(fichaLog(l), ...l.fallos.map((f, i) => { const d = uno(f); d.open = !i; return d; }));
    }
    let r = (tm ? deTema(M.fallos, tm) : M.fallos).filter(f => !fase || f.fase === fase);
    if (q) r = r.map(f => { const t = llano([f.sintoma, f.mensaje, f.causa, f.arreglo].join(" ")); return [f, Math.max(parecido(f, q), !largo && pal.every(p => t.includes(p)) ? 1 : 0)]; }).filter(x => x[1] >= .5).sort((a, b) => b[1] - a[1]).map(x => x[0]);
    cuenta.textContent = r.length ? (r.length === 1 ? "1 fallo" : r.length + " fallos") : "Nada parecido. Prueba con menos palabras o quita los filtros.";
    sal.replaceChildren(...r.map(uno));
  }
  caja.addEventListener("input", pinta);
  const filtro = (xs, val, pon) => { const d = el("div", { class: "fg" }, xs.map(([k, t]) => el("button", { class: "chip", type: "button", "aria-pressed": String(k === val), text: t, onclick: e => { pon(k); for (const b of d.children) b.setAttribute("aria-pressed", String(b === e.target)); pinta(); } }))); return d; };
  const fil = filtro([["", "Todas"], ...Object.entries(FASES)], fase, k => fase = k), filT = filtro([["", "Todos"], ...TEMAS.filter(t => deTema(M.fallos, t.id).length).map(t => [t.id, t.titulo])], tm, k => tm = k);
  pinta();
  return el("div", { class: "pag" }, cabecera("Algo ha fallado", "Pega el log y te dice qué ha pasado, dónde y cómo se arregla. O descríbelo con un par de palabras."), el("div", { class: "dos" }, el("section", { class: "bq fijo" }, el("h2", {}, el("label", { for: "error", text: "Pega aquí tu error" })), caja, el("p", { class: "ir" }, abre, el("label", { class: "bot", for: "logfich", tabindex: "0", onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abre.click(); } }, text: "Abrir un log" }), el("button", { type: "button", text: "Vaciar", onclick: () => { caja.value = ""; pinta(); caja.focus(); } })), el("p", { class: "n", text: "Se lee en tu navegador: no se envía a ningún sitio." }), el("p", { class: "fg" }, el("b", { text: "En qué fase" })), fil, el("p", { class: "fg" }, el("b", { text: "De qué tema" })), filT, cuenta), sal));
}
/* Revisar un caso antes de lanzarlo: aquí se lee la carpeta y se enseña; las comprobaciones están en caso.js */
const CASO = { r: null, nombre: "", dir: null, varios: [] };
const QUIERO = r => /^(\d[\w.]*|constant|system|0\.orig)\//.test(r) && !/\/(geometry|triSurface|lagrangian|uniform|sets|extendedFeatureEdgeMesh)\//.test(r) && (!/\/polyMesh\//.test(r) || /\/polyMesh\/boundary(\.gz)?$/.test(r)) && !/\.(stl|obj|eMesh|vtk|png|jpg|pdf|foam)(\.gz)?$/i.test(r) || /^All\w+$/.test(r);
const SALTA = /^(processors?\d*|postProcessing|dynamicCode|VTK|triSurface|geometry|lagrangian|sets|\.git|node_modules)$/;
async function* deCarpeta(d, r, n) { for await (const [q, h] of d.entries()) { if (h.kind === "directory") { if (/^processor0$/.test(q) || !SALTA.test(q) && n < 6) { if (/^processor/.test(q)) yield [r + q + "/x", null]; else yield* deCarpeta(h, r + q + "/", n + 1); } else if (/^processor\d+$/.test(q)) yield [r + q + "/x", null]; } else yield [r + q, h]; } }
async function leeCaso(pares, nombre) {                    // pares: [ruta, File o asa]; puede venir la carpeta del caso o una que tenga varios dentro
  const raices = pares.map(p => p[0]).filter(r => /(^|\/)system\/controlDict$/.test(r)).map(r => r.slice(0, -"system/controlDict".length)).sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
  if (!raices.includes("") && raices.length > 1) { CASO.varios = raices.map(r => [r, pares.filter(p => p[0].startsWith(r)).map(p => [p[0].slice(r.length), p[1]])]); CASO.r = null; CASO.nombre = nombre; return; }
  const raiz = raices[0] || "", F = {}, grandes = []; CASO.varios = [];
  const ts = [...new Set(pares.map(p => p[0].slice(raiz.length).split("/")[0]).filter(x => /^\d+(\.\d+)?$/.test(x)))].sort((a, b) => a - b), primero = ts.includes("0") ? "0" : ts[0];
  for (const [q, h] of pares) {
    if (!q.startsWith(raiz)) continue; let r = q.slice(raiz.length); const t = r.split("/")[0]; if (h === null) { grandes.push(r); continue; } if (!QUIERO(r)) continue;
    if (/^\d/.test(t) && t !== primero) { if (ts.includes(t)) grandes.push(r); continue; }
    const f = h.getFile ? await h.getFile() : h, gz = /\.gz$/.test(r); if (gz) r = r.slice(0, -3); if (r in F) continue;
    if (f.size > (gz ? 6e5 : 3e6) || gz && !window.DecompressionStream) { grandes.push(r); continue; }
    F[r] = gz ? await new Response(f.stream().pipeThrough(new DecompressionStream("gzip"))).text() : await f.text();
  }
  for (const t of ts) if (t !== primero && !grandes.some(g => g.startsWith(t + "/"))) grandes.push(t + "/x");
  CASO.nombre = raiz ? raiz.replace(/\/$/, "").split("/").pop() : nombre; CASO.r = revisaCaso(F, M, grandes); CASO.n = Object.keys(F).length;
}
function caso() {
  document.title = "Revisar mi caso · Manual de OpenFOAM";
  const sal = el("div", { class: "pila" }), est = el("p", { class: "n", role: "status" }), otra = el("button", { type: "button", text: "Volver a revisarla", hidden: !CASO.dir, onclick: () => abre(CASO.dir) });
  let ocupado = false; const trabaja = async f => { if (ocupado) return; ocupado = true; est.textContent = "Leyendo…"; try { await f(); est.textContent = ""; } catch (e) { est.textContent = e && e.name === "AbortError" ? "" : "No se ha podido leer la carpeta: " + (e && e.message || e); } ocupado = false; otra.hidden = !CASO.dir; pinta(); };
  const abre = d => trabaja(async () => { const ps = []; for await (const p of deCarpeta(d, "", 0)) { ps.push(p); if (ps.length > 60000) throw new Error("tiene demasiados ficheros. Elige la carpeta de un solo caso."); } CASO.dir = d; await leeCaso(ps, d.name); });
  const entra = el("input", { type: "file", id: "carpeta", class: "oculto", tabindex: "-1", webkitdirectory: true, onchange: e => { const fs = [...e.target.files]; if (!fs.length) return; CASO.dir = null; trabaja(async () => { const vistos = new Set(); await leeCaso(fs.map(f => { const r = f.webkitRelativePath.split("/").slice(1).join("/"), m = /^((?:.*\/)?processor\d+)\//.exec(r); if (m) { if (vistos.has(m[1])) return null; vistos.add(m[1]); return [m[1] + "/x", null]; } return [r, f]; }).filter(Boolean), fs[0].webkitRelativePath.split("/")[0]); e.target.value = ""; }); } });
  const pide = async () => { if (!window.showDirectoryPicker) return entra.click(); let d; try { d = await showDirectoryPicker({ id: "caso" }); } catch (e) { if (e.name !== "AbortError") entra.click(); return; } abre(d); };
  const zona = el("section", { class: "bq fijo suelta", ondragover: e => { e.preventDefault(); zona.classList.add("encima"); }, ondragleave: () => zona.classList.remove("encima"), ondrop: async e => { e.preventDefault(); zona.classList.remove("encima"); const i = e.dataTransfer.items[0]; if (i && i.getAsFileSystemHandle) { const h = await i.getAsFileSystemHandle(); if (h && h.kind === "directory") return abre(h); } est.textContent = "Suelta la carpeta del caso, no un fichero. Si no funciona, usa el botón."; } },
    el("h2", { text: "Elige la carpeta" }), el("p", {}, "La que tiene dentro ", el("code", { text: "0" }), ", ", el("code", { text: "constant" }), " y ", el("code", { text: "system" }), ". También puedes arrastrarla aquí."), entra, el("p", { class: "ir" }, el("button", { type: "button", class: "fuerte", text: "Elegir carpeta", onclick: pide }), otra), el("p", { class: "n", text: "Se lee en tu navegador: no se envía a ningún sitio ni se cambia nada." }), est);
  function pinta() {
    const r = CASO.r; if (CASO.varios.length) return sal.replaceChildren(el("section", { class: "bq" }, el("h2", { text: "Hay varios casos dentro" }), el("p", { class: "ir" }, CASO.varios.slice(0, 60).map(([q, ps]) => el("button", { type: "button", text: q.replace(/\/$/, ""), onclick: () => { CASO.dir = null; trabaja(() => leeCaso(ps, q.replace(/\/$/, "").split("/").pop())); } })))));
    if (!r) return sal.replaceChildren(el("section", { class: "bq" }, el("h2", { text: "Qué mira" }), el("ul", {}, ["Que cada contorno de la malla esté en todos los campos, y con un tipo que encaje.", "Que estén los ficheros, esquemas y solvers que piden tu módulo y tu modelo de turbulencia.", "Llaves, puntos y coma, cabeceras y nombres mal escritos.", "Unidades: presión en Pa donde no toca, grados Celsius, milímetros.", "Descuidos que no dan error, como un cálculo que no va a guardar nada."].map(x => el("li", { text: x }))), el("p", { class: "n", text: "Es para OpenFOAM 11. No dice si la malla es buena ni si el resultado será correcto." })));
    const E = r.avisos.filter(a => a.nivel === "error"), A = r.avisos.filter(a => a.nivel !== "error"), malas = new Map();
    for (const a of r.avisos) if (a.fich) malas.set(a.fich + ":" + (a.linea || 0), a.nivel);
    const uno = a => { const f = M.fallos.find(x => x.id === a.fallo), b = M.arbol.find(x => x.ruta === a.fich.replace(/^(constant|system|0)\/\w+\/(?=\w+$)/, "$1/") || x.ruta === a.fich); return el("li", { class: a.nivel }, el("b", {}, enLinea(a.que)), el("span", {}, enLinea(a.arreglo || "")), el("small", {}, b ? el("a", { href: "#/arbol/" + b.ruta, text: a.fich }) : el("code", { text: a.fich }), a.linea ? `, línea ${a.linea}` : "", f && [" · ", el("a", { href: "#/fallos/" + f.id, text: "Más sobre este fallo" })])); };
    const tabla = z => z.contornos.length > 0 && z.campos.length > 0 && el("section", { class: "bq" }, el("h2", { text: z.nombre ? `Contornos de ${z.nombre}` : "Tus contornos" }), el("div", { class: "tabla", tabindex: "0" }, el("table", { class: "contornos" }, el("thead", {}, el("tr", {}, el("th", { text: "Contorno" }), el("th", { text: "En la malla" }), z.campos.map(c => el("th", {}, el("code", { text: c }))))), el("tbody", {}, z.contornos.slice(0, 80).map(p => el("tr", {}, el("th", { scope: "row", text: p.n }), el("td", { text: p.tipo }), z.campos.map(c => { const t = z.tabla[c][p.n]; return el("td", { class: t ? "" : "falta", text: t || "falta" }); })))))), z.sinMallar && el("p", { class: "n", text: "El caso está sin mallar: los contornos salen de blockMeshDict. Vuelve a revisarlo cuando tengas la malla." }));
    const z0 = r.zonas[0], nE = E.length, nA = A.length;
    sal.replaceChildren(...[el("section", { class: "bq lectura", role: "status" }, el("h2", { text: nE ? (nE === 1 ? "Hay una cosa que lo va a parar" : `Hay ${nE} cosas que lo van a parar`) : nA ? "Arranca, pero mira esto" : "No se ve nada mal" }),
        el("dl", { class: "claves" }, [["Caso", CASO.nombre], ...r.zonas.map(z => [z.nombre || "Cálculo", [z.modulo || "sin módulo", z.regimen, z.modelo && (z.modelo === "laminar" ? "laminar" : "turbulencia " + z.modelo)].filter(Boolean).join(", ")])].filter(x => x[1]).flatMap(([k, v]) => [el("dt", { text: k }), el("dd", { text: v })])),
        !nE && el("p", { class: "n", text: nA ? "No hay ningún error de los que paran OpenFOAM entre los que se saben comprobar." : "Ha pasado todas las comprobaciones. Eso no quiere decir que converja ni que el resultado valga." })),
      nE > 0 && el("section", { class: "bq" }, el("h2", { text: "Lo que lo para" }), el("ul", { class: "avs" }, E.map(uno))), nA > 0 && el("section", { class: "bq" }, el("h2", { text: "Mira también" }), el("ul", { class: "avs" }, A.map(uno))),
      ...r.zonas.map(tabla).filter(Boolean), r.hecho.length > 0 ? el("section", { class: "bq" }, el("h2", { text: "Qué se ha comprobado" }), el("ul", { class: "hecho" }, r.hecho.map(x => el("li", {}, enLinea(x)))), r.saltados.length > 0 && el("p", { class: "n", text: "Sin mirar, por ser muy grandes o binarios: " + r.saltados.slice(0, 12).join(", ") + "." })) : ""].filter(Boolean));
  }
  pinta();
  return el("div", { class: "pag" }, cabecera("Revisar mi caso", "Antes de lanzarlo: qué lo va a parar y qué merece otra mirada."), el("div", { class: "dos" }, zona, sal));
}
function plantillas(resto) {                               // casos hechos: la orden de copiar, los ficheros y qué se cambia
  const p = M.plantillas.find(x => resto === x.nombre || resto.startsWith(x.nombre + "/")), rec = porRuta.get("empezar/recetas");
  document.title = "Casos hechos · Manual de OpenFOAM";
  if (!p) return el("div", { class: "pag" }, cabecera("¿A cuál se parece el tuyo?", "Casos pequeños y completos: se copian, se cambian y se lanzan."), el("div", { class: "rejg" }, M.plantillas.map((x, i) => el("a", { class: "gu", href: "#/plantillas/" + x.nombre }, x.portada ? el("img", { class: "mini", src: `img/${x.portada}.webp`, alt: "", loading: "lazy" }) : el("i", { text: i + 1 }), el("b", { text: x.titulo || x.nombre }), el("small", { text: llana(x.que) })))),
    el("section", { class: "bq guiast" }, el("div", { class: "gf" }, el("h2", { text: "Con variantes" }), el("div", {}, M.plantillas.flatMap(x => (x.variantes || []).map(([t, a]) => el("a", { href: "#/" + a }, t, el("small", { text: " · " + x.nombre })))))),
      el("div", { class: "gf" }, el("h2", { text: "Aún sin caso hecho" }), el("div", {}, [["Sólido y fluido a la vez", "fisica/calor/fluido-y-solido-a-la-vez-cht"], ["Agua y aire", "catalogo/modulos/incompressibleVoF"], ["Ondas de choque", "catalogo/modulos/shockFluid"]].map(([t, a]) => el("a", { href: "#/" + a }, t, el("small", { text: " · qué tutorial copiar" }))))),
      rec && el("div", { class: "gf" }, el("h2", { text: "Para decidir" }), el("div", {}, el("a", { href: "#/empezar/recetas", text: "Recetas por tipo de problema" })))));
  const fs = Object.keys(p.ficheros), r = resto.slice(p.nombre.length + 1), dest = "~/OpenFOAM/Casos/" + p.nombre, trs = rec ? trozos(rec.texto) : [];
  const recs = (p.receta || []).map(a => trs.find(x => { const m = /^## (.+)/.exec(x); return m && slug(llana(m[1])) === a; })).filter(Boolean);
  return el("div", { class: "pag" }, el("nav", { class: "miga" }, el("a", { href: "#/plantillas", text: "Casos hechos" }), el("span", { text: "/" }), el("span", { text: p.nombre })), el("div", { class: "opc" }, el("div", {}, el("h1", { text: p.titulo || p.nombre }), el("p", { class: "res" }, enLinea(p.que)))),
    codigo(`${M.publico ? `git clone ${M.publico.repo}\nmkdir -p ~/OpenFOAM/Casos\ncp -r ${M.publico.repo.split("/").pop()}` : "cp -r ~/OpenFOAM/manual"}/plantillas/${p.nombre} ${dest}\ncd ${dest} && ./Allrun`, "bash", "Copiarla y lanzarla"),
    pestanas(fs.map(x => ({ titulo: x, codigo: p.ficheros[x] })), "", "Ficheros", fs.indexOf(r) >= 0 ? fs.indexOf(r) : fs.indexOf("Allrun"), x => { history.replaceState(null, "", `#/plantillas/${p.nombre}/${x.titulo}`); antes = `plantillas/${p.nombre}/${x.titulo}`; }),
    (p.variantes || []).length > 0 && el("p", { class: "toca" }, el("b", { text: "Variantes" }), p.variantes.map(([t, a]) => el("a", { class: "bot chip", href: "#/" + a, text: t }))),
    el("div", { class: "rej" }, bloque("c4", "", "Cuándo usarla", el("p", {}, enLinea(p.cuando || ""))), bloque("c4", "", "Lo que tarda", el("p", {}, enLinea(p.tiempo || "Sin medir."))), bloque("c4", "", "Qué está comprobado", el("p", {}, enLinea(p.comprobada || "Nada."))),
      (p.figuras || []).length > 0 && el("div", { class: "c12 figs" }, p.figuras.map(x => figura(x.id, x.pie, x.escala)))),
    recs.map(x => el("section", { class: "bq elegido" }, el("h2", { text: "Qué decides en un caso así" + (recs.length > 1 ? ": " + llano(/^## (.+)/.exec(x)[1]) : "") }), prosa(x.replace(/^## .+\n/, "")))));
}
function glosario() {
  document.title = "Glosario · Manual de OpenFOAM";
  return el("div", { class: "pag" }, cabecera("Glosario", "Los términos del manual, en una o dos frases."), el("section", { class: "bq" }, el("dl", { class: "claves" }, [...M.glosario].sort((a, b) => a.termino.localeCompare(b.termino, "es")).flatMap(g => [el("dt", { text: g.termino }), el("dd", {}, enLinea(g.def), porRuta.has(g.pagina) && [" ", el("a", { href: "#/" + g.pagina, text: "Ver más" })])]))));
}
const nada = () => el("div", { class: "pag" }, cabecera("Esta página no existe", "Puede que haya cambiado de nombre: búscala arriba."), el("p", { class: "ir" }, el("a", { class: "bot", href: "#/", text: "Ir a la portada" })));

/* ---- buscador: por apartados, sin acentos */
let INDICE;
function trozos(md) {                                      // corta por ## sin confundirse con los comentarios de los bloques de código
  const r = [[]]; let cod = false; for (const l of md.split("\n")) { if (/^\s*```/.test(l)) cod = !cod; if (!cod && /^## /.test(l)) r.push([]); r[r.length - 1].push(l); } return r.map(x => x.join("\n"));
}
function indexar() {
  const limpia = t => t.replace(/```[^\n]*\n?/g, "\n").replace(/\]\([^)]*\)/g, "]").replace(/[*`>|\[\]]|!(?=[A-Z]+\n)/g, " ").replace(/\s+/g, " ");
  const I = [], pon = (tipo, h, t, sub, x, peso) => { const c = limpia(x); I.push({ tipo, h, t, sub, x: c, lt: llano(t), lp: llano(t.replace(/([a-z0-9])(?=[A-Z])/g, "$1 ")), ls: llano(sub), lx: llano(c), peso }); };
  for (const [cid, C] of Object.entries(M.catalogos)) for (const f of C.fichas) pon("opción", `#/catalogo/${cid}/${f.id}`, C.titular ? f[C.titular] : f.id, C.titulo, [f.id, f.nombre, f.que, f.como, ...(f.ventajas || []), ...(f.inconvenientes || []), f.usar, f.evitar, "cómo se programa, se monta y se configura", ...(f.pasos || []).map(llana), ...(f.configurar || []).map(x => x.titulo + " " + x.codigo)].join(" "), f.destacada ? 3 : 2);
  for (const [cid, C] of Object.entries(M.catalogos)) for (const d of C.decisiones) if (d.id) pon("opción", `#/situacion/${cid}/${d.id}`, d.titulo, C.titulo, [d.si, d.porque, "cómo se programa, se monta y se configura"].join(" "), 3);
  for (const t of TEMAS) pon("tema", "#/tema/" + t.id, t.pregunta || t.titulo, "Temas", [t.titulo, t.que, ...(t.catalogos || []).map(c => M.catalogos[c] ? M.catalogos[c].pregunta + " elegir configurar comparar" : "")].join(" "), 3);
  for (const p of PAGS) trozos(p.texto).forEach((tr, i) => {
    const m = /^## (.+)\n?/.exec(tr), tit = m && llana(m[1]);
    pon("guía", "#/" + p.ruta + (m ? "/" + slug(tit) : ""), m ? p.titulo + " · " + tit : p.titulo, p.sec.titulo, (i ? "" : p.resumen + " " + p.etiquetas + " ") + tr.slice(m ? m[0].length : 0), i ? 1 : 2);
  });
  for (const [cid, C] of Object.entries(M.catalogos)) for (const f of C.fichas) if (f.fondo) pon("a fondo", `#/catalogo/${cid}/${f.id}/a-fondo`, C.titular ? f[C.titular] : f.id, C.titulo, f.fondo.replace(/\$\$[\s\S]*?\$\$/g, " "), .35);
  for (const a of M.arbol) pon("archivo", "#/arbol/" + a.ruta, a.ruta, "Qué hace cada archivo", [a.que, a.cuando, a.detalle, ...(a.claves || []).map(c => c.k + ": " + c.v + ".")].join(" "), 2);
  for (const f of M.fallos) pon("fallo", "#/fallos/" + f.id, llana(f.sintoma), "Fallos", [f.mensaje, f.causa, f.arreglo].join(" "), .7);
  for (const g of M.glosario) pon("término", "#/glosario", g.termino, "Glosario", g.def, 1.2);
  for (const p of M.plantillas) pon("plantilla", "#/plantillas/" + p.nombre, p.titulo || p.nombre, "Plantillas", [p.que, p.cuando, ...Object.values(p.ficheros)].join(" "), 1);
  return I;
}
function marca(txt, pal) {                                // resalta sobre el texto original (llano() no cambia la longitud letra a letra)
  const base = [...txt].map(c => llano(c)[0] || " ").join(""), sal = []; let i = 0;
  while (i < txt.length) {
    let mejor = -1, largo = 0; for (const p of pal) { const k = base.indexOf(p, i); if (k >= 0 && (mejor < 0 || k < mejor)) { mejor = k; largo = p.length; } }
    if (mejor < 0) { sal.push(txt.slice(i)); break; }
    sal.push(txt.slice(i, mejor), el("mark", { text: txt.slice(mejor, mejor + largo) })); i = mejor + largo;
  }
  return sal;
}
const SINONIMOS = ["programar programa programo programan montar monta monto configurar configura configuro codigo", "tuberia tubo conducto canal", "periodico ciclico cyclic", "paralelo nucleos decomposepar", "caida perdida", "calor termico termica temperatura", "ventilador rodete helice turbina agitador", "filtro poroso rejilla", "humos gases", "arrancar empezar", "continuar reanudar", "grafica graficas"].map(s => s.split(" "));
function encuentra(q) {
  INDICE ||= indexar();
  const VACIAS = new Set("a al como con cual de del el en es la las lo los mi o para por que se si sin su un una y".split(" "));
  let pal = llano(q).split(/[\s,;¿?]+/).filter(Boolean); if (pal.some(p => !VACIAS.has(p))) pal = pal.filter(p => !VACIAS.has(p));
  const res = pal.map(p => {                               // siglas y palabras cortas, enteras; las largas valen también por su raíz
    const x = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), g = SINONIMOS.find(s => s.includes(p)) || [p];
    return [new RegExp(g.map(y => y.length < 4 ? `(?<![a-z0-9])${x(y)}(?![a-z0-9])` : x(y)).join("|"), "g"), p.length > 6 && /^[a-z]+$/.test(p) ? new RegExp("(?<![a-z0-9])" + p.slice(0, Math.max(5, p.length - 4)), "g") : null];
  });
  const falla = esLog(q) || /\b(error|fall|fatal|diverg|revient|no converge|no arranca|bounding|floating|sigfpe)/.test(llano(q));    // los fallos solo van delante si se pregunta por uno
  const cuantas = (s, re) => re ? (s.match(re) || []).length : 0;
  let r = pal.length ? INDICE.map(e => {
    let n = 0, hay = 0;
    res.forEach(([ex, raiz], i) => {
      const t = cuantas(e.lt, ex) || cuantas(e.lp, ex) ? 1 : cuantas(e.lt, raiz) ? .6 : 0, s = cuantas(e.ls, ex) || cuantas(e.ls, raiz) ? 1 : 0, v = Math.min(cuantas(e.lx, ex) || .4 * cuantas(e.lx, raiz), 6);
      if (t || s || v) hay++;
      n += t * 14 + s * 5 + v + (e.lt === pal[i] ? 20 : 0);
    });
    return [e, n * e.peso * (falla && e.tipo === "fallo" ? 3 : 1), hay];
  }).filter(x => x[2]) : [];
  const todas = r.filter(x => x[2] === pal.length), parcial = !todas.length;
  r = (parcial ? r.map(x => [x[0], x[1] * x[2] * x[2], x[2]]) : todas).sort((a, b) => b[1] - a[1]);
  return { r, pal, parcial };
}
function conSugerencias(caja, sal, max) {                  // resultados según se escribe; Intro va al primero o a todos
  const pinta = () => {
    const q = caja.value.trim(); if (!q) return sal.replaceChildren();
    const { r, pal } = encuentra(q);
    sal.replaceChildren(...(r.length ? r.slice(0, max).map(([e]) => el("a", { href: e.h }, el("i", { text: e.tipo }), el("b", {}, marca(e.t, pal)), el("small", { text: e.sub }))) : [el("p", { text: "Nada con ese texto. Prueba con menos palabras o con el nombre en inglés." })]),
      r.length > max ? el("a", { class: "todos", href: "#/buscar/" + encodeURIComponent(q) }, `Ver los ${r.length} resultados`) : "");
  };
  let espera; caja.addEventListener("input", () => { clearTimeout(espera); espera = setTimeout(pinta, 90); });
  const mueveFoco = (d, e) => { const xs = [caja, ...sal.querySelectorAll("a")], i = xs.indexOf(document.activeElement); if (xs.length > 1 && i >= 0) { e.preventDefault(); xs[(i + d + xs.length) % xs.length].focus(); } };
  for (const n of [caja, sal]) n.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") mueveFoco(1, e); else if (e.key === "ArrowUp") mueveFoco(-1, e);
    else if (e.key === "Escape") { sal.replaceChildren(); caja.value = ""; caja.focus(); }
    else if (e.key === "Enter" && n === caja && caja.value.trim()) { e.preventDefault(); location.hash = "#/buscar/" + encodeURIComponent(caja.value.trim()); }
  });
  sal.addEventListener("click", e => { if (e.target.closest("a")) { sal.replaceChildren(); caja.value = ""; } });
}
function buscar(q) {
  document.title = "Buscar · Manual de OpenFOAM";
  const { r, pal, parcial } = encuentra(q);
  return el("div", { class: "pag" }, cabecera(q ? `«${q}»` : "Buscar", !pal.length ? "Escribe arriba lo que buscas." : r.length ? `${parcial && pal.length > 1 ? "Nada tiene todas las palabras. Lo más parecido: " : ""}${r.length} ${r.length === 1 ? "resultado" : "resultados"}${r.length > 50 ? "; se enseñan los 50 mejores" : ""}.` : "Nada con ese texto. Prueba con menos palabras o con el nombre en inglés que usa OpenFOAM."),
    r.length > 0 && el("section", { class: "bq rs" }, r.slice(0, 50).map(([e]) => { const ks = pal.map(p => e.lx.indexOf(p)).filter(i => i >= 0), ini = ks.length ? Math.max(0, Math.min(...ks) - 60) : 0;
      return el("a", { class: "res1", href: e.h }, el("i", { text: e.tipo }), el("span", {}, el("b", {}, marca(e.t, pal)), el("small", {}, ini ? "…" : "", marca(e.x.slice(ini, ini + 180), pal), "…"))); })));
}

/* ---- marco */
let antes = null, vigia = null;
const vigila = xs => { vigia = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) for (const x of document.querySelectorAll("[data-s]")) x.classList.toggle("aqui", x.dataset.s === e.target.id); }, { rootMargin: "-90px 0px -65% 0px" }); xs.forEach(d => vigia.observe(d)); };
function ir() {
  let r; try { r = decodeURIComponent(location.hash.replace(/^#\/?/, "")); } catch (e) { r = ""; }
  const [a, b, ...c] = r.split("/"), resto = r.slice(a.length + 1), pr = $("principal"), p = porRuta.get(a + "/" + b), seguida = p && /^\d+\./.test(p.titulo);
  const nueva = M.rutas[r] || !p && b && M.rutas[a + "/" + b] && [M.rutas[a + "/" + b], ...c].join("/");    // enlaces guardados de antes de reordenar el manual
  if (nueva) { location.replace("#/" + nueva); return; }
  const base = p ? (seguida ? p.ruta : r) : a === "catalogo" ? r.split("/").slice(0, 4).join("/") : a === "fallos" ? "fallos/" + (b || "") : r;
  if (base !== antes) {
    const lados = () => document.querySelector(".lado, .rama"), viejo = lados(), alt = viejo ? viejo.scrollTop : 0, era = PIEZA, otra = !(a === "arbol" && (antes || "").startsWith("arbol")) && !(a === "fallos" && (antes || "").startsWith("fallos"));
    pr.replaceChildren(p ? pagina(p, c.join("/")) : !r ? portada() : a === "tema" ? tema(b) : a === "catalogo" ? opcion(b, c[0], c[1]) : a === "comparar" ? comparar(b, c) : a === "situacion" ? situacion(b, c[0]) : a === "guias" ? guias() : a === "arbol" ? arbol(resto) : a === "fallos" ? fallos(b) : a === "caso" ? caso() : a === "plantillas" ? plantillas(resto) : a === "glosario" ? glosario() : a === "buscar" ? buscar(resto) : nada());
    antes = base;
    const nuevo = lados();                                // la lista de al lado se queda donde estaba; lo elegido, siempre a la vista
    if (nuevo && (!otra || viejo && era === PIEZA)) nuevo.scrollTop = alt;
    const el1 = nuevo && nuevo.classList.contains("lado") && nuevo.open && [...nuevo.querySelectorAll("[aria-current]")].pop();
    if (el1) { const x = el1.getBoundingClientRect(), y = nuevo.getBoundingClientRect(); if (x.height && (x.top < y.top + 40 || x.bottom > y.bottom - 10)) nuevo.scrollTop += x.top - y.top - y.height / 3; }
    if (otra) { scrollTo(0, 0); if (document.activeElement === document.body || !document.activeElement.closest("#barra .busca")) pr.focus({ preventScroll: true }); }
    const act = ["fallos", "caso", "plantillas"].includes(a) ? a : ["guias", "arbol", "glosario", "empezar"].includes(a) || b === "empezar" ? "guias" : a === "buscar" ? "" : "montar";
    for (const x of $("consulta").children) x.dataset.z === act ? x.setAttribute("aria-current", "page") : x.removeAttribute("aria-current");
    if (vigia) vigia.disconnect();
    if (seguida) vigila(document.querySelectorAll("details.bl")); else if (a === "catalogo" && c[1]) vigila(document.querySelectorAll(".hondo h2"));
  }
  const dest = a === "catalogo" && c.length > 2 ? $("a-" + c.slice(2).join("/")) : p && c.length ? $("a-" + c.join("/")) : a === "fallos" && b ? $("f-" + b) : null;
  if (dest && !dest.classList.contains("elegido")) { for (let d = dest; d; d = d.parentElement) if (d.nodeName === "DETAILS" && !d.open) { d.classList.add("ya"); d.open = true; } dest.scrollIntoView(); }
}
conSugerencias($("buscar"), $("sugiere"), 8);
document.addEventListener("click", e => { if (!e.target.closest(".busca")) $("sugiere").replaceChildren(); });
document.addEventListener("keydown", e => { if ((e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) || (e.key === "k" && (e.ctrlKey || e.metaKey))) { e.preventDefault(); $("buscar").focus(); $("buscar").select(); } });
const oscuro = () => (document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";
const rotulo = () => $("tema").textContent = oscuro() ? "Claro" : "Oscuro";
$("tema").addEventListener("click", () => mueve(() => { const t = oscuro() ? "light" : "dark"; document.documentElement.dataset.theme = t; try { localStorage.setItem("manual-tema", t); } catch (e) {} rotulo(); }));
rotulo(); addEventListener("hashchange", ir); ir();
