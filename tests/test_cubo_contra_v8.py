"""Comprueba que el cubo v9 reproduce exactamente los agregados de v8.4.

La migración cambia el formato, no las cifras. Esta prueba recalcula desde el
cubo columnar los mismos totales que publicaba v8.4 y los compara fila por
fila. Las dos únicas diferencias admitidas son las correcciones deliberadas:
los conteos duplicados de MOC-82 y MOC-86.

Uso:
    python tests/test_cubo_contra_v8.py --v8 ruta/a/data_v8 --v9 data
"""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from pathlib import Path

CORREGIDAS = {"MOC-82", "MOC-86"}


def cargar(ruta):
    with Path(ruta).open(encoding="utf-8") as archivo:
        return json.load(archivo)


def expandir_cubo(meta, cubo, periodos):
    """Reconstruye las filas (periodo, modulo, entidad, clues, regla) del cubo."""
    modulos = meta["modulos"]
    entidades = [e["codigo"] for e in meta["entidades"]]
    unidades = [u["clues"] for u in meta["unidades"]]
    reglas = meta["reglas"]

    grupos = cubo["grupos"]
    registros = {}
    for i in range(len(grupos["p"])):
        clave = (
            periodos[grupos["p"][i]],
            modulos[grupos["m"][i]],
            entidades[grupos["e"][i]],
            unidades[grupos["u"][i]],
        )
        registros[clave] = (grupos["n"][i], grupos["b"][i])

    # Sólo las reglas que el cubo declara haber evaluado admiten la derivación
    # de ceros implícitos; las demás no fueron procesadas.
    reglas_modulo = defaultdict(list)
    for indice in cubo["reglas"]:
        regla = reglas[indice]
        reglas_modulo[modulos[regla["modulo"]]].append((indice, regla["id"]))

    inc = cubo["incidencias"]
    dispersas = {}
    for i in range(len(inc["g"])):
        g = inc["g"][i]
        clave = (
            periodos[grupos["p"][g]],
            modulos[grupos["m"][g]],
            entidades[grupos["e"][g]],
            unidades[grupos["u"][g]],
        )
        dispersas[(clave, reglas[inc["r"][i]]["id"])] = (inc["x"][i], inc["a"][i])

    filas = {}
    for clave, (n, _) in registros.items():
        for _, regla_id in reglas_modulo[clave[1]]:
            x, a = dispersas.get((clave, regla_id), (0, 0))
            filas[(clave, regla_id)] = {
                "CUMPLE": n - x - a,
                "NO_CUMPLE": x,
                "NO_APLICA": a,
            }
    return registros, filas


def comparar(v8_dir, v9_dir):
    meta = cargar(Path(v9_dir) / "meta.json")
    fallos = []
    corregidas_vistas = 0

    for nombre_v8, nombre_v9, campo, clave_periodos in (
        ("historico_semanal.json", "cubo_semanal.json", "SEMANA_ISO", "semanal"),
        ("historico_mensual.json", "cubo_mensual.json", "MES", "mensual"),
    ):
        origen = cargar(Path(v8_dir) / nombre_v8)
        cubo = cargar(Path(v9_dir) / nombre_v9)
        periodos = meta["periodos"][clave_periodos]
        registros, filas = expandir_cubo(meta, cubo, periodos)

        for fila in origen["registros"]:
            clave = (
                fila[campo],
                fila["MODULO"],
                fila["ENTIDAD_CODIGO"],
                str(fila["CLUES"] or "SIN CLUES").strip().upper() or "SIN CLUES",
            )
            esperado = (fila["REGISTROS"], fila["REGISTROS_CON_INCUMPLIMIENTO"])
            if registros.get(clave) != esperado:
                fallos.append(
                    f"{nombre_v9}: registros {clave} esperado {esperado} "
                    f"obtenido {registros.get(clave)}"
                )

        for fila in origen["reglas"]:
            clave = (
                fila[campo],
                fila["MODULO"],
                fila["ENTIDAD_CODIGO"],
                str(fila["CLUES"] or "SIN CLUES").strip().upper() or "SIN CLUES",
            )
            obtenido = filas.get((clave, fila["REGLA_ID"]))
            if obtenido is None:
                fallos.append(f"{nombre_v9}: falta la fila {clave}/{fila['REGLA_ID']}")
                continue
            if fila["REGLA_ID"] in CORREGIDAS:
                # v8.4 contaba el doble; v9 debe reportar la mitad exacta.
                corregidas_vistas += 1
                if obtenido["NO_APLICA"] * 2 != fila["NO_APLICA"]:
                    fallos.append(
                        f"{nombre_v9}: {clave}/{fila['REGLA_ID']} no corrigió el "
                        f"doble conteo ({obtenido} frente a {fila['NO_APLICA']})"
                    )
                continue
            for campo_conteo in ("CUMPLE", "NO_CUMPLE", "NO_APLICA"):
                if obtenido[campo_conteo] != fila[campo_conteo]:
                    fallos.append(
                        f"{nombre_v9}: {clave}/{fila['REGLA_ID']} {campo_conteo} "
                        f"esperado {fila[campo_conteo]} obtenido {obtenido[campo_conteo]}"
                    )

        print(
            f"{nombre_v9}: {len(registros):,} grupos y "
            f"{len(filas):,} filas de regla reconstruidas"
        )

    print(f"filas con doble conteo corregido verificadas: {corregidas_vistas:,}")
    if fallos:
        print(f"\nDIFERENCIAS: {len(fallos)}")
        for linea in fallos[:20]:
            print("  " + linea)
        return 1
    print("\nSin diferencias: el cubo v9 reproduce los agregados de v8.4.")
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--v8", required=True)
    parser.add_argument("--v9", default="data")
    args = parser.parse_args()
    raise SystemExit(comparar(args.v8, args.v9))
