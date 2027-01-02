/* «Revisa mi caso»: lee los ficheros de texto de un caso y dice, antes de lanzarlo, lo que lo va a parar y lo que merece otra mirada.
   Aquí solo está la comprobación, sin nada de la página, para poder probarla fuera del navegador (pruebas/revisor/prueba.sh).
     revisaCaso({ruta: texto}, M) -> { avisos: [{nivel: "error"|"mira", fich, linea, que, arreglo, fallo}], zonas: [{nombre, modulo, regimen, modelo, contornos, campos}], hecho: [texto] }
   Regla: «error» solo si OpenFOAM se para seguro. Ante la duda (un #include que no está, un módulo propio…), callar. */
const revisaCaso = (() => {
  "use strict";
  /* ---- lector de diccionarios */
  class Dic {
    constructor(padre, clave) { this.e = []; this.padre = padre; this.clave = clave || ""; this.funs = []; this.incompleto = false; this.restricciones = false; this.orden = 0; }
    pon(k, v, l, f) { const i = this.e.findIndex(x => x.k === k); if (i >= 0) { const a = this.e[i]; if (a.v instanceof Dic && v instanceof Dic) { a.v.junta(v); a.dos = true; return; } this.e.splice(i, 1, { k, v, l, f, dos: a.v instanceof Dic || v instanceof Dic }); } else this.e.push({ k, v, l, f }); }
    junta(d) { for (const x of d.e) this.pon(x.k, x.v, x.l, x.f); this.funs.push(...d.funs); this.incompleto ||= d.incompleto; this.restricciones ||= d.restricciones; }
    busca(k, soloExacto) { const x = this.e.find(y => y.k === k); if (x || soloExacto) return x; for (let i = this.e.length - 1; i >= 0; i--) if (this.e[i].k[0] === '"' && casa(this.e[i].k, k)) return this.e[i]; }
    da(k) { const x = this.busca(k); return x && x.v; }
    sub(k) { const v = this.da(k); return v instanceof Dic ? v : null; }
    tx(k) { const v = this.da(k); return typeof v === "string" ? resuelve(v, this) : undefined; }
    get todoIncompleto() { return this.incompleto || (this.padre ? this.padre.todoIncompleto : false); }
  }
  const casa = (re, n) => { try { return new RegExp("^(?:" + re.replace(/^"|"$/g, "") + ")$").test(n); } catch (e) { return false; } };
  function alcanza(d, ruta) {                              // $x, $!a/b, $../x, $:a.b
    let n = d, r = ruta; if (/^[!:]/.test(r)) { while (n.padre) n = n.padre; r = r.slice(1); } else { let sube = false; while (r.startsWith("../")) { n = n && n.padre; r = r.slice(3); sube = true; } if (!sube && !/[/.]/.test(r)) { for (; n; n = n.padre) { const x = n.busca(r); if (x) return { v: x.v, en: n }; } return null; } }
    const ps = r.split(/[/.]/); for (let i = 0; n && i < ps.length; i++) { const x = n.busca && n.busca(ps[i]); if (!x) return null; if (i === ps.length - 1) return { v: x.v, en: n }; n = x.v instanceof Dic ? x.v : null; } return null;
  }
  const VAR = /\$(?:<[^>]*>)?(?:\{([^}]+)\}|([!:]?(?:\.\.\/)*\w[\w/]*))/g;
  function resuelve(t, d, n = 0) { return n > 8 || t.includes("#{") ? t : t.replace(VAR, (m, a, b) => { const x = alcanza(d, a || b); return x && typeof x.v === "string" ? resuelve(x.v, x.en, n + 1) : m; }); }

  function lee(ruta, cx, padre, hondo = 0) {               // un fichero; cx = { F, pon(aviso) }
    const s = cx.F[ruta], raiz = new Dic(null, ""); raiz.padre = padre || null; raiz.ruta = ruta; let i = 0;
    const lineas = []; for (let j = s.indexOf("\n"); j >= 0; j = s.indexOf("\n", j + 1)) lineas.push(j);
    const ln = p => { let a = 0, b = lineas.length; while (a < b) { const m = (a + b) >> 1; if (lineas[m] < p) a = m + 1; else b = m; } return a + 1; };
    const mal = (p, que, arreglo, fallo) => { if (!raiz.mal) { raiz.mal = true; raiz.incompleto = true; cx.pon({ nivel: "error", fich: ruta, linea: ln(p), que, arreglo, fallo }); } };
    const blanco = () => { for (;;) { while (i < s.length && /\s/.test(s[i])) i++; if (s.startsWith("//", i)) { const j = s.indexOf("\n", i); i = j < 0 ? s.length : j + 1; } else if (s.startsWith("/*", i)) { const j = s.indexOf("*/", i); i = j < 0 ? s.length : j + 2; } else return; } };
    const cadena = () => { let j = i + 1; while (j < s.length && s[j] !== '"') { if (s[j] === "\\") j++; j++; } const r = s.slice(i, j + 1); i = j + 1; return r; };
    const verbo = () => { const j = s.indexOf("#}", i); const r = s.slice(i, j < 0 ? s.length : j + 2); i = j < 0 ? s.length : j + 2; return r; };
    function palabra() { let n = 0, j = i; for (; j < s.length; j++) { const c = s[j]; if (/[\s;{}"]/.test(c) || s.startsWith("//", j)) break; if (c === "(") n++; else if (c === ")") { if (!n) break; n--; } } const r = s.slice(i, j); i = j; return r; }
    function valor() {                                     // hasta el ; de este nivel. Devuelve el texto sin comentarios
      let r = "", n = 0, ini = i, salto = -1;
      while (i < s.length) {
        if (s.startsWith("//", i)) { const j = s.indexOf("\n", i); i = j < 0 ? s.length : j; continue; } if (s.startsWith("/*", i)) { const j = s.indexOf("*/", i); i = j < 0 ? s.length : j + 2; r += " "; continue; }
        const c = s[i];
        if (c === '"') { r += cadena(); continue; } if (s.startsWith("#{", i)) { r += verbo(); continue; }
        if (c === ";" && !n) { i++; return { t: r.trim(), fin: true, salto }; }
        if (c === "(" || c === "{" || c === "[") n++; else if (c === ")" || c === "}" || c === "]") { if (!n) return { t: r.trim(), fin: false, salto }; n--; }
        if (c === "\n" && !n && r.trim() && salto < 0) { const q = /^\s*(?:\/\/[^\n]*\n\s*)*([A-Za-z]\w*)(?:[ \t]+[^\s;]|\s*\{)/.exec(s.slice(i, i + 400)); if (q && !/#(calc|codeStream)|List<|^\(/.test(r)) salto = i; }
        r += c; i++;
      }
      return { t: r.trim(), fin: false, salto };
    }
    function cuerpo(d, dentro) {
      for (;;) {
        blanco(); if (i >= s.length) { if (dentro) mal(s.length - 1, `Falta una llave «}»: el bloque ${d.clave} no se cierra.`, "Cuenta las llaves de ese bloque hacia atrás. Si solo falta la última del fichero, OpenFOAM la perdona."); return; }
        const p = i, c = s[i];
        if (c === "}") { i++; if (dentro) return; raiz.incompleto = true; cx.pon({ nivel: "mira", fich: ruta, linea: ln(p), que: "Sobra una llave «}». OpenFOAM deja de leer ahí: lo que va detrás no cuenta.", arreglo: "Quítala, o mira si antes falta una «{».", fallo: undefined }); return; }
        if (c === ";") { i++; continue; }
        if (c === "#") {
          const q = /^#\w*/.exec(s.slice(i, i + 40))[0]; i += q.length;
          if (/^#include(Etc|IfPresent)?$/.test(q)) { while (/[ \t]/.test(s[i])) i++; const a = (s[i] === '"' ? cadena() : palabra()).replace(/"/g, ""); incluye(q, a, d, p); }
          else if (q === "#includeFunc") { let n = 0, j = i; for (; j < s.length; j++) { if (s[j] === "(") n++; else if (s[j] === ")") n--; else if (/[;}]/.test(s[j]) && !n) break; else if (s[j] === "\n" && !n && !/^\s*\(/.test(s.slice(j, j + 200))) break; } d.funs.push({ t: s.slice(i, j).replace(/\/\/[^\n]*/g, "").trim(), l: ln(p), f: ruta }); i = j; }
          else if (/^#(if|ifeq|else|endif|remove|inputMode|inputSyntax|default|neg|calc)/.test(q)) { d.incompleto = true; const j = s.indexOf("\n", i); i = j < 0 ? s.length : j + 1; }
          else if (!q.slice(1) && s[i] === "{") { verbo(); } else { d.incompleto = true; const j = s.indexOf("\n", i); i = j < 0 ? s.length : j + 1; }
          continue;
        }
        if (c === "$") { const v = valor(), x = alcanza(d, v.t.replace(/^\$\{?|\}$/g, "")); if (x && x.v instanceof Dic) d.junta(x.v); else d.incompleto = true; if (!v.fin && s[i] !== "}") return; continue; }
        if (c === "(" || /[\d\-[]/.test(c) && !dentro) { const v = valor(); d.pon("", v.t, ln(p), ruta); if (!v.fin && i < s.length && s[i] !== "}") i++; continue; }
        const k = c === '"' ? cadena() : palabra(); if (!k) { i++; d.incompleto = true; continue; }
        blanco();
        if (s[i] === "{") { i++; const h = new Dic(d, k); d.pon(k, h, ln(p), ruta); const g = d.busca(k, true).v; cuerpo(h, true); if (g !== h && g instanceof Dic) g.junta(h); if (raiz.mal) return; continue; }
        const v = valor();
        if (v.salto >= 0) { mal(v.salto - 1, `Falta un «;» al final de la línea: ${(k + " " + v.t.split("\n")[0]).trim().slice(0, 60)}`, "Ponlo. OpenFOAM ha juntado esa línea con la siguiente.", "falta-punto-y-coma"); return; }
        if (!v.fin) { mal(i, `Falta un «;» detrás de: ${(k + " " + v.t).trim().slice(0, 60)}`, "Cada entrada acaba en «;».", "falta-punto-y-coma"); return; }
        d.pon(k, v.t, ln(p), ruta);
      }
    }
    function incluye(q, a, d, p) {
      if (q === "#includeEtc") { if (/setConstraintTypes/.test(a)) d.restricciones = true; else d.incompleto = true; return; }
      let r = a.replace(/^\$\{?FOAM_CASE\}?\//, "//"); r = r.startsWith("//") ? r.slice(2) : (ruta.includes("/") ? ruta.slice(0, ruta.lastIndexOf("/") + 1) : "") + r;
      const ps = []; let fuera = r.includes("$") || r.startsWith("/"); for (const x of r.split("/")) if (x === "..") { if (!ps.length) fuera = true; ps.pop(); } else if (x !== ".") ps.push(x); r = ps.join("/");
      if (!fuera && cx.F[r] !== undefined && hondo < 6) { const h = lee(r, cx, d, hondo + 1); h.padre = null; for (const x of h.e) if (x.v instanceof Dic) x.v.padre = d; d.junta(h); return; }
      if (q === "#includeIfPresent" || fuera || (cx.F.Allrun || "").includes(r.split("/").pop()) || /chemkin/.test(cx.F.Allrun || "") || cx.grandes.has(r)) { d.incompleto = q === "#include"; return; }
      d.incompleto = true; cx.pon({ nivel: "error", fich: ruta, linea: ln(p), que: `Incluye un fichero que no está en el caso: ${r}`, arreglo: "Cópialo, o corrige la ruta. Lo más seguro es escribirla desde la raíz: `#include \"$FOAM_CASE/constant/caseVars\"`." });
    }
    cuerpo(raiz, false); raiz.ln = ln; raiz.s = s; return raiz;
  }

  /* ---- lo que se sabe de OpenFOAM 11 */
  const RESTR = new Set("empty wedge symmetry symmetryPlane cyclic cyclicSlip nonConformalCyclic nonConformalError processor processorCyclic nonConformalProcessorCyclic internal".split(" "));
  const CIN = "[0 2 -2 0 0 0 0]", PA = "[1 -1 -2 0 0 0 0]";
  const DIM = { U: "[0 1 -1 0 0 0 0]", k: CIN, omega: "[0 0 -1 0 0 0 0]", epsilon: "[0 2 -3 0 0 0 0]", nut: "[0 2 -1 0 0 0 0]", nuTilda: "[0 2 -1 0 0 0 0]", T: "[0 0 0 1 0 0 0]", alphat: "[1 -1 -1 0 0 0 0]", R: CIN };
  const INC = ["incompressibleFluid"], GAS = ["fluid", "isothermalFluid", "multicomponentFluid"], PARED_K = /^(compressible::)?(nut\w*|kqR|kLowRe|epsilon|omega|alphat\w*|f|v2)WallFunction$/;
  const VIEJOS = { simpleFoam: "incompressibleFluid", pisoFoam: "incompressibleFluid", pimpleFoam: "incompressibleFluid", buoyantFoam: "fluid", buoyantSimpleFoam: "fluid", buoyantPimpleFoam: "fluid", rhoSimpleFoam: "fluid", rhoPimpleFoam: "fluid", interFoam: "incompressibleVoF", reactingFoam: "multicomponentFluid", rhoCentralFoam: "shockFluid", multiphaseEulerFoam: "multiphaseEuler" };
  const DISTANCIA = /^(kOmegaSST|SpalartAllmaras|LRR|SSG|LamBremhorst|LienLeschziner)/, LINEALES = /^(kOmega|kEpsilon|realizableKE|RNGkEpsilon|buoyantKEpsilon|SpalartAllmaras|kkLOmega|LaunderSharmaKE|LamBremhorstKE|WALE|Smagorinsky|kEqn|dynamicKEqn|dynamicLagrangian|qZeta|v2f|Stokes)/;
  const dims = t => { const m = /\[([^\]]*)\]/.exec(t || ""); if (!m || !/^[\d\s.+-]+$/.test(m[1])) return null; const v = m[1].trim().split(/\s+/).map(Number); while (v.length < 7) v.push(0); return v.slice(0, 7).join(" "); };
  const uni = t => { const m = /^(?:uniform\s+|constant\s+)?([-+\d.eE]+)$/.exec((t || "").trim()); return m && isFinite(+m[1]) ? +m[1] : null; };
  const vec = t => { const m = /^(?:uniform\s+|constant\s+)?\(\s*([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s*\)$/.exec((t || "").trim()); return m ? m.slice(1).map(Number) : null; };
  const lista = t => { const m = /^\(([\s\S]*)\)$/.exec((t || "").trim()); return m ? m[1].trim().split(/\s+/).filter(Boolean) : null; };
  const parecida = (mal, xs) => { const d = (a, b) => { let f = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const g = [i]; for (let j = 1; j <= b.length; j++) g[j] = Math.min(f[j] + 1, g[j - 1] + 1, f[j - 1] + (a[i - 1].toLowerCase() === b[j - 1].toLowerCase() ? (a[i - 1] === b[j - 1] ? 0 : .3) : 1)); f = g; } return f[b.length]; };
    const r = [...xs].map(x => [d(mal, x), x]).sort((a, b) => a[0] - b[0])[0]; return r && r[0] <= Math.max(1, mal.length / 4) ? r[1] : ""; };
  const quiza = (mal, xs) => { const q = parecida(mal, xs); return q && q !== mal ? ` ¿Querías decir \`${q}\`?` : ""; };

  return function (F, M, grandes = []) {
    const avisos = [], zonas = [], hecho = new Set(), cx = { F, grandes: new Set(grandes), pon: a => { if (!avisos.some(b => b.fich === a.fich && b.linea === a.linea && b.que === a.que)) avisos.push(a); } };
    const err = (fich, linea, que, arreglo, fallo) => cx.pon({ nivel: "error", fich, linea, que, arreglo, fallo }), mira = (fich, linea, que, arreglo, fallo) => cx.pon({ nivel: "mira", fich, linea, que, arreglo, fallo });
    const leidos = {}, D = r => r in leidos ? leidos[r] : leidos[r] = F[r] === undefined ? null : binario(r) ? (saltados.add(r), null) : lee(r, cx);
    const binario = r => /^[\s\S]{0,1500}?FoamFile\s*\{[^}]*\bformat\s+binary\s*;/.test(F[r].slice(0, 2500)) && /List<\w+>\s*\d+\s*\((?![\s(\d-])/.test(F[r]), saltados = new Set(grandes.filter(r => /\/(U|p|p_rgh|T|k|omega|epsilon|nut)$/.test(r) && !r.startsWith("processor")));
    const acaba = () => ({ avisos: avisos.sort((a, b) => (a.nivel > b.nivel) - (a.nivel < b.nivel)), zonas, hecho: [...hecho], saltados: [...saltados].filter(r => !ini || r.startsWith(ini + "/")) });
    let ini;
    const C = D("system/controlDict");
    if (!C) { err("system/controlDict", 0, "Falta system/controlDict.", "Elige la carpeta del caso, la que tiene dentro `0`, `constant` y `system`. Si es esa, copia el fichero de una plantilla.", "falta-controldict"); return acaba(); }

    /* cabeceras: OpenFOAM no lee un fichero sin ella, ni uno que acabe en un comentario sin salto de línea */
    const tiempos = [...new Set(Object.keys(F).concat(grandes).map(r => r.split("/")[0]).filter(x => /^\d+(\.\d+)?$/.test(x)))].sort((a, b) => a - b);
    const completo = x => Object.keys(F).concat(grandes).some(r => r.startsWith(x + "/") && /\/(U|D|pointDisplacement)(\.\w+)?(\.orig)?$/.test(r)), repartido = grandes.some(r => r.startsWith("processor")) || tiempos.some(x => x !== "0");   // los casos en paralelo guardan los campos en processorN
    ini = tiempos.includes("0") ? "0" : F && Object.keys(F).some(r => r.startsWith("0.orig/")) ? "0.orig" : tiempos.find(completo);
    const principales = Object.keys(F).filter(r => /^system\/(\w+\/)?(controlDict|fvSchemes|fvSolution|blockMeshDict|decomposeParDict|topoSetDict|snappyHexMeshDict|fvConstraints)$/.test(r) || /^constant\/(\w+\/)?(physicalProperties|momentumTransport|transportProperties|turbulenceProperties|g|pRef|fvModels|radiationProperties|MRFProperties|dynamicMeshDict|phaseProperties)$/.test(r) || ini && r.startsWith(ini + "/") && /\/(U|p|p_rgh|k|omega|epsilon|nut|nuTilda|T|alphat)$/.test(r));
    for (const r of principales) {
      const s = F[r], t = s.replace(/^\uFEFF/, ""), x = /^(?:\s|\/\/[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)*/.exec(t)[0].length;
      if (!/^FoamFile\b/.test(t.slice(x))) err(r, 1, `A ${r} le falta la cabecera \`FoamFile\`, o no es lo primero del fichero.`, `Pon al principio: \`FoamFile { format ascii; class ${/^0/.test(r) ? (r.endsWith("/U") ? "volVectorField" : "volScalarField") : "dictionary"}; object ${r.split("/").pop()}; }\``, "fichero-sin-cabecera");
      if (!/controlDict$/.test(r) && /(^|\n)[^\n"]*\/\/[^\n]*$/.test(s)) err(r, s.split("\n").length, `${r} acaba en un comentario sin salto de línea detrás.`, "Añade una línea vacía al final: sin ella OpenFOAM 11 no puede leer el fichero.");
      D(r);
    }
    hecho.add("Cabeceras, llaves y puntos y coma");

    /* ---- controlDict */
    const app = C.tx("application"), sol = C.tx("solver"), propio = !!C.da("libs"), MOD = (M.catalogos.modulos || { fichas: [] }).fichas.map(f => f.id), lc = k => (C.busca(k) || {}).l, cd = "system/controlDict";
    let regs = []; const rs = C.sub("regionSolvers"); if (rs) regs = rs.e.filter(x => typeof x.v === "string").map(x => [x.k, x.v, x.l]);
    if (!sol && !regs.length && app && VIEJOS[app]) mira(cd, lc("application"), `\`${app}\` es de versiones anteriores.`, `En OpenFOAM 11 se lanza \`foamRun\` con el módulo \`${VIEJOS[app]}\`: pon \`application foamRun;\` y \`solver ${VIEJOS[app]};\`.`);
    for (const [q, m, l] of regs.length ? regs : sol ? [["", sol, lc("solver")]] : []) if (!propio && !MOD.includes(m) && !/^(XiFluid|twoPhase\w*|compressible\w*|incompressible\w*)$/.test(m) | (!MOD.includes(m) && !!parecida(m, MOD))) err(cd, l, `No existe el módulo \`${m}\`.`, `Elige uno de los de OpenFOAM 11.${quiza(m, MOD)}`, "modulo-mal-escrito");
    const n = k => uni(C.tx(k)), dt = n("deltaT"), fin = n("endTime"), cada = n("writeInterval"), wc = C.tx("writeControl");
    for (const k of ["deltaT", "endTime", "startTime", "writeInterval"]) { const v = C.tx(k); if (v && !/[$#]/.test(v) && n(k) === null) err(cd, lc(k), `\`${k}\` no es un número: ${v}`, "Los decimales van con punto: `0.5`. Con coma, OpenFOAM no avisa y el tiempo puede no avanzar.", "token-inesperado"); }
    if (!C.todoIncompleto) {
      for (const k of ["deltaT", "endTime"]) if (C.da(k) === undefined && !(k === "endTime" && /^(writeNow|noWriteNow|nextWrite)$/.test(C.tx("stopAt") || ""))) err(cd, 0, `Falta \`${k}\` en controlDict.`, k === "deltaT" ? "Es el paso de tiempo. En un estacionario se pone 1 y cuenta iteraciones." : "Es el instante, o la iteración, en que se acaba.");
      const ini0 = n("startTime") || 0; if (dt && fin !== null && cada && C.tx("stopAt") !== "nextWrite") { const w = /^(timeStep|adjustableRunTime|runTime)$/.test(wc || "timeStep") ? cada * ((wc || "timeStep") === "timeStep" ? dt : 1) : 0; if (fin > ini0 && w > (fin - ini0) * 1.0001) mira(cd, lc("writeInterval"), "No se va a guardar ningún resultado: el primero tocaría después de `endTime`.", `Baja \`writeInterval\`. Ahora guarda cada ${+w.toPrecision(4)} y el cálculo dura ${+(fin - ini0).toPrecision(4)}.`); }
      if (fin !== null && /^startTime$/.test(C.tx("startFrom") || "") && fin <= ini0 && fin > 0) mira(cd, lc("endTime"), "`endTime` no es mayor que `startTime`: el cálculo acabará sin hacer nada.", "Sube `endTime`.");
    }
    if (tiempos.some(t => +t > 0) && C.tx("startFrom") === "latestTime") mira(cd, lc("startFrom"), `El caso ya tiene resultados y va a seguir desde ${tiempos[tiempos.length - 1]}, no desde \`0\`.`, "Si querías empezar de cero, borra esas carpetas o pon `startFrom startTime;`. Lo que cambies en `0/` no hará nada mientras sigan ahí.");
    hecho.add("Tiempos y guardado de controlDict");
    if (C.tx("application") === "foamMultiRun" && !regs.length) return acaba();

    /* ---- cada región */
    for (const [reg, modulo] of regs.length ? regs : [["", sol || VIEJOS[app] || ""]]) region(reg, modulo);

    function region(reg, modulo) {
      const ra = (c, f) => c + "/" + (reg ? reg + "/" : "") + f, hay = r => F[r] !== undefined || cx.grandes.has(r), inc = INC.includes(modulo), gas = GAS.includes(modulo), hondo = inc || gas;
      const z = { nombre: reg, modulo, contornos: [], campos: [], tipos: {} }; zonas.push(z);
      const S = D(ra("system", "fvSchemes")), L = D(ra("system", "fvSolution"));
      if (modulo && !S && !hay(ra("system", "fvSchemes")) && !/^(functions|movingMesh)$/.test(modulo)) err(ra("system", "fvSchemes"), 0, `Falta ${ra("system", "fvSchemes")}.`, "Cópialo de una plantilla con el mismo módulo.", "campo-que-falta");
      if (modulo && !L && !hay(ra("system", "fvSolution")) && !/^(functions|movingMesh)$/.test(modulo)) err(ra("system", "fvSolution"), 0, `Falta ${ra("system", "fvSolution")}.`, "Cópialo de una plantilla con el mismo módulo.", "campo-que-falta");

      /* turbulencia */
      const rmt = [ra("constant", "momentumTransport"), ra("constant", "turbulenceProperties")].find(hay), T = rmt && D(rmt); let modelo = "", exige = [], clase = "";
      if (hondo && !rmt) err(ra("constant", "momentumTransport"), 0, `Falta ${ra("constant", "momentumTransport")}, el fichero que elige la turbulencia.`, "Para flujo laminar basta con `simulationType laminar;`.", "campo-que-falta");
      if (T) {
        clase = T.tx("simulationType") || ""; const s = T.sub(clase); modelo = clase === "laminar" ? (s && (s.tx("model") || s.tx("laminarModel")) || "laminar") : s ? s.tx("model") || s.tx(clase + "Model") || "" : "";
        const TU = (M.catalogos.turbulencia || { fichas: [] }).fichas, f = TU.find(x => x.id === modelo);
        if (clase && !/^(laminar|RAS|LES)$/.test(clase) && !clase.includes("$") && !propio && /^(ras|les|Laminar|RANS)$/i.test(clase)) err(rmt, T.busca("simulationType").l, `\`simulationType ${clase}\` no existe.`, "Los tres valores son `laminar`, `RAS` y `LES`.");
        else if (hondo && /^(RAS|LES)$/.test(clase) && !s && !T.todoIncompleto) err(rmt, 0, `Falta el bloque \`${clase} { … }\` con el modelo.`, `Por ejemplo: \`${clase} { model ${clase === "RAS" ? "kOmegaSST" : "WALE"}; turbulence on; }\``);
        else if (f) exige = f.configurar.filter(k => /^0\//.test(k.titulo)).map(k => k.titulo.split(" ")[0].slice(2));
        else if (hondo && /^(RAS|LES)$/.test(clase) && modelo && !modelo.includes("$") && !propio) { const q = quiza(modelo, TU.map(x => x.id)); if (q) err(rmt, 0, `No existe el modelo de turbulencia \`${modelo}\`.`, "Mayúsculas y minúsculas cuentan." + q, "modelo-turbulencia-desconocido"); }
        if (/turbulenceProperties$/.test(rmt)) mira(rmt, 0, "`turbulenceProperties` es el nombre antiguo.", "OpenFOAM 11 todavía lo lee. El de ahora es `momentumTransport`.");
      }
      z.modelo = modelo; const turbulento = /^(RAS|LES)$/.test(clase) && modelo !== "";
      if (modelo === "laminar" || clase === "RAS" && T.sub("RAS") && /^(off|no|false)$/.test(T.sub("RAS").tx("turbulence") || "")) { if (clase === "RAS" && modelo !== "laminar") mira(rmt, 0, "`turbulence off`: el modelo está elegido, pero apagado.", "Ponlo en `on` si quieres que calcule la turbulencia."); }
      const rpf = [ra("constant", "physicalProperties"), ra("constant", "thermophysicalProperties"), ra("constant", "transportProperties")].find(hay), P = rpf && D(rpf);
      if (hondo && !rpf) err(ra("constant", "physicalProperties"), 0, `Falta ${ra("constant", "physicalProperties")}, con las propiedades del fluido.`, "Cópialo de una plantilla con el mismo módulo.", "campo-que-falta");
      if (inc && P && !P.todoIncompleto) { const v = P.tx("nu"), m = P.tx("viscosityModel"); if (P.sub("thermoType")) err(rpf, P.busca("thermoType").l, "Las propiedades son de un gas con temperatura, pero el módulo es `incompressibleFluid`.", "Aquí bastan `viscosityModel constant;` y `nu`. Si querías temperatura, el módulo es `fluid`.");
        else if (/^(constant|Newtonian)$/.test(m || "") && v === undefined) err(rpf, 0, `Falta \`nu\`, la viscosidad cinemática, en ${rpf}.`, "En m²/s: el aire, 1,5e-5; el agua, 1e-6.", "clave-que-falta");
        const x = uni(v) ?? uni((v || "").replace(/^.*\]\s*/, "")); if (x !== null && x > 1e-2) mira(rpf, (P.busca("nu") || {}).l, `La viscosidad cinemática es muy alta: ${x} m²/s.`, "El aire tiene 1,5e-5 y el agua 1e-6. Comprueba que no es la dinámica, ni está en otras unidades."); }
      if (gas && P && !P.sub("thermoType") && !P.todoIncompleto) err(rpf, 0, `El módulo \`${modulo}\` necesita \`thermoType\` en ${rpf}.`, "Copia el fichero de una plantilla con temperatura. Solo `nu` vale para `incompressibleFluid`.");

      /* estacionario o transitorio */
      const ddt = S && S.sub("ddtSchemes"), esq = ddt ? ddt.tx("default") || "" : "", estac = esq === "steadyState", lts = /^localEuler/.test(esq); z.regimen = !esq ? "" : estac ? "estacionario" : lts ? "estacionario con paso local" : "transitorio";
      if (estac && dt !== null && dt !== 1 && hondo && !regs.length) mira(cd, lc("deltaT"), `Es un estacionario y \`deltaT\` vale ${dt}.`, "Lo normal es 1: así cada «instante» es una iteración, y `endTime` es cuántas hace.");

      /* campos de partida */
      const pre = ini && (reg ? ini + "/" + reg + "/" : ini + "/"), nombres = pre ? Object.keys(F).filter(r => r.startsWith(pre) && !r.slice(pre.length).includes("/") && !/\.(orig|gz)$|^\.|~$/.test(r.slice(pre.length))).map(r => r.slice(pre.length)) : [];
      const gr = pre ? [...cx.grandes].filter(r => r.startsWith(pre)).map(r => r.slice(pre.length)) : [], tiene = c => nombres.includes(c) || gr.includes(c);
      const flota = gas && (tiene("p_rgh") || Object.keys(F).includes(pre + "p_rgh.orig")), P0 = flota ? "p_rgh" : "p";
      if (!ini) { if (hondo && !repartido) err("0", 0, "No hay carpeta `0` con los campos de partida.", "Cópiala de una plantilla con el mismo módulo y el mismo modelo de turbulencia.", "campo-que-falta"); }
      else if (hondo) {
        const pide = [...new Set(["U", ...(gas && flota ? ["p", "p_rgh"] : ["p"]), ...(gas ? ["T"] : []), ...exige, ...(gas && turbulento && modulo !== "isothermalFluid" && !flota ? [] : [])])];
        for (const c of pide) if (!tiene(c)) { const o = F[pre + c + ".orig"] !== undefined; (o ? mira : err)(pre + c, 0, o ? `\`${c}\` solo está como \`${c}.orig\`.` : `Falta el campo \`${pre + c}\`${exige.includes(c) ? `, que pide el modelo ${modelo}` : ""}.`, o ? `Antes de calcular hay que copiarlo: lo hacen \`setFields\`, o \`cp ${pre}${c}.orig ${pre}${c}\`.` : "Cópialo de una plantilla con el mismo modelo y pon tus contornos.", "campo-que-falta"); }
        if (flota && !hay(ra("constant", "g"))) err(ra("constant", "g"), 0, `Hay \`p_rgh\`, así que cuenta la gravedad, y falta ${ra("constant", "g")}.`, "Créalo con `dimensions [0 1 -2 0 0 0 0];` y `value (0 -9.81 0);`, en la vertical de tu malla.", "campo-que-falta");
        if (modulo === "fluid" && !flota && !hay(ra("constant", "cloudProperties")) && hay(ra("constant", "g"))) mira(ra("constant", "g"), 0, "Hay `constant/g`, pero sin el campo `p_rgh` la gravedad no cuenta.", "Si quieres convección natural, añade `0/p_rgh`. Si no, sobra `g`.");
        hecho.add("Ficheros que pide el modelo de turbulencia");
      }
      if (ini === "0.orig") mira("0.orig", 0, "Los campos están en `0.orig`, y no hay carpeta `0`.", "Antes de calcular: `cp -r 0.orig 0`. Muchos `Allrun` ya lo hacen.", "restore0dir");

      /* contornos de la malla */
      const rb = [ra("constant", "polyMesh/boundary")].find(r => F[r] !== undefined), malla = []; let segura = true;
      if (rb) { const t = F[rb].replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ""), a = t.indexOf("(", t.indexOf("FoamFile") >= 0 ? t.indexOf("}") : 0), re = /([\w.\-:]+)\s*\{([^{}]*)\}/g; re.lastIndex = a; for (let m; m = re.exec(t);) { const g = /inGroups\s+(?:List<word>\s*)?(?:\d+\s*)?\(([^)]*)\)/.exec(m[2]); const ty = (/\btype\s+(\w+)/.exec(m[2]) || [])[1] || "patch"; malla.push({ n: m[1], tipo: ty, grupos: [...(g ? g[1].trim().split(/\s+/) : []), ty], caras: +(/nFaces\s+(\d+)/.exec(m[2]) || [0, -1])[1] }); } }
      else if (!reg && F["system/blockMeshDict"] !== undefined) {
        const B = D("system/blockMeshDict"), b = B && B.tx("boundary"); segura = !Object.keys(F).some(r => /^system\/(snappyHexMeshDict|extrudeMeshDict|createPatchDict|createBafflesDict|mirrorMeshDict|createNonConformalCouplesDict|mergeMeshes\w*)/.test(r)) && !/(snappyHexMesh|createPatch|createBaffles|extrudeMesh|mergeMeshes|stitchMesh|subsetMesh|createNonConformalCouples|mirrorMesh|splitMeshRegions|changeDictionary|foamDictionary|polyMesh\/boundary)/.test(F.Allrun || "");
        if (b && !b.includes("#") && !b.includes("$") && !B.todoIncompleto) { const re = /([\w.\-:]+)\s*\{/g; for (let m; m = re.exec(b);) { let k = re.lastIndex, q = 1; while (k < b.length && q) { if (b[k] === "{") q++; else if (b[k] === "}") q--; k++; } const x = b.slice(re.lastIndex, k - 1); re.lastIndex = k; const ty = (/\btype\s+(\w+)/.exec(x) || [])[1] || "patch"; malla.push({ n: m[1], tipo: ty, grupos: [ty, ...(/inGroups\s+\(([^)]*)\)/.exec(x) || ["", ""])[1].trim().split(/\s+/).filter(Boolean)], caras: -1 }); } } else segura = false;
        const df = B && B.sub("defaultPatch"); if (df && df.tx("name") && !malla.some(p => p.n === df.tx("name"))) malla.push({ n: df.tx("name"), tipo: df.tx("type") || "empty", grupos: [df.tx("type") || "empty"], caras: -1 });
        if (B && !B.todoIncompleto) { const e = B.tx("convertToMeters") ?? B.tx("scale"), x = e === undefined ? 1 : uni(e), v = (B.tx("vertices") || "").match(/\(\s*[-\d.eE+]+\s+[-\d.eE+]+\s+[-\d.eE+]+\s*\)/g); if (x && v && v.length > 7) { const c = v.map(q => vec(q.replace(/^\(\s*/, "(").replace(/\s*\)$/, ")"))).filter(Boolean), lado = Math.max(...[0, 1, 2].map(q => Math.max(...c.map(w => w[q])) - Math.min(...c.map(w => w[q])))) * x; if (x === 1 && lado >= 200 && c.every(w => w.every(u => Number.isInteger(u)))) mira("system/blockMeshDict", (B.busca("convertToMeters") || {}).l, `La malla mide ${lado} m. ¿Estaban los vértices en milímetros?`, "Si es así, pon `convertToMeters 0.001;`."); } }
      } else segura = false;
      z.tabla = {}; z.contornos = malla; z.sinMallar = !rb; const nm = malla.map(p => p.n);
      for (const p of malla) if (p.caras === 0 && !RESTR.has(p.tipo)) mira(rb, 0, `El contorno \`${p.n}\` no tiene ninguna cara.`, "La malla no lo ha creado como esperabas. Mira cómo se define.");
      const entrada = (B, p) => B.busca(p.n, true) || [...B.e].reverse().find(x => x.k[0] !== '"' && x.v instanceof Dic && p.grupos.includes(x.k)) || (p.tipo === "empty" ? undefined : B.busca(p.n));   // igual que GeometricBoundaryField::readField: las expresiones no tocan los empty
      const usa = c => /^(U|p|p_rgh|T|nut|alphat|qr|G|IDefault)(\.\w+)?$/.test(c) || exige.includes(c) || !hondo && /^(k|omega|epsilon|alpha)(\.\w+)?$/.test(c), campos = {}, VAL = new Set((M.validos || {}).contornos || []);
      const sobran = {}, faltan = {}, nopared = {}, quieta = {}, ORD = "U p p_rgh T k omega epsilon nuTilda nut alphat".split(" "), lugar = c => (ORD.indexOf(c) + 99) % 99 + (ORD.includes(c) ? 0 : 50), y = xs => xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " y " + xs[xs.length - 1];
      nombres.sort((a, b) => lugar(a) - lugar(b) || a.localeCompare(b));
      for (const c of nombres) {
        const r = pre + c, d = D(r), cl = d && d.sub("FoamFile") && d.sub("FoamFile").tx("class"); if (!d || !usa(c) || !/^vol\w+Field$/.test(cl || "volScalarField")) continue;
        const B = d.sub("boundaryField"); if (!B) { if (!d.todoIncompleto) err(r, 0, `A ${r} le falta el bloque \`boundaryField\`.`, "Cópialo de una plantilla y pon tus contornos."); continue; }
        z.campos.push(c); const f = campos[c] = { d, B, r, por: {} }, sabe = !B.todoIncompleto;
        if (c === "U" && cl === "volScalarField" || /^(p|k|omega|epsilon|nut|T|p_rgh)$/.test(c) && cl === "volVectorField") err(r, 0, `La cabecera de ${r} dice \`class ${cl}\`.`, `Tiene que ser \`${c === "U" ? "volVectorField" : "volScalarField"}\`.`);
        const dm = dims(d.tx("dimensions")), es = c === "p" ? (inc ? CIN : gas ? PA : null) : c === "p_rgh" ? (gas ? PA : null) : hondo && !(inc && c === "T") ? DIM[c] : null;
        if (dm && es && dm !== dims(es)) err(r, d.busca("dimensions").l, `Las dimensiones de \`${c}\` no son las de este módulo.`, `Tienen que ser \`${es}\`.${c === "p" ? (inc ? " En incompresible, `p` es la presión dividida por la densidad: divide también los valores." : " En este módulo la presión va en Pa.") : ""}`, c === "p" && inc ? "presion-con-unidades-de-pa" : "dimensiones");
        for (const p of malla) {
          const x = entrada(B, p); let t = x && x.v instanceof Dic ? x.v.tx("type") : undefined;
          if (!x) { if (p.tipo === "empty" || B.restricciones && RESTR.has(p.tipo)) t = p.tipo; else if (sabe && segura) (faltan[p.n] ||= []).push([r, d.busca("boundaryField").l, quiza(p.n, B.e.filter(y => y.k[0] !== '"' && !nm.includes(y.k)).map(y => y.k)).replace("¿Querías decir", "¿Es el que has llamado")]); }
          (z.tabla[c] ||= {})[p.n] = !x && !t ? (sabe && segura ? "" : "no se sabe") : t || "sin type"; f.por[p.n] = { t: t || "", d: x && x.v instanceof Dic ? x.v : null, l: x && x.l };
          if (!x || !t || /[$#]/.test(t)) { if (x && x.v instanceof Dic && !x.v.todoIncompleto && x.v.da("type") === undefined) err(r, x.l, `En ${r}, el contorno \`${x.k}\` no tiene \`type\`.`, "Es lo primero que lleva cada contorno: dice cómo se comporta.", "clave-que-falta"); continue; }
          const pt = x.v.tx("patchType");
          if ((RESTR.has(p.tipo) || RESTR.has(t)) && t !== p.tipo && pt !== p.tipo && !(p.tipo === "processor") && !/^(cyclicSlip|fixedJump\w*|uniformJump\w*|fan\w*|porousBafflePressure|energyJump\w*|nonConformal\w*)$/.test(t) && segura) err(r, x.l, `\`${p.n}\` es \`${p.tipo}\` en la malla y \`${t}\` en ${r}.`, "Los tipos `empty`, `wedge`, `symmetry`, `symmetryPlane` y `cyclic` se ponen iguales en la malla y en todos los campos.", "tipo-parche-incoherente");
          else if (PARED_K.test(t) && p.tipo !== "wall" && !/^(kqR|kLowRe|compressible)/.test(t) && !["mappedWall"].includes(p.tipo) && segura) (nopared[p.n] ||= []).push([r, x.l, p.tipo]);
          else if (c === "U" && /^(noSlip|MRFnoSlip)$/.test(t) && p.tipo === "patch" && segura) quieta[p.n] = () => mira(rb || "system/blockMeshDict", 0, `\`${p.n}\` es una pared en \`U\`, pero en la malla es \`patch\`.`, "Ponlo como `type wall;`: si no, no cuenta para la distancia a la pared, ni para y+ ni para las fuerzas de pared.");
          if (VAL.size && !VAL.has(t) && !VAL.has("compressible::" + t) && !propio && !x.v.da("libs")) { const q = quiza(t, VAL); if (q) err(r, x.l, `No existe el tipo de contorno \`${t}\` (en \`${p.n}\`).`, "Mayúsculas y minúsculas cuentan." + q, "patchfield-desconocido"); }
          if (/^(fixedValue|calculated)$/.test(t) && x.v.da("value") === undefined && !x.v.todoIncompleto) err(r, x.l, `En ${r}, a \`${x.k}\` le falta \`value\`.`, t === "calculated" ? "Con `calculated` también es obligatorio: `value uniform 0;`." : "Es el valor que se impone: `value uniform …;`.", "falta-value");
          if (t === "externalTemperature" && x.v.da("qr") !== undefined && x.v.tx("qr") !== "none" && x.v.da("qrPrevious") === undefined) err(r, x.l, `\`${x.k}\` usa \`externalTemperature\` con \`qr\` y sin \`qrPrevious\`.`, "Añade `qrPrevious uniform 0;`: sin ella OpenFOAM 11 se cae en la primera iteración.", "externaltemperature-sin-qrprevious");
          const dd = x.v.tx("value"), v3 = c === "U" && dd && /^uniform\s/.test(dd) && !vec(dd) && /^uniform\s+(\([-+\d.eE\s]*\)|[-+\d.eE]+)$/.test(dd); if (v3) err(r, (x.v.busca("value") || x).l, `La velocidad de \`${x.k}\` no tiene tres componentes: ${dd}`, "Los vectores llevan tres números: `uniform (10 0 0)`.", "token-inesperado");
        }
        if (segura && malla.length && sabe) for (const x of B.e) if (x.v instanceof Dic && x.k[0] !== '"' && !malla.some(p => p.n === x.k || p.grupos.includes(x.k)) && !RESTR.has(x.k) && x.f === r && !/^(proc|nonCouple|nonConformal|default)/.test(x.k)) (sobran[x.k] ||= []).push([r, x.l]);
        for (const x of B.e) if (x.dos && x.f === r) mira(r, x.l, `\`${x.k}\` está dos veces en ${r}.`, "OpenFOAM junta los dos bloques y manda lo último. Deja solo uno.");
        /* valores con las unidades cambiadas */
        const v0 = uni(d.tx("internalField")), vs = [[v0, d.busca("internalField")], ...Object.values(f.por).filter(q => q.d).map(q => [uni(q.d.tx("value")), q])].filter(q => q[0] !== null);
        if (c === "T") { const q = vs.find(q => q[0] > -60 && q[0] < 130 && !(v0 > 130 && q[0] === 0)); if (q && gas && v0 !== null && v0 < 130 && v0 !== 0 && v0 !== 1) mira(r, (q[1] || {}).l, `Hay una temperatura de ${q[0]}. ¿Está en grados Celsius?`, "OpenFOAM trabaja en kelvin: suma 273,15."); }
        if (c === "p" && inc && vs.some(q => q[0] > 5e4)) mira(r, 0, "La presión parece la atmosférica, en Pa.", "En incompresible solo cuentan las diferencias y `p` va dividida por la densidad: pon 0 en la salida.", "presion-con-unidades-de-pa");
        if (gas && c === "p" && v0 !== null && v0 < 1000 && v0 >= 0 && !flota) mira(r, d.busca("internalField").l, `La presión de partida es ${v0} Pa: casi el vacío.`, "En este módulo la presión es absoluta: la atmosférica es 101325.");
        if (/^(omega|epsilon)$/.test(c) && exige.includes(c) && v0 === 0) err(r, d.busca("internalField").l, `\`${c}\` empieza en 0, y el modelo divide por ella.`, "Pon un valor de verdad, calculado con tu velocidad y tu tamaño.");
      }
      for (const [q, xs] of Object.entries(faltan)) err(xs[0][0], xs[0][1], `Falta el contorno \`${q}\` de la malla en ${y(xs.map(w => "`" + w[0] + "`"))}.`, `Añádelo.${(xs.find(w => w[2]) || ["", "", ""])[2]}`, "patchfield-falta-entrada");
      for (const [q, xs] of Object.entries(nopared)) err(xs[0][0], xs[0][1], `\`${q}\` lleva funciones de pared en ${y(xs.map(w => "`" + w[0] + "`"))}, pero en la malla es \`${xs[0][2]}\`.`, `Ponlo como \`type wall;\` en ${rb ? "`" + rb + "`" : "blockMeshDict, y vuelve a mallar"}.`, "funcion-pared-en-patch");
      const sob = {}; for (const [q, xs] of Object.entries(sobran)) { const k = y(xs.map(w => "`" + w[0] + "`")); (sob[k] ||= []).push([q, xs]); }   // un aviso por cada grupo de contornos que sobran en los mismos ficheros
      for (const [k, qs] of Object.entries(sob)) { const n1 = qs.slice(0, 6).map(q => "`" + q[0] + "`"), uno = qs.length === 1; mira(qs[0][1][0][0], qs[0][1][0][1], `${qs.length > 6 ? n1.join(", ") + ` y ${qs.length - 6} más` : y(n1)} no ${uno ? "es un contorno" : "son contornos"} de la malla, y ${uno ? "está" : "están"} en ${k}.`, `OpenFOAM no avisa: simplemente no ${uno ? "lo" : "los"} usa.${uno ? quiza(qs[0][0], nm) : ""}`); }
      for (const q in quieta) if (!nopared[q]) quieta[q]();
      if (segura && malla.length && z.campos.length) hecho.add("Cada contorno de la malla, en todos los campos");
      if (z.campos.length) hecho.add("Dimensiones y unidades");

      /* combinaciones de velocidad y presión */
      const U = campos.U, pr = campos[P0];
      if (hondo && U && pr && segura && malla.length && !U.B.todoIncompleto && !pr.B.todoIncompleto) {
        const fijaP = t => /^(fixedValue|uniformFixedValue|codedFixedValue|totalPressure|uniformTotalPressure|entrainmentPressure|prghPressure|prghTotalPressure|prghEntrainmentPressure|prghTotalHydrostaticPressure|prghUniformDensityHydrostaticPressure|fanPressure|syringePressure|plenumPressure|dynamicPressure|phaseHydrostaticPressure|inletOutlet|outletInlet|freestreamPressure|freestream|waveTransmissive|advective|mixed|codedMixed|fixedMean|mapped\w+|waveSurfacePressure|timeVaryingMappedFixedValue|uniformInletOutlet|supersonicFreestream|transonicEntrainmentPressure|PrghPressure|fixedFluxExtrapolatedPressure\w*|active\w+|external\w+|fixedValueInletOutlet|outletMapped\w+|interfaceCompression|directionMixed)$/.test(t), fijaU = t => /^(fixedValue|flowRateInletVelocity|flowRateOutletVelocity|surfaceNormalFixedValue|uniformFixedValue|codedFixedValue|turbulentInlet|noSlip|MRFnoSlip)$/.test(t);
        const todas = malla.map(p => pr.por[p.n].t), sabeP = todas.every((t, q) => t && !/[$#]/.test(t) && (VAL.has(t)));
        const blq = L && (L.sub("PIMPLE") || L.sub("SIMPLE") || L.sub("PISO"));
        if (inc && sabeP && !todas.some(fijaP) && blq && !blq.todoIncompleto && blq.da("pRefCell") === undefined && blq.da("pRefPoint") === undefined) err(ra("system", "fvSolution"), (L.busca(blq.clave) || {}).l, "Ningún contorno fija la presión y no hay presión de referencia.", `Pon \`pRefCell 0; pRefValue 0;\` en \`${blq.clave}\`, o fija \`p\` en la salida.`, "prefcell-falta");
        for (const p of malla) { const u = U.por[p.n], q = pr.por[p.n], v = u.d && vec(u.d.tx("value"));
          if (p.tipo === "patch" && u.t === "fixedValue" && v && v.some(Boolean) && q.t === "fixedValue") mira(pr.r, q.l, `\`${p.n}\` fija a la vez la velocidad y la presión.`, "Con las dos impuestas sobra un dato. En una entrada de velocidad, la presión va con `zeroGradient`. Solo una entrada supersónica fija las dos.");
          if (p.tipo === "patch" && u.t === "zeroGradient" && q.t === "zeroGradient") mira(pr.r, q.l, `\`${p.n}\` no fija ni la velocidad ni la presión.`, "El caudal queda sin decidir y suele divergir. En una salida, fija la presión."); }
        const bocas = malla.filter(p => p.tipo === "patch"); if (bocas.length && bocas.every(p => fijaU(U.por[p.n].t)) && bocas.some(p => !/noSlip|NoSlip/.test(U.por[p.n].t)) && bocas.every(p => { const v = U.por[p.n].d && vec(U.por[p.n].d.tx("value")); return !v || v.some(Boolean); }) && inc) mira(U.r, 0, "Todas las bocas tienen la velocidad impuesta.", "Si los caudales no suman cero exacto, no hay solución. Deja una salida con la presión fija.");
        hecho.add("Velocidad y presión en cada boca");
      }
      /* intensidad de la turbulencia */
      if (hondo && campos.k && campos.U) { const v = vec(campos.U.d.tx("internalField")), us = Object.values(campos.U.por).map(q => q.d && vec(q.d.tx("value"))).filter(Boolean).concat(v ? [v] : []).map(w => Math.hypot(...w)), um = Math.max(0, ...us), k0 = uni(campos.k.d.tx("internalField")); if (um > 0 && k0 > 0 && Math.sqrt(2 * k0 / 3) / um > .5) mira(campos.k.r, campos.k.d.busca("internalField").l, `\`k\` vale ${k0}: es una turbulencia del ${Math.round(100 * Math.sqrt(2 * k0 / 3) / um)} % de la velocidad.`, "Lo normal es entre el 1 y el 10 %. Cálculala con k = 1,5 · (I · U)²."); }

      /* esquemas */
      const tur = modelo === "qZeta" ? [] : exige.filter(c => /^(k|omega|epsilon|nuTilda)$/.test(c)), en = P && P.sub("thermoType") && /InternalEnergy/.test(P.sub("thermoType").tx("energy") || "") ? "e" : "h", energia = modulo === "fluid";
      if (S && hondo && !S.todoIncompleto) {
        const dv = S.sub("divSchemes"), rs = ra("system", "fvSchemes");
        for (const q of ["ddtSchemes", "gradSchemes", "divSchemes", "laplacianSchemes", "interpolationSchemes", "snGradSchemes"]) if (!S.sub(q) && /^(ddt|div|laplacian|grad)/.test(q)) err(rs, 0, `Falta el bloque \`${q}\` en fvSchemes.`, "Cópialo de una plantilla con el mismo módulo.", "esquema-que-falta");
        if (dv && !dv.todoIncompleto) {
          const def = dv.tx("default"), sin = !def || def === "none", term = ["div(phi,U)", ...tur.map(c => `div(phi,${c})`), ...(energia ? [`div(phi,${en})`, "div(phi,K)"] : [])];
          if (sin) for (const t of term) if (!dv.busca(t) && !(t === "div(phi,U)" && L && /^(no|off|false)$/.test(((L.sub("PIMPLE") || L.sub("SIMPLE") || new Dic()).tx("momentumPredictor")) || "") && false)) err(rs, S.busca("divSchemes").l, `En divSchemes falta \`${t}\`.`, `Añádelo, por ejemplo: \`${t} ${estac ? "bounded " : ""}Gauss ${t === "div(phi,U)" ? "linearUpwind grad(U)" : "upwind"};\`.`, "esquema-que-falta");
          for (const x of dv.e) if (typeof x.v === "string" && /^"?div\(phi,/.test(x.k)) { const b = /^bounded\b/.test(x.v); if (b && !estac && esq && !lts && x.k === "div(phi,U)") { mira(rs, x.l, "`div(phi,U)` lleva `bounded` en un transitorio.", "Es para estacionarios. En transitorio quítalo: `Gauss …` a secas."); break; } if (b && lts) { mira(rs, x.l, "`bounded` en los términos de convección con paso local.", "Con `localEuler` va sin `bounded`."); break; } if (!b && estac && !/,K\)|,\(?p|,Yi_h/.test(x.k) && /^Gauss/.test(x.v)) { mira(rs, x.l, `\`${x.k.replace(/"/g, "")}\` no lleva \`bounded\`, y el caso es estacionario.`, "`bounded Gauss …` hace la convergencia más estable mientras la masa todavía no cuadra."); break; } }
        }
        if (DISTANCIA.test(modelo) && !S.sub("wallDist")) err(rs, 0, `El modelo ${modelo} usa la distancia a la pared, y falta \`wallDist\`.`, "Añade al final de fvSchemes: `wallDist { method meshWave; }`.", "clave-que-falta");
        hecho.add("Esquemas que pide este módulo");
      }

      /* solvers */
      if (L && hondo && !L.todoIncompleto) {
        const sv = L.sub("solvers"), rl = ra("system", "fvSolution"), bl = L.sub("PIMPLE") || (estac && L.sub("SIMPLE")), mp = bl ? bl.tx("momentumPredictor") : "", sinU = /^(no|off|false)$/.test(mp || "");
        if (!sv) err(rl, 0, "Falta el bloque `solvers` en fvSolution.", "Cópialo de una plantilla con el mismo módulo.", "solver-que-falta");
        else if (!sv.todoIncompleto) {
          const vars = [!ini && sv.busca("p_rgh", true) ? "p_rgh" : P0, ...(sinU ? [] : ["U"]), ...tur, ...(energia ? [en] : [])], congelado = bl && /^(no|off|false)$/.test(bl.tx("flow") || "") || L.sub("PIMPLE") && /^(yes|on|true)$/.test(L.sub("PIMPLE").tx("frozenFlow") || "");
          if (!congelado) for (const v of vars) { const x = sv.busca(v), y = sv.busca(v + "Final");
            if (!x && (estac || bl && uni(bl.tx("nOuterCorrectors")) > 1 || v === P0)) err(rl, L.busca("solvers").l, `En solvers falta \`${v}\`.`, "Añádelo, o cópialo de una plantilla.", "solver-que-falta");
            else if (!y && !estac && esq) err(rl, L.busca("solvers").l, `En solvers falta \`${v}Final\`: el caso es ${lts ? "de paso local" : "transitorio"}.`, x ? (x.k === v ? `Añade \`${v}Final { $${v}; relTol 0; }\`.` : `Añade \`${v}Final\` con los mismos datos que \`${v}\` y \`relTol 0;\`.`) : "Es la última pasada de cada instante, y lleva `relTol 0;`.", "solver-que-falta"); }
          for (const x of sv.e) if (x.v instanceof Dic && !x.v.todoIncompleto) { const s = x.v.tx("solver"); if (!s || /[$#]/.test(s)) continue; const falta = s === "GAMG" || s === "smoothSolver" ? "smoother" : /^P(Bi)?CG(Stab)?$/.test(s) ? "preconditioner" : "";
            const ks = ["GAMG", "PCG", "PBiCG", "PBiCGStab", "PBiCCCG", "PBiCICG", "smoothSolver", "diagonal"]; if (!ks.includes(s) && !propio && x.k[0] !== "#") { const q = quiza(s, ks); err(rl, x.l, `No existe el solver lineal \`${s}\`.`, "Los de siempre son `GAMG`, `PBiCGStab`, `PCG` y `smoothSolver`." + q, "nombre-mal-escrito"); }
            if (falta && x.v.da(falta) === undefined) err(rl, x.l, `A \`${x.k.replace(/"/g, "")}\` le falta \`${falta}\`, obligatorio con ${s}.`, falta === "smoother" ? "Por ejemplo `smoother GaussSeidel;`." : "`DIC` para la presión; `DILU` para lo demás.", "clave-que-falta");
            if (s === "PCG" && vars.some(v => !/^p(_rgh)?$/.test(v) && (x.k === v || x.k[0] === '"' && casa(x.k, v)))) err(rl, x.l, "`PCG` solo vale para la presión.", "Para la velocidad, la turbulencia y la energía usa `PBiCGStab` o `smoothSolver`.", "nombre-mal-escrito"); }
        }
        if (!estac && esq && !L.sub("PIMPLE")) err(rl, 0, "El caso es transitorio y falta el bloque `PIMPLE`.", "Añade `PIMPLE { nOuterCorrectors 1; nCorrectors 2; nNonOrthogonalCorrectors 0; }`.", "falta-bloque-pimple");
        if (estac && !L.sub("relaxationFactors") && sv) mira(rl, 0, "Es un estacionario y no hay `relaxationFactors`.", "Casi seguro que diverge. Empieza con 0,3 para la presión y 0,7 para lo demás.");
        hecho.add("Solvers lineales, con sus `Final` si hacen falta");
      }
      if (modulo === "incompressibleFluid" && tiene("T") && !(C.sub("functions") && (C.sub("functions").funs.some(x => /scalarTransport/.test(x.t)) || C.sub("functions").e.some(x => x.v instanceof Dic && x.v.tx("type") === "scalarTransport")))) mira(pre + "T", 0, "Hay un campo `T`, pero `incompressibleFluid` no calcula la temperatura.", "Para eso está el módulo `fluid`.");

      /* medidas y zonas con nombres que no existen */
      if (segura && malla.length && !reg) {
        const fs = C.sub("functions"), prueba = (q, fich, l, de) => { if (!q || /[$#"*.|]/.test(q)) return; if (!malla.some(p => p.n === q || p.grupos.includes(q))) err(fich, l, `La medida \`${de}\` usa el contorno \`${q}\`, que no está en la malla.`, `Cambia el nombre.${quiza(q, nm)}`); };
        if (fs) { for (const x of fs.funs) for (const m of x.t.matchAll(/\bpatch[12]?\s*=\s*([^,()\s]+)/g)) prueba(m[1], x.f, x.l, x.t.split("(")[0]); for (const x of fs.e) if (x.v instanceof Dic && x.f === cd && !x.v.todoIncompleto) { const q = x.v.tx("patch"); if (q && x.v.tx("select") === "patch") prueba(q, cd, x.l, x.k); const ps = lista(x.v.tx("patches") || ""); if (ps && /^(forces|forceCoeffs)$/.test(x.v.tx("type") || "")) ps.forEach(w => prueba(w, cd, x.l, x.k)); } hecho.add("Contornos que usan las medidas"); }
      }
    }
    const dp = D("system/decomposeParDict"), np = new Set(Object.keys(F).concat(grandes).map(r => /^processor(\d+)\//.exec(r)).filter(Boolean).map(m => m[1])).size; if (dp && np && uni(dp.tx("numberOfSubdomains")) !== null && uni(dp.tx("numberOfSubdomains")) !== np) mira("system/decomposeParDict", (dp.busca("numberOfSubdomains") || {}).l, `El caso está repartido en ${np} trozos y el fichero pide ${dp.tx("numberOfSubdomains")}.`, "Repártelo otra vez con `decomposePar -force`.");
    return acaba();
  };
})();
if (typeof module !== "undefined") module.exports = { revisaCaso };
