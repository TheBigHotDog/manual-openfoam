#!/usr/bin/env python3
"""Bucle externo: un cálculo en Python y OpenFOAM se corrigen el uno al otro hasta ponerse de acuerdo.

El caso da la pérdida de carga del canal a una velocidad. El modelo externo (aquí, la curva de una bomba) da la
presión disponible a esa velocidad. Se busca la velocidad en la que coinciden: el punto de trabajo.

    python3 acoplar.py                         curva por defecto: dp = 0.08 (1 - (U/0.2)^2)
    python3 acoplar.py --dp0 0.1 --umax 0.25   otra curva
    python3 acoplar.py --objetivo 0.05         presión constante: ajusta el caudal hasta esa pérdida

Cada ronda:  1. foamRun hasta converger   2. leer dp   3. calcular la U nueva   4. reescribir el contorno
             5. seguir desde el último tiempo, no desde cero
Salida: acoplar.csv, con una fila por ronda. El caso queda en casos/acoplado.
"""
import argparse
import math
import os
import re
import subprocess
import sys

import caso as C


def ultimo_tiempo(caso):
    return max((d for d in os.listdir(caso) if re.fullmatch(C.NUM, d)), key=float)


def poner(caso, fichero, entrada, valor):
    """foamDictionary -set. El separador de subdiccionarios es '/'. Con '.', la 11 crea una entrada inútil sin avisar."""
    r = subprocess.run(["foamDictionary", "-entry", entrada, "-set", valor, fichero], cwd=caso,
                       capture_output=True, text=True, stdin=subprocess.DEVNULL)
    if r.returncode:
        sys.exit(f"foamDictionary {entrada}: {r.stderr or r.stdout}")


def cruce(externo, u, dp, n, umax):
    """U en la que dp (U/u)^n iguala a la presión disponible, por bisección (una baja y la otra sube)."""
    a, b = 0.0, umax
    for _ in range(60):
        m = 0.5 * (a + b)
        a, b = (m, b) if dp * (m / u) ** n < externo(m) else (a, m)
    return 0.5 * (a + b)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--u0", type=float, default=0.1, help="velocidad de la primera ronda [m/s]")
    ap.add_argument("--dp0", type=float, default=0.08, help="presión de la bomba a caudal cero [m2/s2]")
    ap.add_argument("--umax", type=float, default=0.2, help="velocidad a la que la bomba no da presión [m/s]")
    ap.add_argument("--objetivo", type=float, help="presión constante, en vez de la curva [m2/s2]")
    ap.add_argument("--tol", type=float, default=0.005, help="error relativo admitido entre las dos presiones")
    ap.add_argument("--rondas", type=int, default=8, help="tope de rondas")
    a = ap.parse_args()

    if a.objetivo:
        externo, umax = (lambda u: a.objetivo), 20 * a.u0
    else:
        externo, umax = (lambda u: a.dp0 * (1 - (u / a.umax) ** 2)), a.umax      # <- aquí va TU cálculo

    caso = C.generar("acoplado", {"uMedia": a.u0}, rehacer=True)
    C.ejecutar(caso, ["blockMesh"])
    tope = int(re.search(r"^endTime\s+(\d+)", open(os.path.join(caso, "system", "controlDict")).read(), re.M)[1])

    u, n, historia = a.u0, 1.5, []        # n: exponente de dp ~ U^n; entre 1 (viscoso) y 2 (inercial)
    for ronda in range(a.rondas):
        log = C.leer_log(C.ejecutar(caso, ["foamRun"], f".{ronda}"))
        if not log["convergido"]:
            sys.exit(f"la ronda {ronda} no ha convergido en {tope} iteraciones: no se corrige con un dato malo")
        dp = C.leer_dat(caso, "pEntrada")[-1, 1]
        error = dp / externo(u) - 1 if externo(u) > 0 else math.inf
        if historia:                       # con dos rondas, el exponente ya sale del propio CFD
            u1, dp1 = historia[-1]["U"], historia[-1]["dp_cfd"]
            if abs(u / u1 - 1) > 1e-3:
                n = min(max(math.log(dp / dp1) / math.log(u / u1), 1.0), 2.0)
        historia.append({"ronda": ronda, "U": u, "dp_cfd": dp, "dp_externo": externo(u), "error_pct": 100 * error,
                         "exponente": n, "iter": log["iter"], "cpu_s": log["cpu_s"]})
        C.escribir_csv(os.path.join(C.AQUI, "acoplar.csv"), historia)
        print(f"ronda {ronda}: U {u:.5g} m/s   CFD {dp:.5g}   externo {externo(u):.5g}   error {100 * error:+.2f} %"
              f"   (iteración {log['iter']})", flush=True)
        if abs(error) < a.tol:
            print(f"acoplado: U = {u:.5g} m/s, dp = {dp:.5g} m2/s2")
            return

        u = float(f"{cruce(externo, u, dp, n, umax):.6g}")       # 6 cifras: las mismas que escribe foamDictionary
        t = ultimo_tiempo(caso)                                   # se cambia el contorno del ÚLTIMO tiempo, no el de 0/
        poner(caso, f"{t}/U", "boundaryField/entrada/value", f"uniform ({u:.6g} 0 0)")
        poner(caso, "system/controlDict", "endTime", str(int(float(t)) + tope))
        C.poner_vars(caso, {"uMedia": u})                         # para que caseVars diga con qué quedó
    sys.exit(f"sin acuerdo en {a.rondas} rondas: mira acoplar.csv")


if __name__ == "__main__":
    main()
