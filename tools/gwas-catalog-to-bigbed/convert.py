"""Convert the UCSC hg38 gwasCatalog table dump to an indexed BigBed."""

import argparse
import gzip
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from urllib.request import urlopen

UCSC = "https://hgdownload.soe.ucsc.edu/goldenPath/hg38"
TABLE_URL = f"{UCSC}/database/gwasCatalog.txt.gz"
SIZES_URL = f"{UCSC}/bigZips/hg38.chrom.sizes"
SCHEMA = Path(__file__).with_name("gwasCatalog.as")


def download(url: str, path: Path) -> Path:
    with urlopen(url, timeout=90) as source, path.open("wb") as target:
        shutil.copyfileobj(source, target)
    return path


def write_bed(source: Path, bed: Path) -> int:
    count = 0
    with gzip.open(source, "rt", encoding="utf-8") as table, bed.open(
        "w", encoding="utf-8"
    ) as dest:
        for count, line in enumerate(table, start=1):
            columns = line.rstrip("\r\n").split("\t")
            if len(columns) != 23 or not columns[0].isdigit():
                raise ValueError(f"{source.name}:{count}: expected bin and 22 GWAS Catalog columns")
            dest.write("\t".join(columns[1:]) + "\n")
    if not count:
        raise ValueError(f"{source.name} has no GWAS associations")
    return count


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Path for the generated hg38 .bb file")
    parser.add_argument("--input", type=Path, help="Local copy of UCSC's gwasCatalog.txt.gz")
    parser.add_argument("--chrom-sizes", type=Path, help="Local copy of UCSC's hg38.chrom.sizes")
    args = parser.parse_args()

    for tool in ("sort", "bedToBigBed"):
        if not shutil.which(tool):
            parser.error(f"{tool} must be available on PATH")

    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=args.output.parent, prefix=".gwas-catalog-build-") as tmp:
        work = Path(tmp)
        source = args.input or download(TABLE_URL, work / "gwasCatalog.txt.gz")
        sizes = args.chrom_sizes or download(SIZES_URL, work / "hg38.chrom.sizes")
        bed = work / "gwasCatalog.bed"
        count = write_bed(source, bed)
        sorted_bed = work / "gwasCatalog.sorted.bed"
        with sorted_bed.open("wb") as dest:
            subprocess.run(
                ["sort", "-s", "-k1,1", "-k2,2n", str(bed)],
                stdout=dest,
                env={**os.environ, "LC_ALL": "C"},
                check=True,
            )
        built = work / "gwasCatalog.bb"
        subprocess.run(
            ["bedToBigBed", "-tab", "-type=bed4+18", f"-as={SCHEMA}", str(sorted_bed), str(sizes), str(built)],
            check=True,
        )
        built.replace(args.output)
    print(f"{args.output}: {count:,} associations")


if __name__ == "__main__":
    main()
