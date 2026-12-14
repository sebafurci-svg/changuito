"""Baja los precios oficiales del SEPA (Precios Claros, Secretaría de Comercio) y arma un archivo
chico por provincia para la app Changuito.

Fuente: Precios Claros - Base SEPA, datos.produccion.gob.ar, licencia CC-BY 4.0.
Uso: python3 scripts/sepa.py CARPETA_SALIDA [ARCHIVO_ZIP_LOCAL]
"""
import csv, io, json, os, sys, tempfile, urllib.request, zipfile, datetime, re

PROVINCIAS = {"AR-A": "salta", "AR-T": "tucuman"}
DIAS = ["lunes", "martes", "miercoles", "miércoles", "jueves", "viernes", "sabado", "sábado", "domingo"]
API = "https://datos.produccion.gob.ar/api/3/action/package_show?id=sepa-precios"
csv.field_size_limit(10 ** 8)


def ultimo_zip():
    with urllib.request.urlopen(API, timeout=60) as r:
        pkg = json.load(r)["result"]
    res = [x for x in pkg["resources"] if str(x.get("name", "")).strip().lower() in DIAS and str(x.get("url", "")).endswith(".zip")]
    res.sort(key=lambda x: x.get("last_modified") or x.get("created") or "", reverse=True)
    if not res:
        raise SystemExit("No encontré archivos del SEPA")
    return res[0]["url"], (res[0].get("description") or "")


def num(s):
    s = str(s or "").strip().replace(",", ".")
    try:
        v = float(s)
        return round(v, 2) if v > 0 else 0
    except ValueError:
        return 0


def leer_csv(z, nombre):
    cand = [n for n in z.namelist() if os.path.basename(n).lower() == nombre]
    if not cand:
        return
    with z.open(cand[0]) as f:
        t = io.TextIOWrapper(f, encoding="utf-8-sig", errors="replace", newline="")
        r = csv.reader(t, delimiter="|")
        head = None
        for row in r:
            if head is None:
                head = [h.strip().lower() for h in row]
                continue
            if len(row) < len(head) - 1:
                continue
            yield dict(zip(head, (c.strip() for c in row)))


def procesar(zip_path, fecha):
    out = {p: {"fecha": fecha, "fuente": "SEPA - Precios Claros, Secretaría de Comercio de la Nación (CC-BY 4.0)", "sucursales": [], "leyendas": [], "p": {}} for p in PROVINCIAS.values()}
    ley_idx = {p: {} for p in out}
    outer = zipfile.ZipFile(zip_path)
    inners = [n for n in outer.namelist() if n.lower().endswith(".zip")]
    fuentes = [(n, None) for n in inners] or [(None, outer)]
    for name, zdirect in fuentes:
        try:
            z = zdirect or zipfile.ZipFile(io.BytesIO(outer.read(name)))
        except Exception as e:
            print("salteo", name, e)
            continue
        banderas = {}
        for c in leer_csv(z, "comercio.csv") or []:
            banderas[(c.get("id_comercio"), c.get("id_bandera"))] = c.get("comercio_bandera_nombre") or c.get("comercio_razon_social") or ""
        suc = {}
        for s in leer_csv(z, "sucursales.csv") or []:
            prov = PROVINCIAS.get((s.get("sucursales_provincia") or "").strip().upper())
            if not prov:
                continue
            key = (s.get("id_comercio"), s.get("id_bandera"), s.get("id_sucursal"))
            cadena = banderas.get((s.get("id_comercio"), s.get("id_bandera")), "")
            calle = " ".join(x for x in [s.get("sucursales_calle", ""), s.get("sucursales_numero", "")] if x)
            info = {"c": cadena.title() if cadena.isupper() else cadena, "n": s.get("sucursales_nombre", ""), "loc": (s.get("sucursales_localidad") or "").title(), "dir": calle.title(), "lat": num(s.get("sucursales_latitud")) or None, "lon": None}
            try:
                info["lat"] = round(float(s.get("sucursales_latitud")), 6)
                info["lon"] = round(float(s.get("sucursales_longitud")), 6)
            except (TypeError, ValueError):
                info["lat"] = info["lon"] = None
            out[prov]["sucursales"].append(info)
            suc[key] = (prov, len(out[prov]["sucursales"]) - 1)
        if not suc:
            continue
        for p in leer_csv(z, "productos.csv") or []:
            k = suc.get((p.get("id_comercio"), p.get("id_bandera"), p.get("id_sucursal")))
            if not k:
                continue
            prov, si = k
            ean = re.sub(r"\D", "", p.get("id_producto") or p.get("productos_ean") or "")
            if not (8 <= len(ean) <= 14):
                continue
            lista = num(p.get("productos_precio_lista"))
            if not lista:
                continue
            promos = []
            for i in ("1", "2"):
                pp = num(p.get("productos_precio_unitario_promo" + i))
                ley = (p.get("productos_leyenda_promo" + i) or "").strip()[:90]
                if pp and pp < lista * 0.995 and ley:
                    li = ley_idx[prov].setdefault(ley, len(out[prov]["leyendas"]))
                    if li == len(out[prov]["leyendas"]):
                        out[prov]["leyendas"].append(ley)
                    promos += [pp, li]
            prod = out[prov]["p"].get(ean)
            if prod is None:
                prod = out[prov]["p"][ean] = [(p.get("productos_descripcion") or "")[:80], (p.get("productos_marca") or "")[:30], []]
            # agrupa sucursales con el mismo precio y promos: [precio, [promo, leyenda]..., [sucursales]]
            sig = [lista] + promos
            for g in prod[2]:
                if g[:-1] == sig:
                    g[-1].append(si)
                    break
            else:
                prod[2].append(sig + [[si]])
        print("procesado", name, "sucursales:", len(suc))
    return out


def main():
    dest = sys.argv[1] if len(sys.argv) > 1 else "out"
    os.makedirs(dest, exist_ok=True)
    if len(sys.argv) > 2:
        zpath, desc = sys.argv[2], ""
    else:
        url, desc = ultimo_zip()
        print("bajando", url, desc)
        zpath = os.path.join(tempfile.mkdtemp(), "sepa.zip")
        urllib.request.urlretrieve(url, zpath)
    m = re.search(r"\d{4}-\d{2}-\d{2}", desc)
    if not m:
        try:
            m = re.search(r"\d{4}-\d{2}-\d{2}", " ".join(zipfile.ZipFile(zpath).namelist()[:5]))
        except Exception:
            m = None
    fecha = m.group(0) if m else datetime.date.today().isoformat()
    data = procesar(zpath, fecha)
    for prov, d in data.items():
        if not d["sucursales"]:
            print("sin datos para", prov)
            continue
        with open(os.path.join(dest, prov + ".json"), "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
        print(prov, "sucursales:", len(d["sucursales"]), "productos:", len(d["p"]), "MB:", round(os.path.getsize(os.path.join(dest, prov + ".json")) / 1e6, 1))
    with open(os.path.join(dest, "indice.json"), "w", encoding="utf-8") as f:
        json.dump({"fecha": fecha, "provincias": [p for p, d in data.items() if d["sucursales"]]}, f)


if __name__ == "__main__":
    main()
