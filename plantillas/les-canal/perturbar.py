#!/usr/bin/env python3
"""Pone en 0/U un campo inicial capaz de volverse turbulento: perfil medio + vetas + remolinos.

Un canal con U uniforme es perfectamente simétrico y estable: el LES tardaría mucho en arrancar o se quedaría laminar.
Se añaden vetas longitudinales pegadas a la pared (separadas unas 200 unidades de pared), una ondulación transversal
que las desestabiliza y remolinos grandes al azar (suma de ondas en las tres direcciones).
El ruido celda a celda no sirve aquí: la viscosidad lo borra en pocos pasos y la turbulencia casi se apaga.

Uso:  perturbar.py            (dentro del caso, con la malla hecha y 0/C escrito por writeCellCentres)
Hace falta numpy.
"""
import re
import sys

import numpy as np

UBAR, NU, H, LX, LZ = 0.1335, 2e-5, 1.0, 4.0, 2.0      # velocidad media, viscosidad, semialtura, largo, ancho
RE_TAU = 395.0                                         # estimado: solo sirve para escalar la perturbación
REMOLINOS = 0.10                                       # intensidad, como fracción de UBAR
N_VETAS, N_ONDAS = 4, 3                                # vetas en z y ondas en x: enteros, para que sea periódico


def leer_centros(ruta="0/C"):
    texto = open(ruta).read()
    m = re.search(r"internalField\s+nonuniform\s+List<vector>\s*(\d+)\s*\(", texto)
    if not m:
        sys.exit(f"no encuentro los centros de celda en {ruta}")
    n = int(m.group(1))
    lineas = texto[m.end():].split("\n", n + 1)[1:n + 1]
    c = np.array([l.strip()[1:-1].split() for l in lineas], float)
    assert c.shape == (n, 3), c.shape
    return c


def velocidad(c):
    u_tau = RE_TAU * NU / H
    x, y, z = c.T
    d = np.minimum(y, 2 * H - y)                       # distancia a la pared más cercana
    yp = d * u_tau / NU
    U = np.zeros_like(c)
    U[:, 0] = np.minimum(yp, 2.44 * np.log(np.maximum(yp, 1.0)) + 5.0) * u_tau       # perfil de pared
    forma = yp * np.exp(-0.00055 * yp ** 2)            # máximo cerca de y+ = 30, cero en la pared y en el centro
    forma /= forma.max()
    azar = np.random.default_rng(1)                    # semilla fija: el campo se puede repetir
    U[:, 0] += 0.25 * UBAR * forma * np.cos(2 * np.pi * N_VETAS * z / LZ)            # vetas
    U[:, 2] += 0.10 * UBAR * forma * np.sin(2 * np.pi * N_ONDAS * x / LX)            # ondulación
    ondas = np.zeros_like(c)                           # remolinos: cada onda, con dirección y fase al azar
    for _ in range(60):
        kx, kz, m = azar.integers(0, 5), azar.integers(0, 5), azar.integers(1, 6)
        fase = 2 * np.pi * (kx * x / LX + kz * z / LZ + azar.uniform())
        ondas += np.outer(np.cos(fase) * np.sin(np.pi * m * y / (2 * H)), azar.normal(size=3))
    U += REMOLINOS * UBAR * ondas / ondas.std()
    return U


def main():
    U = velocidad(leer_centros())
    texto = open("0/U").read()
    lista = "\n".join(f"({a:.6g} {b:.6g} {c:.6g})" for a, b, c in U)
    nuevo, n = re.subn(r"internalField\s+uniform[^;]*;",
                       lambda _: f"internalField   nonuniform List<vector>\n{len(U)}\n(\n{lista}\n)\n;", texto, count=1)
    if n != 1:
        sys.exit("0/U no tiene un internalField uniforme: ¿ya estaba perturbado? (./Allclean lo devuelve)")
    open("0/U", "w").write(nuevo)
    print(f"0/U: {len(U)} celdas, Ux media (sin pesar por volumen) {U[:, 0].mean():.4f} m/s, "
          f"máxima {U[:, 0].max():.4f} m/s")


if __name__ == "__main__":
    main()
