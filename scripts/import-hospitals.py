"""Rebuild the compact HIRA hospital directory from the pinned June 2026 extract."""
import concurrent.futures
import gzip
import json
import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = "https://raw.githubusercontent.com/shynewsky/hospital-map-kr/c18d5709bc5189139a5ab085046e668c502be3eb/"
REGIONS = re.findall(r"VALUES \('(\d+)', '([^']+)', '([^']+)'\)", (ROOT / "db/migrations/V2__regions.sql").read_text(encoding="utf-8"))

def fetch(path):
    with urllib.request.urlopen(SOURCE + path, timeout=60) as response:
        return json.load(response)

def extract(region):
    hospitals = fetch(region["url"])["hospitals"]
    assert len(hospitals) == region["count"]
    return hospitals

def main():
    manifest = fetch("data/manifest.json")
    incheon = json.loads((ROOT / "reference/incheon-dongs.json").read_text(encoding="utf-8"))
    entries = {code: [] for code, _, _ in REGIONS}
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for hospitals in pool.map(extract, manifest["regions"]):
            for h in hospitals:
                address = h["address"].split(",")[0].strip()
                parts = address.split()
                if not parts: continue
                province = {"광주광역시":"전남광주통합특별시","전라남도":"전남광주통합특별시",
                            "강원도":"강원특별자치도","전라북도":"전북특별자치도"}.get(parts[0], parts[0])
                if province == "인천광역시" and parts[1] in ("동구","서구","중구"):
                    dong = re.search(r"\(([가-힣0-9]+)[, )]",h["address"])
                    if parts[1] == "동구":
                        parts[1] = "제물포구"
                    elif dong and dong[1] in incheon:
                        parts[1] = incheon[dong[1]]
                    else:
                        continue
                for code, prov, district in REGIONS:
                    if prov != province: continue
                    if prov != "세종특별자치시" and parts[1:1+len(district.split())] != district.split(): continue
                    entries[code].append([h["id"],h["name"],address,round(h["lat"],7),round(h["lng"],7)])
    folder = ROOT / "reference/hospitals"
    folder.mkdir(exist_ok=True)
    for code, rows in entries.items():
        rows.sort(key=lambda row:(row[1],row[2]))
        data=json.dumps(rows,ensure_ascii=False,separators=(",",":")).encode()
        (folder / (code+".json.gz")).write_bytes(gzip.compress(data,mtime=0))
    print("Unique facilities:",len({r[0] for rows in entries.values() for r in rows}),
          "districts:",sum(bool(rows) for rows in entries.values()),"of",len(entries))
    print("Empty districts:",[district for code,_,district in REGIONS if not entries[code]])

if __name__ == "__main__":
    main()
