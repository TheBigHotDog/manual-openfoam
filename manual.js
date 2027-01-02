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
/* las figuras se cambian antes de entrar en la página: si no, el navegador pide unos ficheros fig/… que no existen */
function figs(n) { for (const i of n.querySelectorAll('img[src^="fig/"]')) { const p = i.parentElement, f = figura(i.getAttribute("src").slice(4), i.alt); if (p && p.tagName === "P" && p.childNodes.length === 1) p.replaceWith(f); else i.replaceWith(f); } }
function prosa(md, base, mat) {
  const n = el("div", { class: "prosa" });
  conMat = !!mat; try { const t = document.createElement("template"); t.innerHTML = DOMPurify.sanitize(marked.parse(md || "")); figs(t.content); n.append(t.content); } finally { conMat = false; }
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
const temaDe = p => TEMAS.find(t => t.id === p.sec.id);
const deTema = (xs, id) => xs.filter(x => (x.pagina || "").split("/")[0] === id);    // archivos o fallos cuya página es de ese tema
const temaCat = c => TEMAS.find(t => (t.catalogos || []).includes(c));
const llana = s => (s || "").replace(/\]\([^)]*\)/g, "").replace(/[\[`*]/g, "");
const quieto = matchMedia("(prefers-reduced-motion: reduce)");
function mueve(f) {                                       // cambios que se deslizan donde el navegador sabe hacerlo; si no, directos
  const foco = document.activeElement && document.activeElement.dataset.f, g = () => { f(); if (foco) { const n = document.querySelector(`[data-f="${CSS.escape(foco)}"]`); if (n) n.focus({ preventScroll: true }); } };
  if (document.startViewTransition && !quieto.matches) { const t = document.startViewTransition(g); for (const p of [t.ready, t.finished]) p.catch(() => {}); } else g();
}
const bloque = (cl, n, tit, ...h) => el("section", { class: "bq " + cl }, tit && el("h2", {}, n && el("i", { text: n }), tit), ...h);
const cabecera = (tit, que, ...h) => el("div", { class: "cabt" }, el("div", {}, h, el("h1", { text: tit })), que && el("p", { class: "res", text: que }));
const lista = (xs, cl) => el("ul", { class: cl }, xs.map(x => el("li", {}, enLinea(x))));

/* ---- portada */
function portada() {
  document.title = "Manual de OpenFOAM";
  const q = [["#/tema/empezar", "Quiero montar un caso desde cero", "Ocho pasos, de la carpeta vacía al resultado que te crees."],
    ["#/empezar/recetas", "Quiero partir de un caso parecido al mío", "Ocho tipos de problema: qué elegir y de qué plantilla o tutorial copiar."],
    ["#/caso", "Quiero revisar mi caso", "Elige su carpeta y te dice, antes de lanzarlo, qué lo va a parar."],
    ["#/fallos", "Quiero arreglar un error", `Pega el log y te dice qué ha pasado y dónde. ${M.fallos.length} fallos con su arreglo.`],
    ["#/arbol", "Quiero saber qué hace un archivo", `El árbol de un caso: ${M.arbol.length} ficheros, con ejemplo.`],
    ["#/empezar/ordenes", "No recuerdo la orden", "La chuleta: una línea por orden, agrupadas por lo que quieres hacer."]];
  const caja = el("input", { type: "search", placeholder: "kOmega, fvSchemes, bounding k…", "aria-label": "Buscar en el manual", autocomplete: "off" }), sal = el("div", { class: "resl" });
  conSugerencias(caja, sal, 7);
  return el("div", { class: "pag" }, el("div", { class: "arriba" },
    el("section", { class: "bq cart" }, el("div", {}, el("h1", { text: "¿Qué necesitas?" }), el("p", { class: "res", text: "OpenFOAM 11 para llegar al punto exacto: elige, compara y copia la configuración." })), el("div", {}, el("label", { class: "lema" }, caja), sal)),
    el("nav", { class: "quiero", "aria-label": "Quiero" }, q.map(([h, t, d], i) => el("a", { class: "q", href: h }, el("i", { text: i + 1 }), el("span", {}, el("b", { text: t }), el("small", { text: d })))))),
    el("nav", { class: "temasg", "aria-label": "Temas" }, TEMAS.filter(t => t.id !== "empezar").map((t, i) => el("a", { class: "tm", href: "#/tema/" + t.id }, el("i", { text: String(i + 1).padStart(2, "0") }), el("b", { text: t.titulo }), el("small", { text: [t.que, ...(t.catalogos || []).filter(c => M.catalogos[c]).map(c => `${M.catalogos[c].fichas.length} opciones para comparar.`)].join(" ") })))));
}

/* ---- tema: elegir y comparar, y las guías */
const ESTADO = {};
function guias(ps, tit, n = 0) {
  return ps.length ? el("section", { class: "guias g" + Math.min(ps.length, 4) }, tit && el("h2", { class: "sep", text: tit }), el("div", { class: "rejg" }, ps.map((p, i) => el("a", { class: "gu", href: "#/" + p.ruta }, el("i", { text: n + i + 1 }), el("b", { text: p.titulo.replace(/^\d+\.\s*/, "") }), el("small", { text: p.resumen }))))) : null;
}
function tema(id) {                                        // título, atajos, catálogo, guías y pie: igual en todos
  const t = TEMAS.find(x => x.id === id); if (!t) return nada();
  document.title = t.titulo + " · Manual de OpenFOAM";
  const cs = (t.catalogos || []).filter(c => M.catalogos[c] && M.catalogos[c].fichas.length), gs = el("div", { class: "grupos" }, t.bloques.map(b => guias(b.pags, b.titulo, id === "empezar" ? 0 : t.pags.indexOf(b.pags[0]))));
  const enl = (h, x) => el("li", {}, el("a", { href: h, text: x })), paso = porRuta.get(t.paso), otras = (t.tambien || []).map(r => porRuta.get(r)).filter(Boolean);
  const arch = deTema(M.arbol, id), nf = deTema(M.fallos, id).length, pls = (t.plantillas || []).map(n => M.plantillas.find(p => p.nombre === n)).filter(Boolean);
  const pie = [(paso || pls.length) && ["Ejemplos", el("ul", {}, paso && enl("#/" + paso.ruta, "Paso a paso: " + paso.titulo), pls.map(p => enl("#/plantillas/" + p.nombre, "Plantilla: " + (p.titulo || p.nombre))))],
    otras.length && ["De otros temas", el("ul", {}, otras.map(p => enl("#/" + p.ruta, p.titulo)))],
    arch.length && ["Archivos", el("ul", { class: "arch" }, arch.map(a => enl("#/arbol/" + a.ruta, a.ruta)))],
    nf && ["Fallos", el("p", {}, el("a", { href: "#/fallos/@" + id, text: nf === 1 ? "1 fallo de este tema" : `${nf} fallos de este tema` }), ", con causa y arreglo.")]].filter(Boolean);
  return el("div", { class: "pag" }, cabecera(t.pregunta || t.titulo, t.que),
    (t.atajos || []).length > 0 && el("nav", { class: "fg atajos", "aria-label": "Atajos" }, el("b", { text: "Ir directo a" }), t.atajos.map(x => el("a", { class: "bot chip", href: "#/" + x.a, text: x.t })), cs.length > 0 && el("button", { class: "chip", type: "button", text: "Guías ↓", onclick: () => gs.scrollIntoView({ behavior: quieto.matches ? "auto" : "smooth" }) })),
    cs.map(c => catalogo(c)), gs, pie.length > 0 && el("div", { class: "rej piet" }, pie.map(([tit, ...h]) => bloque({ 1: "c12", 2: "c6", 3: "c4", 4: "c3" }[pie.length], "", tit, ...h))),
    el("p", { class: "ir" }, el("a", { class: "bot", href: "#/imprimir/" + t.id, text: "Todas las guías de este tema, para imprimir" })));
}
const MAXCMP = 3;
function catalogo(cid) {                                   // a la izquierda, filtros; a la derecha, la lista: cada uno se abre al pincharlo y se compara con otros
  const C = M.catalogos[cid], por = new Map(C.fichas.map(f => [f.id, f])), dest = C.fichas.filter(f => f.destacada);
  const rot = f => C.titular ? f[C.titular] : f.id, E = ESTADO[cid] ||= { f: {}, dec: -1, pocas: false, masDec: false, abre: new Set(), con: {}, mon: {}, fich: "" };
  const caja = el("div", { class: "cat" }), cambia = f => mueve(() => { f(); pinta(); }), idf = f => `m-${cid}-${f.id.replace(/\W/g, "_")}`;
  const foto = f => f.foto ? figura(f.foto.img, f.foto.pie, f.foto.escala) : "";
  const compara = f => {                                   // tabla: el abierto y los que se han puesto a su lado
    const sel = [f, ...E.con[f.id].map(i => por.get(i))], quita = x => el("button", { type: "button", class: "equis", "aria-label": "Quitar " + rot(x), text: "×", onclick: e => { e.target.dataset.f = "c-" + f.id; cambia(() => E.con[f.id] = E.con[f.id].filter(i => i !== x.id)); } });
    const fila = (t, g, cl) => sel.some(x => { const v = g(x); return v && v.length !== 0; }) && el("tr", { class: cl }, el("th", { scope: "row", text: t }), sel.map(x => el("td", {}, g(x))));
    return el("div", { class: "tabla", tabindex: "0" }, el("table", { class: "t n" + sel.length }, el("thead", {}, el("tr", {}, el("td"), sel.map((x, i) => el("th", { scope: "col" }, el("a", { href: `#/catalogo/${cid}/${x.id}`, text: rot(x) }), i > 0 && quita(x))))),
      el("tbody", {}, fila("En dibujo", x => x.dibujo ? figura(x.dibujo.img, x.dibujo.pie) : "", "fot"), fila("Cómo se ve", foto, "fot"), fila("Qué hace", x => enLinea(x.como || x.que)), fila("Para qué sirve", x => enLinea(x.usar)), fila("Cuándo no", x => enLinea(x.evitar)),
        C.comparar.map(c => fila(c.titulo, x => enLinea(x.comparar[c.k] || ""), new Set(sel.map(x => x.comparar[c.k] || "")).size === 1 ? "igual" : "")), fila("A favor", x => lista(x.ventajas || [], "pro")), fila("En contra", x => lista(x.inconvenientes || [], "con")))));
  };
  const elige = f => {                                     // «Comparar con»: primero los parecidos
    const ya = [f.id, ...(E.con[f.id] || [])], lib = C.fichas.filter(x => !ya.includes(x.id)), par = (f.parecidas || []).map(i => por.get(i)).filter(x => x && lib.includes(x)), op = x => el("option", { value: x.id, text: rot(x) });
    return ya.length < MAXCMP && el("label", { class: "ccon" }, ya.length > 1 ? "Y también con" : "Comparar con", el("select", { "data-f": "c-" + f.id, onchange: e => { const v = e.target.value; if (v) cambia(() => { E.con[f.id] = [...(E.con[f.id] || []), v]; delete E.mon[f.id]; }); } }, el("option", { value: "", text: "elige otro…" }),
      par.length > 0 && el("optgroup", { label: "Parecidos" }, par.map(op)), [...new Set(C.fichas.map(x => x.grupo))].map(g => [g, lib.filter(x => x.grupo === g && !par.includes(x))]).filter(x => x[1].length).map(([g, xs]) => el("optgroup", { label: g }, xs.map(op)))));
  };
  const fila = f => { const ab = E.abre.has(f.id), con = (E.con[f.id] || []).length > 0, n = idf(f);
    return el("article", { class: "fi" + (ab ? " ab" : "") + (f.destacada ? " dest" : ""), id: n, style: "view-transition-name:" + n },
      el("button", { type: "button", class: "fib", "data-f": "a-" + f.id, "aria-expanded": String(ab), "aria-controls": n + "-d", onclick: () => cambia(() => ab ? E.abre.delete(f.id) : E.abre.add(f.id)) }, el("b", { text: rot(f) }), el("span", { text: llana(f.que) }), f.comparar.coste ? el("small", { text: "coste " + llana(f.comparar.coste).split(/[,;]/)[0].replace(/^sin coste$/, "nulo") }) : el("small")),
      ab && el("div", { class: "fid", id: n + "-d" }, el("div", { class: "fip" }, elige(f), f.fondo && el("a", { class: "bot", href: `#/catalogo/${cid}/${f.id}/a-fondo`, text: "Ecuaciones" })), con && compara(f), con ? deCual(f) : modelo(cid, f, E))); };
  const deCual = f => {                                    // comparando: los ficheros, del que se elija
    const sel = [f, ...E.con[f.id].map(i => por.get(i))], x = sel.find(y => y.id === E.mon[f.id]) || f;
    return el("div", { class: "modelo" }, apartado("↓", "monta", "Cómo se monta", "elige cuál", montaje(cid, x, E, el("div", { class: "fg" }, sel.map(y => el("button", { type: "button", class: "chip", "data-f": `n-${f.id}-${y.id}`, "aria-pressed": String(y === x), text: rot(y), onclick: () => cambia(() => E.mon[f.id] = y.id) }))))));
  };
  function pinta() {
    const d = C.decisiones[E.dec], filtrando = !!d || Object.values(E.f).some(Boolean);
    const pasa = f => C.filtros.every(x => !E.f[x.k] || (f.filtros[x.k] || []).includes(E.f[x.k])) && (!d || d.fichas.includes(f.id));
    const ve = (filtrando || !E.pocas ? C.fichas : dest).filter(pasa), grupos = d ? [["Para lo que has marcado", d.fichas.map(i => por.get(i)).filter(f => ve.includes(f))]] : [...new Set(C.fichas.map(f => f.grupo))].map(g => [g, ve.filter(f => f.grupo === g)]).filter(g => g[1].length);
    const decs = C.decisiones.map((x, i) => [x, i]).filter(([, i]) => E.masDec || i < 6 || i === E.dec);
    const izq = bloque("", "1", "Qué necesitas",
      C.filtros.map(x => el("div", { class: "fg" }, el("b", { text: x.titulo }), x.valores.map(v => el("button", { class: "chip", type: "button", "data-f": `f-${x.k}-${v}`, "aria-pressed": String(E.f[x.k] === v), text: v, onclick: () => cambia(() => E.f[x.k] = E.f[x.k] === v ? null : v) })))),
      el("p", { class: "fg" }, el("b", { text: "O elige tu situación" })),
      decs.map(([x, i]) => [el("button", { class: "dec", type: "button", "data-f": "d-" + i, "aria-pressed": String(i === E.dec), onclick: () => cambia(() => E.dec = E.dec === i ? -1 : i) }, enLinea(x.si)), i === E.dec && el("p", { class: "porque" }, enLinea(x.porque))]),
      C.decisiones.length > 6 && el("button", { class: "lim", type: "button", "data-f": "mas", text: E.masDec ? "Ver menos situaciones" : `Ver las ${C.decisiones.length} situaciones`, onclick: () => cambia(() => E.masDec = !E.masDec) }));
    const med = bloque("mods", "2", C.titulo,
      el("p", { class: "cuenta", role: "status" }, el("span", { text: `${ve.length} de ${C.fichas.length}` + (!filtrando && E.pocas ? ", las más usadas" : ". Pincha en uno para abrirlo") }),
        filtrando ? el("button", { class: "lim", type: "button", "data-f": "quita", text: "Quitar filtros", onclick: () => cambia(() => { E.f = {}; E.dec = -1; }) })
          : dest.length < C.fichas.length && el("button", { class: "lim", type: "button", "data-f": "todas", text: E.pocas ? "Ver todos" : "Ver solo los más usados", onclick: () => cambia(() => E.pocas = !E.pocas) })),
      !ve.length && el("p", { class: "vacio", text: "Nada cumple todo eso a la vez. Quita algún filtro." }),
      grupos.map(([g, fs]) => [el("h3", { text: g }), fs.map(fila)]));
    caja.replaceChildren(izq, med);
    if (E.ir) { const n = E.ir; E.ir = null; setTimeout(() => { const x = document.getElementById(n); if (x) x.scrollIntoView({ block: "start" }); }, 80); }
  }
  pinta(); return caja;
}

/* ---- ficha de catálogo */
const LENG = f => /\.py$/.test(f) ? "python" : /(^|\/)All|\.sh$|^(orden|terminal)/i.test(f) ? "bash" : /\.(C|H)$/.test(f) ? "cpp" : "foam";
const limpiaLinea = l => l.replace(/\/\/.*$/, "").replace(/\s+/g, " ").trim();
const parte = s => s.split(/(?<=\/)/).flatMap(x => [el("wbr"), x]);    // la ruta se parte por la barra, no a mitad de palabra
const nomFich = s => s.split(" ")[0];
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
/* ---- copiar una plantilla sin riesgo: entre paréntesis y con set -e, si algo falla no se toca nada más (sin && detrás del paréntesis: anularía el set -e); y no pisa un caso que ya exista */
function copiaPlantilla(nombre, dest) {
  const rep = M.publico && M.publico.repo.split("/").pop();
  return ["(", "set -e", `if [ -e ${dest} ]; then echo "Ya existe ${dest}: cámbiale el nombre o bórralo antes"; exit 1; fi`,
    rep && `[ -d ${rep} ] || git clone ${M.publico.repo}`, "mkdir -p ~/OpenFOAM/Casos", `cp -r ${rep || "~/OpenFOAM/manual"}/plantillas/${nombre} ${dest}`, `cd ${dest}`];
}
/* ---- el caso entero con una opción: la plantilla y lo que cambia en ella (montaje.py) */
function casoEntero(cid, f) {                              
  const x = (M.montajes || {})[cid + "/" + f.id], p = x && M.plantillas.find(y => y.nombre === x.base); if (!p) return null;
  const nom = new Set((f.configurar || []).map(y => nomFich(y.titulo))), orden = r => (r.startsWith("constant/") ? 0 : r.startsWith("0/") ? 1 : r.startsWith("system/") ? 2 : 3);
  const sobra = r => /\.(fvDOM|DES)$|^All|^README/.test(r), fs = Object.keys(p.ficheros).filter(r => !x.fuera.includes(r));
  const pon = (r, marca, cl) => ({ titulo: r, codigo: x.nuevo[r] ?? x.cambia[r] ?? p.ficheros[r], marca, cl, base: x.cambia[r] && p.ficheros[r] });
  const suyos = [...Object.keys(x.nuevo).map(r => pon(r, "nuevo", "crear")), ...Object.keys(x.cambia).map(r => pon(r, "cambia", "cambia")), ...fs.filter(r => nom.has(r) && !(r in x.cambia) && !(r in x.nuevo)).map(r => pon(r, x.ya ? "" : "igual", "igual"))].sort((a, b) => orden(a.titulo) - orden(b.titulo));
  const resto = fs.filter(r => !suyos.some(y => y.titulo === r) && !sobra(r)).map(r => pon(r, "igual", "igual")).sort((a, b) => orden(a.titulo) - orden(b.titulo));
  const dest = `~/OpenFOAM/Casos/${f.id}`, todo = { ...x.nuevo, ...x.cambia };
  const dir = r => r.split("/").slice(0, -1).join("/"), carpetas = [...new Set(Object.keys(todo).map(dir))].filter(d => d && !Object.keys(p.ficheros).some(r => dir(r) === d));
  const guion = () => [`# Un caso nuevo con ${f.id}, a partir de la plantilla ${x.base}. Si un paso falla, se para ahí.`, ...copiaPlantilla(x.base, dest), x.fuera.length > 0 && "rm " + x.fuera.join(" "), carpetas.length > 0 && "mkdir -p " + carpetas.join(" "),
    ...Object.entries(todo).map(([r, t]) => `cat > ${r} <<'FIN'\n${t.replace(/\n*$/, "\n")}FIN`), x.ya && x.ya !== "./Allrun" ? x.ya : "./Allrun", `echo "Hecho: está en ${dest}"`, ")"].filter(Boolean).join("\n") + "\n";
  return { x, p, suyos, resto, guion };
}

/* ---- un modelo por dentro, seguido y siempre en el mismo orden: qué es, cómo se monta, a favor y en contra, y si falla. Lo usan la lista y la ficha */
const YA_HECHO = /^(Copia la plantilla|Quita (k y omega )?de `fv|Borra `0\/k|Es el mismo caso|Añade `div\(nonl|La plantilla \[|Crea `0\/kt)/;    // pasos que el caso entero ya trae dados
function montaje(cid, f, E, arriba) {
  const ce = casoEntero(cid, f), k = f.configurar || [], coef = k.filter(x => /^Coef/.test(x.titulo)).map(x => ({ ...x, titulo: "Coeficientes", marca: "opcional" })).concat(k.filter(x => /\(CHT/.test(x.titulo)).map(x => ({ ...x, titulo: "CHT: " + x.titulo.replace(/ \(.*/, ""), marca: "con un fluido al lado" })));    // lo que no sale en el caso entero
  if (ce && ce.resto.length) ce.resto[0].antes = el("h3", { text: "El resto del caso, igual" });
  const xs = ce ? [...ce.suyos, ...coef, ...ce.resto] : k, e = xs.findIndex(x => nomFich(x.titulo) === E.fich), pasos = (f.pasos || []).filter(x => !ce || !YA_HECHO.test(x));
  const base = ce && el("a", { href: "#/plantillas/" + ce.x.base, text: ce.x.base });
  return el("div", { class: "mmon" }, arriba,
    ce && el("div", { class: "sobre" }, el("p", {}, ce.x.ya ? ["Ya viene montado en la plantilla ", base, ": cópiala y lanza ", el("code", { text: ce.x.ya }), "."] : ["El caso entero, a partir de la plantilla ", base, ". En amarillo, lo que cambia.", ce.x.fuera.length > 0 && [" Se borra ", ce.x.fuera.map((r, i) => [i ? ", " : "", el("code", { text: r })]), "."]], ce.x.probado && [" ", el("b", { text: "Probado" }), ": " + ce.x.probado + "."]),
      el("button", { type: "button", text: "Copiar el caso entero", title: "Las órdenes que crean el caso, para pegar en una terminal", onclick: ev => copiar(ce.guion(), ev.target) })),
    xs.length > 0 && pestanas(xs, "", "Ficheros", Math.max(0, e), x => E.fich = nomFich(x.titulo)),
    (pasos.length > 0 || ce || f.tutorial) && el("div", { class: "mpas" }, el("h4", { text: ce ? "Para llevarlo a tu caso" : "Pasos" }), el("ol", {}, ce && el("li", { text: "Pon tus nombres de contorno y tus valores de entrada en los ficheros de 0/." }), pasos.map(x => el("li", {}, enLinea(x))), f.tutorial && el("li", {}, "Tutorial que lo usa: ", el("code", { text: "$FOAM_TUTORIALS/" + f.tutorial.replace(/^.*tutorials\//, "") })))));
}
const apartado = (n, cl, t, sub, ...x) => el("section", { class: "mse m" + cl }, el("header", {}, el("i", { text: n }), el("h3", { text: t }), sub && el("span", { text: sub })), el("div", { class: "mcu" }, ...x));
function modelo(cid, f, E) {
  const C = M.catalogos[cid], fs = (f.fallos || []).map(i => M.fallos.find(x => x.id === i)).filter(Boolean), ps = (f.paginas || []).map(r => porRuta.get(r)).filter(Boolean);
  const imgs = [f.dibujo, f.foto].filter(Boolean), caja = (cl, t, ...x) => el("div", { class: "caja " + cl }, el("h4", { text: t }), ...x); let n = 1;
  return el("div", { class: "modelo" },
    apartado(n++, "que", "Qué es", "la idea", el("div", { class: "mide" + (imgs.length ? "" : " solo") }, imgs.length > 0 && el("div", { class: "mfig" }, imgs.map(x => figura(x.img, x.pie, x.escala))),
      el("div", { class: "mtres" }, [["", "Qué hace", f.como || f.que], ["si", "Para qué sirve", f.usar], ["no", "Cuándo no", f.evitar]].filter(x => x[2]).map(([c, t, x]) => caja(c, t, el("p", {}, enLinea(x)))))),
      el("dl", { class: "mdat" }, C.comparar.filter(c => f.comparar[c.k]).map(c => el("div", {}, el("dt", { text: c.titulo }), el("dd", {}, enLinea(f.comparar[c.k])))))),
    apartado(n++, "monta", "Cómo se monta", "el código", montaje(cid, f, E)),
    apartado(n++, "val", "¿Me conviene?", "a favor y en contra", el("div", { class: "mdos" }, caja("si", "A favor", lista(f.ventajas || [], "pro")), caja("no", "En contra", lista(f.inconvenientes || [], "con")))),
    (fs.length > 0 || ps.length > 0) && apartado(n++, "mas", "Si algo falla", "y dónde seguir", el("div", { class: "mdos" }, fs.length > 0 && caja("ojo", "Fallos típicos", el("ul", { class: "fa" }, fs.map(y => el("li", {}, el("a", { href: "#/fallos/" + y.id }, llana(y.sintoma)))))),
      ps.length > 0 && caja("", "Guías", el("ul", { class: "fa" }, ps.map(y => el("li", {}, el("a", { href: "#/" + y.ruta, text: y.titulo }))))))));
}

function ficha(cid, id, ver) {
  const C = M.catalogos[cid], f = C && C.fichas.find(x => x.id === id); if (!f) return nada();
  const rot = x => C.titular ? x[C.titular] : x.id, t = temaCat(cid), yo = `#/catalogo/${cid}/${id}`, E = ESTADO[cid] ||= { f: {}, dec: -1, pocas: false, masDec: false, abre: new Set(), con: {}, mon: {}, fich: "" };
  const pars = (f.parecidas || []).map(i => C.fichas.find(x => x.id === i)).filter(Boolean), ps = (f.paginas || []).map(r => porRuta.get(r)).filter(Boolean), hondo = ver === "a-fondo" && f.fondo;
  document.title = rot(f) + (hondo ? ", ecuaciones" : "") + " · Manual de OpenFOAM";
  const cab = el("div", { class: "cabf" }, el("p", { class: "miga" }, t && el("a", { href: "#/tema/" + t.id, text: t.titulo }), " / " + f.grupo), el("div", {}, el("h1", { text: rot(f) }), el("p", { class: "res" }, enLinea(f.que))),
    el("p", { class: "ir" }, hondo ? el("a", { class: "bot", href: yo, text: "← Volver a " + rot(f) }) : [f.fondo && el("a", { class: "bot", href: yo + "/a-fondo", text: "Ecuaciones" }),
      el("button", { type: "button", text: "Comparar con otros", onclick: () => { Object.assign(E, { f: {}, dec: -1, pocas: false, ir: `m-${cid}-${f.id.replace(/\W/g, "_")}` }); E.abre.add(f.id); if (!(E.con[f.id] || []).length && pars[0]) E.con[f.id] = [pars[0].id]; location.hash = "#/tema/" + t.id; } })]));
  if (hondo) return el("div", { class: "pag" }, cab, aFondo(f, yo.slice(2) + "/a-fondo", pars.filter(x => x.fondo), cid, rot, ps));
  return el("div", { class: "pag" }, cab, modelo(cid, f, E),
    pars.length > 0 && bloque("", "", "Parecidos", el("div", { class: "pars lado3" }, pars.map(x => el("a", { class: "par", href: `#/catalogo/${cid}/${x.id}` }, el("b", { text: rot(x) }), el("small", { text: llana(x.que) }))))));
}

/* ---- «A fondo»: el texto largo de una ficha (afondo/CATALOGO/ID.md), con su índice al lado */
function aFondo(f, base, pars, cid, rot, ps) {
  const c = prosa(f.fondo, base, true), hs = [...c.querySelectorAll("h2")];
  hs.forEach((h, i) => { h.prepend(el("i", { text: i + 1 })); });
  return el("div", { class: "dos" }, el("nav", { class: "bq saltos", "aria-label": "Apartados" }, el("h2", { text: "Ir a" }), hs.map((h, i) => el("a", { href: `#/${base}/${h.id.slice(2)}`, "data-s": h.id, onclick: () => h.scrollIntoView({ behavior: quieto.matches ? "auto" : "smooth" }) }, el("i", { text: i + 1 }), el("span", { text: h.dataset.t }))),
      pars.length > 0 && [el("h2", { class: "otras", text: "Otras a fondo" }), pars.map(x => el("a", { href: `#/catalogo/${cid}/${x.id}/a-fondo` }, el("i", { text: "→" }), el("span", { text: rot(x) })))]),
    el("article", {}, el("section", { class: "bq hondo" }, c), ps.length > 0 && el("p", { class: "ir" }, ps.map(p => el("a", { class: "bot", href: "#/" + p.ruta, text: p.titulo })))));
}

/* ---- página: lo esencial arriba, apartados que se pliegan */
function pagina(p) {
  const t = temaDe(p), ps = t ? t.pags : [], i = ps.findIndex(x => x.ruta === p.ruta), a = ps[i - 1], s = ps[i + 1], seguida = /^\d+\./.test(p.titulo);
  document.title = p.titulo + " · Manual de OpenFOAM";
  const cuerpo = prosa(p.texto, p.ruta), intro = el("div", { class: "prosa" }), bls = []; let b = null;
  for (const n of [...cuerpo.childNodes]) {
    if (n.nodeName === "H2") { b = { h: n, d: el("div", { class: "prosa" }) }; bls.push(b); n.querySelector(".ancla").remove(); }
    else (b ? b.d : intro).append(n);
  }
  const dets = bls.map((x, k) => { const d = el("details", { class: "bl", id: x.h.id, open: seguida || k === 0 }, el("summary", {}, el("i", { text: k + 1 }), el("h2", {}, ...x.h.childNodes), el("em")), el("div", { class: "dentro" }, x.d)); return d; });
  const cat = t && (t.catalogos || []).find(c => M.catalogos[c]);
  const todo = v => dets.forEach(d => d.open = v);
  return el("div", { class: "pag" }, el("div", { class: "cabt" }, el("div", {}, el("p", { class: "miga" }, t && el("a", { href: "#/tema/" + t.id, text: t.titulo })), el("h1", { text: p.titulo })), el("p", { class: "res", text: p.resumen })),
    el("div", { class: "dos" }, el("nav", { class: "bq saltos", "aria-label": "Apartados" }, el("h2", { text: "Ir a" }), bls.map((x, k) => el("a", { href: `#/${p.ruta}/${x.h.id.slice(2)}`, "data-s": x.h.id, onclick: () => { dets[k].classList.add("ya"); dets[k].open = true; if (location.hash === `#/${p.ruta}/${x.h.id.slice(2)}`) dets[k].scrollIntoView({ behavior: quieto.matches ? "auto" : "smooth" }); } }, el("i", { text: k + 1 }), el("span", { text: x.h.dataset.t }))),
        dets.length > 1 && el("p", { class: "cuenta" }, el("button", { class: "lim", type: "button", text: "Abrir todo", onclick: () => todo(true) }), el("button", { class: "lim", type: "button", text: "Plegar todo", onclick: () => todo(false) })),
        cat && el("a", { class: "bot", href: "#/tema/" + t.id, text: "Elegir y comparar" })),
      el("article", {}, intro.childNodes.length > 0 && el("section", { class: "bq intro" }, intro), dets,
        el("nav", { class: "pie", "aria-label": "Anterior y siguiente" }, a && el("a", { class: "q", href: "#/" + a.ruta }, el("i", { text: "←" }), el("span", {}, el("small", { text: "Antes" }), el("b", { text: a.titulo }))), s && el("a", { class: "q", href: "#/" + s.ruta }, el("i", { text: "→" }), el("span", {}, el("small", { text: "Después" }), el("b", { text: s.titulo })))),
        !M.publico && el("p", { class: "origen" }, "Para corregir esta página: ", el("code", { text: "~/OpenFOAM/manual/" + p.fichero })))));
}

function imprimible(id) {                                   // un tema entero seguido, para imprimirlo o guardarlo en PDF
  const t = TEMAS.find(x => x.id === id); if (!t) return nada();
  document.title = t.titulo + " · Manual de OpenFOAM";
  const hojas = t.pags.map((p, i) => { const c = prosa(p.texto, p.ruta); c.querySelectorAll(".ancla").forEach(x => x.remove()); c.querySelectorAll("[id]").forEach(x => x.removeAttribute("id")); return el("section", { class: "bq hojai", id: "h-" + i }, el("h1", { text: p.titulo }), el("p", { class: "res", text: p.resumen }), c); });
  return el("div", { class: "pag impr" }, cabecera(t.titulo, t.que, el("p", { class: "miga" }, el("a", { href: "#/tema/" + t.id, text: "Volver a " + t.titulo }))),
    el("p", { class: "ir noimp" }, el("button", { class: "bot", type: "button", text: "Imprimir o guardar en PDF", onclick: () => print() })),
    el("nav", { class: "bq", "aria-label": "Contenido" }, el("h2", { text: "Contenido" }), el("ol", {}, t.pags.map((p, i) => el("li", {}, el("button", { class: "lim", type: "button", text: p.titulo, onclick: () => $("h-" + i).scrollIntoView() }))))), hojas);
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
function arbol(ruta) {
  const f = M.arbol.find(a => a.ruta === ruta) || M.arbol.find(a => a.ruta === "system/controlDict") || M.arbol[0]; if (!f) return nada();
  document.title = f.ruta + " · Manual de OpenFOAM";
  const OBL = { siempre: "obligatorio", segun: "a veces" };
  return el("div", { class: "pag" }, cabecera("Qué hace cada archivo", "Elige un fichero del caso."), porRuta.has("empezar/diccionarios") && el("p", { class: "ir sube" }, el("a", { class: "bot", href: "#/empezar/diccionarios", text: "Cómo se escribe cualquiera de ellos" })),
    el("div", { class: "dos" }, lateral(M.arbol.map(a => a.ruta), f.ruta, "#/arbol/", r => OBL[M.arbol.find(a => a.ruta === r).obligatorio]),
      el("div", { class: "pila entra" }, bloque("fich", "", f.ruta, el("p", { class: "que" }, enLinea(f.que)), f.cuando && el("p", {}, el("b", { text: "Cuándo hace falta: " }), enLinea(f.cuando)), f.detalle && prosa(f.detalle), enlacePagina(f.pagina)),
        (f.claves || []).length > 0 && bloque("", "", "Qué lleva dentro", el("dl", { class: "claves" }, f.claves.flatMap(c => [el("dt", { text: c.k }), el("dd", {}, enLinea(c.v))]))),
        f.ejemplo && codigo(f.ejemplo.replace(/\n$/, ""), LENG(f.ruta), "Ejemplo de " + f.ruta))));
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
function plantillas(resto) {
  const p = M.plantillas.find(x => resto === x.nombre || resto.startsWith(x.nombre + "/"));
  document.title = "Plantillas · Manual de OpenFOAM";
  if (!p) return el("div", { class: "pag" }, cabecera("Plantillas", "Casos pequeños y completos: se copian, se cambian y se lanzan."), el("div", { class: "rejg" }, M.plantillas.map((x, i) => el("a", { class: "gu", href: "#/plantillas/" + x.nombre }, x.portada ? el("img", { class: "mini", src: `img/${x.portada}.webp`, alt: "", loading: "lazy" }) : el("i", { text: i + 1 }), el("b", { text: x.titulo || x.nombre }), el("small", { text: llana(x.que) })))));
  const fs = Object.keys(p.ficheros), r = resto.slice(p.nombre.length + 1), dest = "~/OpenFOAM/Casos/" + p.nombre;
  return el("div", { class: "pag" }, el("div", { class: "cabt" }, el("div", {}, el("p", { class: "miga" }, el("a", { href: "#/plantillas", text: "Plantillas" })), el("h1", { text: p.titulo || p.nombre })), el("p", { class: "res" }, enLinea(p.que))),
    el("div", { class: "rej" }, bloque("c4", "", "Cuándo usarla", el("p", {}, enLinea(p.cuando || ""))), bloque("c4", "", "Lo que tarda", el("p", {}, enLinea(p.tiempo || "Sin medir."))), bloque("c4", "", "Qué está comprobado", el("p", {}, enLinea(p.comprobada || "Nada."))),
      (p.figuras || []).length > 0 && el("div", { class: "c12 figs" }, p.figuras.map(x => figura(x.id, x.pie, x.escala))),
      el("div", { class: "c12" }, codigo([...copiaPlantilla(p.nombre, dest), "./Allrun", `echo "Hecho: está en ${dest}"`, ")"].filter(Boolean).join("\n"), "bash", "Copiarla y lanzarla")),
      pestanas(fs.map(x => ({ titulo: x, codigo: p.ficheros[x] })), "", "Ficheros", fs.indexOf(r) >= 0 ? fs.indexOf(r) : fs.indexOf("Allrun"), x => { history.replaceState(null, "", `#/plantillas/${p.nombre}/${x.titulo}`); antes = `plantillas/${p.nombre}/${x.titulo}`; })));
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
  for (const [cid, C] of Object.entries(M.catalogos)) for (const f of C.fichas) pon("opción", `#/catalogo/${cid}/${f.id}`, C.titular ? f[C.titular] : f.id, C.titulo, [f.id, f.nombre, f.que, f.como, ...(f.ventajas || []), ...(f.inconvenientes || []), f.usar, f.evitar].join(" "), f.destacada ? 3 : 2);
  for (const t of TEMAS) pon("tema", "#/tema/" + t.id, t.pregunta || t.titulo, "Temas", [t.titulo, t.que, ...(t.catalogos || []).map(c => M.catalogos[c] ? M.catalogos[c].pregunta + " elegir configurar comparar" : "")].join(" "), 3);
  for (const p of PAGS) trozos(p.texto).forEach((tr, i) => {
    const m = /^## (.+)\n?/.exec(tr), tit = m && llana(m[1]);
    pon("guía", "#/" + p.ruta + (m ? "/" + slug(tit) : ""), m ? p.titulo + " · " + tit : p.titulo, p.sec.titulo, (i ? "" : p.resumen + " " + p.etiquetas + " ") + tr.slice(m ? m[0].length : 0), i ? 1 : 2);
  });
  for (const [cid, C] of Object.entries(M.catalogos)) for (const f of C.fichas) if (f.fondo) pon("a fondo", `#/catalogo/${cid}/${f.id}/a-fondo`, C.titular ? f[C.titular] : f.id, C.titulo, f.fondo.replace(/\$\$[\s\S]*?\$\$/g, " "), .8);
  for (const a of M.arbol) pon("archivo", "#/arbol/" + a.ruta, a.ruta, "Qué hace cada archivo", [a.que, a.cuando, a.detalle, ...(a.claves || []).map(c => c.k + ": " + c.v + ".")].join(" "), 2);
  for (const f of M.fallos) pon("fallo", "#/fallos/" + f.id, llana(f.sintoma), "Fallos", [f.mensaje, f.causa, f.arreglo].join(" "), 1.2);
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
function encuentra(q) {
  INDICE ||= indexar();
  const VACIAS = new Set("a al como con cual de del el en es la las lo los mi o para por que se si sin su un una y".split(" "));
  let pal = llano(q).split(/[\s,;¿?]+/).filter(Boolean); if (pal.some(p => !VACIAS.has(p))) pal = pal.filter(p => !VACIAS.has(p));
  const res = pal.map(p => {                               // siglas y palabras cortas, enteras; las largas valen también por su raíz
    const x = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return [new RegExp(p.length < 4 ? `(?<![a-z0-9])${x(p)}(?![a-z0-9])` : x(p), "g"), p.length > 6 && /^[a-z]+$/.test(p) ? new RegExp("(?<![a-z0-9])" + p.slice(0, Math.max(5, p.length - 4)), "g") : null];
  });
  const cuantas = (s, re) => re ? (s.match(re) || []).length : 0;
  let r = pal.length ? INDICE.map(e => {
    let n = 0, hay = 0;
    res.forEach(([ex, raiz], i) => {
      const t = cuantas(e.lt, ex) || cuantas(e.lp, ex) ? 1 : cuantas(e.lt, raiz) ? .6 : 0, s = cuantas(e.ls, ex) || cuantas(e.ls, raiz) ? 1 : 0, v = Math.min(cuantas(e.lx, ex) || .4 * cuantas(e.lx, raiz), 6);
      if (t || s || v) hay++;
      n += t * 14 + s * 5 + v + (e.lt === pal[i] ? 20 : 0);
    });
    return [e, n * e.peso, hay];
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
    else if (e.key === "Enter" && n === caja && caja.value.trim()) { e.preventDefault(); clearTimeout(espera); sal.replaceChildren(); location.hash = "#/buscar/" + encodeURIComponent(caja.value.trim()); }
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

/* ---- al imprimir, los apartados cerrados se abren; después quedan como estaban */
{ let abiertos = [];
  addEventListener("beforeprint", () => { abiertos = [...document.querySelectorAll("details:not([open])")]; for (const d of abiertos) d.open = true; });
  addEventListener("afterprint", () => { for (const d of abiertos) d.open = false; abiertos = []; }); }

/* ---- marco */
$("temas").append(...TEMAS.map((t, i) => el("a", { href: "#/tema/" + t.id, "data-t": t.id }, i ? el("i", { text: String(i).padStart(2, "0") }) : null, t.titulo)));
let antes = null, vigia = null;
function ir() {
  let r; try { r = decodeURIComponent(location.hash.replace(/^#\/?/, "")); } catch (e) { r = ""; }
  const [a, b, ...c] = r.split("/"), resto = r.slice(a.length + 1), pr = $("principal"), p = porRuta.get(a + "/" + b), base = p ? p.ruta : a === "catalogo" ? r.split("/").slice(0, 4).join("/") : a === "fallos" ? "fallos/" + (b || "") : r;
  const nueva = !p && b && (M.rutas[r] || M.rutas[a + "/" + b] && [M.rutas[a + "/" + b], ...c].join("/"));    // enlaces guardados de antes de reordenar el manual
  if (nueva) { location.replace("#/" + nueva); return; }
  if (base !== antes) {
    const otra = antes === null || antes.split("/").slice(0, a === "plantillas" ? 2 : 1).join() !== base.split("/").slice(0, a === "plantillas" ? 2 : 1).join() || p || a === "catalogo" || a === "tema";
    const cambia = () => {
      const rama = document.querySelector(".rama"), alt = rama && rama.scrollTop;
      pr.replaceChildren(p ? pagina(p) : !r ? portada() : a === "tema" ? tema(b) : a === "catalogo" ? ficha(b, c[0], c[1]) : a === "arbol" ? arbol(resto) : a === "fallos" ? fallos(b) : a === "caso" ? caso() : a === "plantillas" ? plantillas(resto) : a === "imprimir" ? imprimible(b) : a === "glosario" ? glosario() : a === "buscar" ? buscar(resto) : nada());
      if (!otra && a === "arbol") { const x = document.querySelector(".rama"); if (x) x.scrollTop = alt; }
    };
    cambia(); antes = base;
    if (otra) { scrollTo(0, 0); if (document.activeElement === document.body || !document.activeElement.closest("#barra .busca")) pr.focus({ preventScroll: true }); }
    const act = p ? (temaDe(p) || {}).id : a === "tema" || a === "imprimir" ? b : a === "catalogo" ? (temaCat(b) || {}).id : null;
    for (const x of $("temas").children) { if (x.dataset.t === act) { x.setAttribute("aria-current", "page"); x.scrollIntoView({ block: "nearest", inline: "nearest" }); } else x.removeAttribute("aria-current"); }
    for (const x of $("consulta").children) ["#/" + a, "#/" + base].includes(x.getAttribute("href")) ? x.setAttribute("aria-current", "page") : x.removeAttribute("aria-current");
    if (vigia) vigia.disconnect();
    if (p) { vigia = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) for (const x of document.querySelectorAll(".saltos [data-s]")) x.classList.toggle("aqui", x.dataset.s === e.target.id); }, { rootMargin: "-120px 0px -65% 0px" }); document.querySelectorAll("details.bl").forEach(d => vigia.observe(d)); }
    if (a === "catalogo" && c[1]) { vigia = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) for (const x of document.querySelectorAll(".saltos [data-s]")) x.classList.toggle("aqui", x.dataset.s === e.target.id); }, { rootMargin: "-120px 0px -65% 0px" }); document.querySelectorAll(".hondo h2").forEach(d => vigia.observe(d)); }
  }
  const dest = a === "catalogo" && c.length > 2 ? $("a-" + c.slice(2).join("/")) : p && c.length ? $("a-" + c.join("/")) : a === "fallos" && b ? $("f-" + b) : null;
  if (dest) { for (let d = dest; d; d = d.parentElement) if (d.nodeName === "DETAILS" && !d.open) { d.classList.add("ya"); d.open = true; } dest.scrollIntoView(); }
}
conSugerencias($("buscar"), $("sugiere"), 8);
document.addEventListener("click", e => { if (!e.target.closest(".busca")) $("sugiere").replaceChildren(); });
document.addEventListener("keydown", e => { if ((e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) || (e.key === "k" && (e.ctrlKey || e.metaKey))) { e.preventDefault(); $("buscar").focus(); $("buscar").select(); } });
const oscuro = () => (document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";
const rotulo = () => $("tema").textContent = oscuro() ? "Claro" : "Oscuro";
$("tema").addEventListener("click", () => mueve(() => { const t = oscuro() ? "light" : "dark"; document.documentElement.dataset.theme = t; try { localStorage.setItem("manual-tema", t); } catch (e) {} rotulo(); }));
rotulo(); addEventListener("hashchange", ir); ir();
