#!/usr/bin/env python3
"""Escribe cuerpo.stl: el cuerpo de Ahmed, un coche simplificado muy usado para comparar cálculos.

    python3 constant/geometry/hacer_stl.py

Solo hace falta si quieres cambiar sus medidas: cuerpo.stl ya viene hecho.
EN TU CASO, EXPORTA EL STL DESDE EL CAD y déjalo en esta carpeta: cerrado, con las medidas en metros (o con
"scale" en snappyHexMeshDict) y con un "solid" por cada parte que quieras como contorno distinto.
"""
import math
from pathlib import Path

L, W, H = 1.044, 0.389, 0.288       # largo, ancho y alto [m]
SUELO = 0.050                       # altura del vientre sobre el suelo [m]
R = 0.100                           # radio de los cantos del morro [m]
RAMPA, ANGULO = 0.222, 35.0         # luneta trasera: longitud [m] e inclinación [grados]
N = 16                              # tramos en que se parte el canto redondo

dx, dz = RAMPA * math.cos(math.radians(ANGULO)), RAMPA * math.sin(math.radians(ANGULO))


def seccion(x, encoge=0.0, baja=0.0):
    """Las cuatro esquinas del rectángulo que sale al cortar el coche en x."""
    y, z0, z1 = W / 2 - encoge, SUELO + encoge, SUELO + H - encoge - baja
    return [(x, -y, z0), (x, y, z0), (x, y, z1), (x, -y, z1)]       # abajo, izquierda, arriba, derecha


def cara(a, b, c, d):               # un cuadrilátero son dos triángulos
    return [(a, b, c), (a, c, d)]


def tramo(s, t, lados):             # une dos secciones; lados: 0 vientre, 1 y 3 costados, 2 techo
    return [q for i in lados for q in cara(s[i], s[(i + 1) % 4], t[(i + 1) % 4], t[i])]


morro = []
for i in range(N + 1):              # el canto es un cuarto de círculo de radio R
    a = math.pi / 2 * i / N
    morro.append(seccion(R * (1 - math.cos(a)), R * (1 - math.sin(a))))
corte, final = seccion(L - dx), seccion(L, baja=dz)

partes = {
    "morro": cara(*morro[0][::-1]) + [q for s, t in zip(morro, morro[1:]) for q in tramo(s, t, range(4))],
    "costados": tramo(morro[-1], corte, range(4)) + tramo(corte, final, (0, 1, 3)),
    "luneta": tramo(corte, final, (2,)),
    "trasera": cara(*final),
}

with open(Path(__file__).with_name("cuerpo.stl"), "w") as f:
    for nombre, triangulos in partes.items():
        f.write(f"solid {nombre}\n")
        for p, q, r in triangulos:
            u, v = [q[k] - p[k] for k in range(3)], [r[k] - p[k] for k in range(3)]
            n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
            m = math.hypot(*n)
            f.write("facet normal %.5g %.5g %.5g\nouter loop\n" % tuple(c / m for c in n))
            for punto in (p, q, r):
                f.write("vertex %.6g %.6g %.6g\n" % punto)
            f.write("endloop\nendfacet\n")
        f.write(f"endsolid {nombre}\n")
