"""Convert UCSC hg38 annotation tables to BigBed."""

import argparse
import gzip
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from urllib.request import urlopen

UCSC = "https://hgdownload.soe.ucsc.edu/goldenPath/hg38"
SCHEMAS = Path(__file__).parent
TABLES = {
    "simpleRepeat": (16, "bed4+12"),
    "gap": (8, "bed3+5"),
    "genomicSuperDups": (29, "bed6+23"),
    "phastConsElements100way": (5, "bed5"),
}
DEFAULT_TABLES = ("simpleRepeat", "gap", "genomicSuperDups")


def download(url: str, path: Path) -> Path:
    with urlopen(url, timeout=90) as source, path.open("wb") as target:
        shutil.copyfileobj(source, target)
    return path


def download_chrom_sizes(work: Path) -> Path:
    # The table downloads include patch scaffolds absent from the bigZips size file.
    chrom_info = download(f"{UCSC}/database/chromInfo.txt.gz", work / "chromInfo.txt.gz")
    sizes = work / "hg38.chrom.sizes"
    with gzip.open(chrom_info, "rt", encoding="utf-8") as source, sizes.open(
        "w", encoding="utf-8"
    ) as target:
        for line in source:
            chrom, size, _ = line.rstrip("\r\n").split("\t", 2)
            target.write(f"{chrom}\t{size}\n")
    return sizes


def write_bed(source: Path, bed: Path, field_count: int) -> int:
    count = 0
    with gzip.open(source, "rt", encoding="utf-8") as table, bed.open(
        "w", encoding="utf-8"
    ) as dest:
        for count, line in enumerate(table, start=1):
            fields = line.rstrip("\r\n").split("\t")
            if len(fields) != field_count + 1 or not fields[0].isdigit():
                raise ValueError(
                    f"{source.name}:{count}: expected bin and {field_count} annotation columns"
                )
            dest.write("\t".join(fields[1:]) + "\n")
    if count == 0:
        raise ValueError(f"{source.name} has no annotations")
    return count


def build_table(
    table: str, source: Path, sizes: Path, work: Path, output: Path
) -> None:
    field_count, bed_type = TABLES[table]
    bed = work / f"{table}.bed"
    count = write_bed(source, bed, field_count)
    sorted_bed = work / f"{table}.sorted.bed"
    with sorted_bed.open("wb") as dest:
        subprocess.run(
            ["sort", "-s", "-k1,1", "-k2,2n", str(bed)],
            stdout=dest,
            env={**os.environ, "LC_ALL": "C"},
            check=True,
        )
    built = work / f"{table}.bb"
    subprocess.run(
        [
            "bedToBigBed",
            "-tab",
            f"-type={bed_type}",
            f"-as={SCHEMAS / (table + '.as')}",
            str(sorted_bed),
            str(sizes),
            str(built),
        ],
        check=True,
    )
    built.replace(output)
    print(f"{output}: {count:,} annotations", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Directory for the hg38 BigBeds")
    parser.add_argument(
        "--table",
        action="append",
        choices=TABLES,
        help="Table to convert. Repeat for multiple tables. Defaults to the three assembly and repeat tables.",
    )
    parser.add_argument("--tables", type=Path, help="Directory containing the selected local table dumps")
    parser.add_argument("--chrom-sizes", type=Path, help="Local hg38.chrom.sizes file")
    args = parser.parse_args()

    for tool in ("sort", "bedToBigBed"):
        if not shutil.which(tool):
            parser.error(f"{tool} must be available on PATH")

    args.output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=args.output, prefix=".ucsc-annotations-") as tmp:
        work = Path(tmp)
        sizes = args.chrom_sizes or download_chrom_sizes(work)
        for table in dict.fromkeys(args.table or DEFAULT_TABLES):
            filename = f"{table}.txt.gz"
            source = (
                args.tables / filename
                if args.tables is not None
                else download(f"{UCSC}/database/{filename}", work / filename)
            )
            build_table(table, source, sizes, work, args.output / f"{table}.hg38.bb")


if __name__ == "__main__":
    main()
