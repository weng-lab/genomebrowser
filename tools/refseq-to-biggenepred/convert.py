"""Convert the UCSC RefSeq All and Curated table dumps to BigGenePred BigBeds."""

import argparse
import gzip
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from urllib.request import urlopen

TABLES = ("ncbiRefSeqCurated", "ncbiRefSeq")


def source_file(name: str, url: str, work: Path, source_dir: Path | None) -> Path:
    if source_dir is not None and (source_dir / name).is_file():
        return source_dir / name
    path = work / name
    with urlopen(url, timeout=60) as response, path.open("wb") as output:
        shutil.copyfileobj(response, output)
    return path


def prepare_gene_pred(table: Path, output: Path) -> int:
    rows = 0
    with gzip.open(table, "rt", encoding="utf-8") as source, output.open("w", encoding="utf-8") as dest:
        for rows, line in enumerate(source, start=1):
            fields = line.rstrip("\r\n").split("\t")
            if len(fields) != 16 or not fields[0].isdigit():
                raise ValueError(f"{table.name}:{rows}: expected bin and 15 genePredExt columns")
            dest.write("\t".join(fields[1:]) + "\n")
    if rows == 0:
        raise ValueError(f"{table.name} has no transcript rows")
    return rows


def normalize_big_gene_pred(source: Path, output: Path) -> None:
    with source.open(encoding="utf-8") as records, output.open("w", encoding="utf-8") as dest:
        for line_number, line in enumerate(records, start=1):
            fields = line.rstrip("\r\n").split("\t")
            if len(fields) != 20:
                raise ValueError(f"{source.name}:{line_number}: expected 20 BigGenePred columns")
            # genePred rows give frames in genomic order. The renderer expects transcript order.
            if fields[5] == "-":
                frames = fields[15].rstrip(",").split(",")
                fields[15] = ",".join(reversed(frames)) + ","
            # The converter uses the accession for geneName. Group isoforms by the gene symbol.
            fields[17] = fields[18] or fields[3]
            dest.write("\t".join(fields) + "\n")


def convert(table: str, inputs: dict[str, Path], sizes: Path, work: Path) -> tuple[Path, int]:
    gene_pred = work / f"{table}.gp"
    built = work / f"{table}.unsorted.bed"
    normalized = work / f"{table}.normalized.bed"
    sorted_bed = work / f"{table}.bed"
    big_bed = work / f"{table}.bb"
    count = prepare_gene_pred(inputs[f"{table}.txt.gz"], gene_pred)
    subprocess.run(["genePredToBigGenePred", str(gene_pred), str(built)], check=True)
    normalize_big_gene_pred(built, normalized)
    with sorted_bed.open("wb") as output:
        subprocess.run(
            ["sort", "-k1,1", "-k2,2n", str(normalized)],
            stdout=output,
            env={**os.environ, "LC_ALL": "C"},
            check=True,
        )
    subprocess.run(
        [
            "bedToBigBed", "-type=bed12+8", "-tab", f"-as={inputs['bigGenePred.as']}",
            str(sorted_bed), str(sizes), str(big_bed),
        ],
        check=True,
    )
    return big_bed, count


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output_dir", type=Path, help="Directory for the two generated .bb files")
    parser.add_argument("--assembly", choices=("hg38", "mm10"), default="hg38", help="UCSC assembly (default: hg38)")
    parser.add_argument("--source-dir", type=Path, help="Reuse downloads for the selected assembly from this folder")
    args = parser.parse_args()
    for tool in ("genePredToBigGenePred", "bedToBigBed", "sort"):
        if shutil.which(tool) is None:
            parser.error(f"{tool} must be available on PATH")

    database = f"https://hgdownload.soe.ucsc.edu/goldenPath/{args.assembly}/database"
    sources = {
        "ncbiRefSeq.txt.gz": f"{database}/ncbiRefSeq.txt.gz",
        "ncbiRefSeqCurated.txt.gz": f"{database}/ncbiRefSeqCurated.txt.gz",
        "chromInfo.txt.gz": f"{database}/chromInfo.txt.gz",
        "bigGenePred.as": "https://genome.ucsc.edu/goldenPath/help/examples/bigGenePred.as",
    }
    args.output_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=args.output_dir, prefix=".refseq-build-") as temporary:
        work = Path(temporary)
        inputs = {
            name: source_file(name, url, work, args.source_dir) for name, url in sources.items()
        }
        # UCSC chromInfo includes alternate and patch sequences present in RefSeq.
        sizes = work / f"{args.assembly}.chrom.sizes"
        with gzip.open(inputs["chromInfo.txt.gz"], "rt", encoding="utf-8") as records:
            with sizes.open("w", encoding="utf-8") as dest:
                for line in records:
                    chrom, size, _ = line.split("\t", 2)
                    dest.write(f"{chrom}\t{size}\n")
        outputs = [convert(table, inputs, sizes, work) for table in TABLES]
        for source, count in outputs:
            output = args.output_dir / source.name
            source.replace(output)
            print(f"{output}: {count:,} transcripts")


if __name__ == "__main__":
    main()
