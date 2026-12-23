"""소상공인시장진흥공단 상가(상권)정보 2026-09-30 → 카페·디저트 JSONL.

https://www.data.go.kr/data/15083033/fileData.do
Python 3.11+ 표준 라이브러리. 저장소 루트에서 실행.
python scripts/extract.py --archive tmp/geo/store.zip --output tmp/geo/cafes.jsonl
ZIP 파일이 없으면 공공데이터포털에서 자동으로 다운로드한다.
"""
import argparse
import csv
import hashlib
import io
import json
import shutil
import urllib.request
from collections import Counter
from pathlib import Path
from zipfile import ZipFile

SOURCE = "https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=FILE_000000007751774&fileDetailSn=1"
SHA256 = "c83b30e7a1d1144864a91d0e1818abf360f565972878d6e3c88d75ceafe2286a"
CATEGORIES = {
    "I21201": "카페",
    "I21001": "빵/도넛",
    "I21002": "떡/한과",
    "I21008": "아이스크림/빙수",
}


def verify(path):
    with path.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != SHA256:
            raise ValueError(f"{path} 원본 체크섬이 2026-09-30 ZIP과 다릅니다.")


def fetch(path):
    if path.exists():
        verify(path)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(".zip.part")
    with urllib.request.urlopen(SOURCE, timeout=180) as response, part.open("wb") as out:
        shutil.copyfileobj(response, out)
    verify(part)
    part.replace(path)


def clean(value):
    return " ".join(value.split()).replace("세종특별자치시 세종특별자치시 ", "세종특별자치시 ")


def records(stream, stats):
    reader = csv.reader(stream)
    header = next(reader)
    code = header.index("상권업종소분류코드")
    for row in reader:
        if not row:
            continue
        if len(row) != len(header):
            raise ValueError(f"{reader.line_num}행에서 열 수 불일치")
        stats["total"] += 1
        if row[code] not in CATEGORIES:
            continue
        item = dict(zip(header, row))
        category = CATEGORIES[row[code]]
        if item["상권업종소분류명"].strip() != category:
            raise ValueError(f"{row[code]} 업종명 불일치")
        try:
            lon, lat = float(item["경도"]), float(item["위도"])
        except ValueError:
            stats["invalid_coordinates"] += 1
            continue
        if not (124 <= lon <= 132 and 33 <= lat <= 39):
            stats["invalid_coordinates"] += 1
            continue
        name = clean(item["상호명"])
        jibun = clean(item["지번주소"])
        addr = clean(item["도로명주소"]) or jibun
        if not name or not addr:
            stats["invalid_address_or_name"] += 1
            continue
        yield dict(
            id=item["상가업소번호"], name=name, branch=clean(item["지점명"]),
            addr=addr, lat=round(lat, 7), lon=round(lon, 7), category=category,
            district=item["시군구코드"], districtName=clean(item["시군구명"]),
            province=clean(item["시도명"]), dong=clean(item["법정동명"]), jibun=jibun,
        )


def extract(archive, output):
    fetch(archive)
    output.parent.mkdir(parents=True, exist_ok=True)
    part = output.with_suffix(".jsonl.part")
    stats = Counter()
    provinces, districts, stores = set(), set(), set()
    with ZipFile(archive, metadata_encoding="cp949") as z, part.open("w", encoding="utf-8", newline="\n") as out:
        for filename in z.namelist():
            if not filename.endswith(".csv"):
                continue
            with io.TextIOWrapper(z.open(filename), encoding="utf-8-sig", newline="") as stream:
                for item in records(stream, stats):
                    if item["id"] in stores:
                        raise ValueError(f"중복 상가업소번호 {item['id']}")
                    stores.add(item["id"])
                    districts.add(item["district"])
                    provinces.add(item["province"])
                    stats[item["category"]] += 1
                    out.write(json.dumps(item, ensure_ascii=False, separators=(",", ":")) + "\n")
            print(filename, len(stores), flush=True)
    print(dict(stats), len(provinces), len(districts), len(stores))
    part.replace(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, default=Path("tmp/geo/store.zip"))
    parser.add_argument("--output", type=Path, default=Path("tmp/geo/cafes.jsonl"))
    args = parser.parse_args()
    extract(args.archive, args.output)
