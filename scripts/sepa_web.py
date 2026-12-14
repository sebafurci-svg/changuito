"""Parte los archivos de sepa.py en pedazos chicos para la app web Mi changuito.
Uso: python3 scripts/sepa_web.py CARPETA_ENTRADA CARPETA_SALIDA
Salida: SALIDA/indice.json, SALIDA/<prov>/suc.json (sucursales y leyendas) y SALIDA/<prov>/NN.json (productos por los 2 últimos dígitos del código).
"""
import json, os, sys

src, dst = sys.argv[1], sys.argv[2]
idx = json.load(open(os.path.join(src, "indice.json"), encoding="utf-8"))
for prov in idx["provincias"]:
    d = json.load(open(os.path.join(src, prov + ".json"), encoding="utf-8"))
    od = os.path.join(dst, prov)
    os.makedirs(od, exist_ok=True)
    json.dump({"fecha": d["fecha"], "fuente": d["fuente"], "sucursales": d["sucursales"], "leyendas": d["leyendas"]},
              open(os.path.join(od, "suc.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    shards = {f"{i:02d}": {} for i in range(100)}
    for ean, v in d["p"].items():
        shards[ean[-2:]][ean] = v
    for k, v in shards.items():
        json.dump(v, open(os.path.join(od, k + ".json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
json.dump(idx, open(os.path.join(dst, "indice.json"), "w", encoding="utf-8"))
print("listo", dst)
