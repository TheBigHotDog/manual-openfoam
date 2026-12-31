#!/usr/bin/env python3
"""Un caso de OpenFOAM gobernado desde Python: generar, calcular, leer y tabular. Solo biblioteca estándar y numpy.

    python3 caso.py                          barrido por defecto (U = 0.05 0.1 0.15 0.2 m/s)
    python3 caso.py --u 0.08 0.12            otras velocidades
    python3 caso.py --u 0.1 --set nu=2e-5    además, cambia otra clave de constant/caseVars
    python3 caso.py --solo-generar           escribe los casos y no calcula
    python3 caso.py --resultados             solo lee lo ya calculado
    python3 caso.py --ordenes                genera los casos y escribe la orden de cada uno, para lanzarlos tú o darlos a una cola (no calcula)

El caso base es esta carpeta (0/, constant/, system/). Cada velocidad es una copia en casos/, con su
parametros.txt. Un caso ya calculado no se repite; --rehacer lo borra y empieza de cero.
Salida: resultados.csv y resultados.svg.
"""
import argparse
import csv
import os
import re
import shutil
import subprocess
import sys

import numpy as np

AQUI = os.path.dirname(os.path.abspath(__file__))
CASOS = os.path.join(AQUI, "casos")
NUM = r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?"


# ---------------------------------------------------------------- parámetros

def leer_vars(caso):
    """constant/caseVars -> {clave: número}"""
    txt = open(os.path.join(caso, "constant", "caseVars")).read()
    return {k: float(v) for k, v in re.findall(rf"^(\w+)\s+({NUM})\s*;", txt, re.M)}


def poner_vars(caso, cambios):
    """Cambia claves de caseVars. Si una no aparece exactamente una vez, para: una errata no puede pasar en silencio."""
    ruta = os.path.join(caso, "constant", "caseVars")
    txt = open(ruta).read()
    for clave, valor in cambios.items():
        txt, n = re.subn(rf"^({re.escape(clave)}\s+)[^;]*;", lambda m: f"{m.group(1)}{valor:.15g};", txt, flags=re.M)
        if n != 1:
            sys.exit(f"'{clave}' aparece {n} veces en constant/caseVars; tiene que aparecer una")
    with open(ruta, "w") as f:
        f.write(txt)


def generar(nombre, cambios, rehacer=False):
    """Copia 0, constant y system a casos/NOMBRE y cambia sus parámetros. No pisa un caso que ya existe."""
    caso = os.path.join(CASOS, nombre)
    if os.path.exists(caso):
        if not rehacer:
            v = leer_vars(caso)
            distintas = [k for k, x in cambios.items() if v.get(k) != x]
            if distintas:
                sys.exit(f"casos/{nombre} ya existe con otro valor de {', '.join(distintas)}: usa --rehacer o bórralo")
            return caso
        shutil.rmtree(caso)
    os.makedirs(caso)
    for d in ("0", "constant", "system"):
        shutil.copytree(os.path.join(AQUI, d), os.path.join(caso, d), ignore=shutil.ignore_patterns("polyMesh"))
    poner_vars(caso, cambios)
    with open(os.path.join(caso, "parametros.txt"), "w") as f:      # rastro: con qué se hizo este caso
        f.writelines(f"{k} {v:.15g}\n" for k, v in leer_vars(caso).items())
    return caso


# ---------------------------------------------------------------- ejecutar

def ejecutar(caso, orden, sufijo=""):
    """Corre una orden dentro del caso, con su log. Para el guion si falla."""
    if shutil.which(orden[0]) is None:
        sys.exit(f"no encuentro {orden[0]}: carga antes el entorno de OpenFOAM (. RUTA_DE_OPENFOAM/etc/bashrc)")
    log = os.path.join(caso, f"log.{orden[0]}{sufijo}")
    with open(log, "w") as f:
        r = subprocess.run(orden, cwd=caso, stdout=f, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL)
    texto = open(log).read()
    if r.returncode or "FOAM FATAL" in texto or not re.search(r"^End", texto, re.M):
        m = re.search(r"--> FOAM FATAL.*?(?=\nFOAM exiting|\nFOAM aborting|\Z)", texto, re.S)
        sys.exit(f"{orden[0]} ha fallado (código {r.returncode}); ver {log}\n{m.group(0)[:1500] if m else ''}")
    return log


def calcular(caso):
    if acabado(caso):
        print(f"{os.path.basename(caso)}: ya calculado")
        return
    if any(f.startswith("log.foamRun") for f in os.listdir(caso)):
        sys.exit(f"{caso} tiene un cálculo a medias: bórralo o usa --rehacer")
    print(f"{os.path.basename(caso)}: calculando", flush=True)
    ejecutar(caso, ["blockMesh"])
    ejecutar(caso, ["foamRun"])


# ---------------------------------------------------------------- leer

def ultimo_log(caso):
    """log.foamRun, o el de la última ronda (log.foamRun.0, .1, ...) si lo escribió acoplar.py"""
    logs = [f for f in os.listdir(caso) if re.fullmatch(r"log\.foamRun(\.\d+)?", f)]
    return os.path.join(caso, max(logs, key=lambda f: int(f.split(".")[2]) if f.count(".") == 2 else -1)) if logs else None


def acabado(caso):
    log = ultimo_log(caso) if os.path.isdir(caso) else None
    return bool(log) and re.search(r"^End", open(log).read(), re.M) is not None


def leer_log(log):
    """Si convergió por residualControl, última iteración, tiempo de cálculo y residuos iniciales del último paso."""
    d = {"convergido": False, "iter": 0, "cpu_s": float("nan"), "residuos": {}}
    with open(log) as f:
        for linea in f:                                   # línea a línea: un log puede ocupar varios GB
            if m := re.match(rf"Time = ({NUM})s?\s*$", linea):
                d["iter"], d["residuos"] = int(float(m[1])), {}
            elif m := re.search(rf"Solving for (\S+), Initial residual = ({NUM})", linea):
                d["residuos"].setdefault(m[1], float(m[2]))
            elif m := re.match(rf"ExecutionTime = ({NUM})", linea):
                d["cpu_s"] = float(m[1])
            elif "solution converged in" in linea:
                d["convergido"] = True
    return d


def leer_dat(caso, funcion, fichero="surfaceFieldValue.dat"):
    """postProcessing/FUNCION/*/FICHERO -> matriz (tiempo, columnas).

    Al reanudar, OpenFOAM abre otra carpeta con el tiempo de partida: se unen en orden numérico y, si se
    solapan, manda la última.
    """
    base = os.path.join(caso, "postProcessing", funcion)
    d = None
    for t in sorted(os.listdir(base), key=float):
        filas = [[float(x) for x in l.replace("(", " ").replace(")", " ").split()]
                 for l in open(os.path.join(base, t, fichero)) if l.strip() and not l.startswith("#")]
        if filas:
            a = np.array(filas)
            d = a if d is None else np.vstack([d[d[:, 0] < a[0, 0]], a])
    return d


def dp_poiseuille(v):
    """Pérdida del flujo ya desarrollado, tramo a tramo: 3 nu U L / h^2 (h, semialtura). El CFD tiene que dar más."""
    ug = v["uMedia"] * v["hCanal"] / v["hGarganta"]
    return 3 * v["nu"] * (v["uMedia"] * (v["x1"] + v["x3"] - v["x2"]) / v["hCanal"] ** 2
                          + ug * (v["x2"] - v["x1"]) / v["hGarganta"] ** 2)


def resultado(caso):
    v, log = leer_vars(caso), leer_log(ultimo_log(caso))
    p = leer_dat(caso, "pEntrada")
    qe, qs = leer_dat(caso, "qEntrada")[-1, 1], leer_dat(caso, "qSalida")[-1, 1]
    cola = p[-50:, 1]                                      # las 50 últimas iteraciones: la magnitud tiene que estar quieta
    return {"caso": os.path.basename(caso), "uMedia": v["uMedia"], "nu": v["nu"],
            "dp": p[-1, 1], "dp_poiseuille": dp_poiseuille(v),
            "banda_pct": 100 * (cola.max() - cola.min()) / abs(p[-1, 1]),
            "masa_pct": 100 * abs(qe + qs) / abs(qe),
            "iter": log["iter"], "cpu_s": log["cpu_s"], "convergido": log["convergido"]}


def valido(r):
    """Criterio escrito antes de mirar el número: convergido, presión quieta, masa cerrada y por encima de Poiseuille."""
    return bool(r["convergido"] and r["banda_pct"] < 0.5 and r["masa_pct"] < 0.1 and r["dp"] > r["dp_poiseuille"])


# ---------------------------------------------------------------- salida

def escribir_csv(ruta, filas):
    with open(ruta, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(filas[0]))
        w.writeheader()
        w.writerows({k: f"{x:.6g}" if isinstance(x, float) else x for k, x in fila.items()} for fila in filas)


def escribir_svg(ruta, x, y, curva, titulo, ejes):
    """Gráfica mínima sin matplotlib: puntos y una curva. Con matplotlib instalado, mejor usarlo."""
    W, H, M = 640, 400, 60
    mx, my = 1.1 * max(x), 1.1 * max(y)
    X, Y = (lambda a: M + (W - 1.5 * M) * a / mx), (lambda b: H - M - (H - 2 * M) * b / my)
    s = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" font-family="sans-serif" font-size="13" fill="#59636e">',
         f'<rect width="{W}" height="{H}" fill="white"/>',
         f'<text x="{M}" y="28" font-size="17" font-weight="bold" fill="#1f2328">{titulo}</text>',
         f'<path d="M{M} {M}V{H - M}H{W - M / 2}" fill="none" stroke="#59636e"/>',
         f'<text x="{M}" y="{M - 10}">{ejes[1]}</text>',
         f'<text x="{W - M / 2}" y="{H - 18}" text-anchor="end">{ejes[0]}</text>']
    for i in range(1, 5):
        a, b = mx * i / 5, my * i / 5
        s.append(f'<path d="M{M} {Y(b):.1f}H{W - M / 2}" stroke="#e3e6ea"/>'
                 f'<text x="{M - 6}" y="{Y(b) + 4:.1f}" text-anchor="end">{b:.2g}</text>'
                 f'<text x="{X(a):.1f}" y="{H - M + 18}" text-anchor="middle">{a:.2g}</text>')
    t = np.linspace(0, max(x), 60)
    s.append('<polyline fill="none" stroke="#257de0" stroke-width="2" points="'
             + " ".join(f"{X(a):.1f},{Y(curva(a)):.1f}" for a in t) + '"/>')
    s += [f'<circle cx="{X(a):.1f}" cy="{Y(b):.1f}" r="5" fill="#f47230"/>' for a, b in zip(x, y)]
    with open(ruta, "w") as f:
        f.write("\n".join(s + ["</svg>"]))


def tabla(casos):
    filas = []
    for c in casos:
        if not acabado(c):
            print(f"{os.path.basename(c)}: sin acabar, no entra en la tabla")
            continue
        r = resultado(c)
        r["valido"] = valido(r)
        filas.append(r)
    if not filas:
        sys.exit("ningún caso acabado")
    filas.sort(key=lambda r: r["uMedia"])
    escribir_csv(os.path.join(AQUI, "resultados.csv"), filas)
    print(f"{'caso':<14}{'U [m/s]':>9}{'dp [m2/s2]':>12}{'Poiseuille':>12}{'masa %':>9}{'iter':>7}{'cpu s':>8}  válido")
    for r in filas:
        print(f"{r['caso']:<14}{r['uMedia']:>9.4g}{r['dp']:>12.5g}{r['dp_poiseuille']:>12.5g}{r['masa_pct']:>9.1e}"
              f"{r['iter']:>7}{r['cpu_s']:>8.1f}  {'sí' if r['valido'] else 'NO'}")
    buenos = [r for r in filas if r["valido"]]
    if len(buenos) >= 2 and len({r["nu"] for r in buenos}) == 1:     # dp = a U + b U^2, por mínimos cuadrados
        u, dp = (np.array([r[k] for r in buenos]) for k in ("uMedia", "dp"))
        a, b = np.linalg.lstsq(np.column_stack([u, u * u]), dp, rcond=None)[0]
        print(f"ajuste: dp = {a:.4g} U + {b:.4g} U^2")
        escribir_svg(os.path.join(AQUI, "resultados.svg"), u, dp, lambda x: a * x + b * x * x,
                     "Pérdida de carga del estrechamiento", ("U media [m/s]", "dp cinemática [m2/s2]"))
    return filas


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--u", type=float, nargs="+", default=[0.05, 0.1, 0.15, 0.2], help="velocidades medias [m/s]")
    ap.add_argument("--set", action="append", default=[], metavar="CLAVE=VALOR", help="otra clave de constant/caseVars")
    ap.add_argument("--solo-generar", action="store_true")
    ap.add_argument("--resultados", action="store_true")
    ap.add_argument("--ordenes", action="store_true")
    ap.add_argument("--rehacer", action="store_true")
    a = ap.parse_args()

    otros = {k: float(v) for k, v in (s.split("=", 1) for s in a.set)}
    nombre = lambda u: "_".join([f"u{u:g}"] + [f"{k}{v:g}" for k, v in otros.items()])   # el nombre dice qué cambia
    if a.resultados:
        casos = [c for u in a.u if os.path.isdir(c := os.path.join(CASOS, nombre(u)))]
    else:
        casos = [generar(nombre(u), {"uMedia": u, **otros}, a.rehacer) for u in a.u]
    if a.ordenes:
        for c in casos:
            r = os.path.relpath(c)
            print(f"sh -c 'cd {r} && blockMesh > log.blockMesh && foamRun > log.foamRun'")
        return
    if a.solo_generar:
        print("\n".join(os.path.relpath(c) for c in casos))
        return
    if not a.resultados:
        for c in casos:
            calcular(c)
    tabla(casos)


if __name__ == "__main__":
    main()
