"""Prepare the mm10 RepeatMasker BED files from UCSC's current table dumps."""

import argparse
from collections import defaultdict
import gzip
from itertools import groupby
from pathlib import Path


def rows(path: Path):
    with gzip.open(path, "rt", encoding="ascii") as table:
        for line in table:
            yield line.rstrip("\n").split("\t")[1:]  # Drop the SQL bin column.


def describe(fragment: list[str]) -> str:
    sw, div, deletion, insertion, chrom, start, end, left, strand, name, *repeat = fragment
    repeat_class, family, rep_start, rep_end, rep_left, repeat_id = repeat
    label = repeat_class if repeat_class == family else f"{repeat_class}/{family}"
    if strand == "-":
        strand, rep_start = "C", f"({rep_start})"
    else:
        rep_left = f"({rep_left})"
    return (
        f"{sw} {int(div) / 10} {int(deletion) / 10} {int(insertion) / 10} "
        f"{chrom} {int(start) + 1} {end} ({abs(int(left))}) {strand} {name} {label} "
        f"{rep_start} {rep_end} {rep_left} {repeat_id}"
    )


def joined_row(row: list[str], fragments: list[list[str]]) -> list[str]:
    chrom, start, end, name, score, strand, *alignment = row
    thick_start, thick_end, reserved, count, sizes, offsets, repeat_id = alignment
    start, end, thick_start, thick_end = map(int, (start, end, thick_start, thick_end))
    blocks = list(map(int, sizes.rstrip(",").split(",")))
    positions = list(map(int, offsets.rstrip(",").split(",")))
    if len(blocks) != len(positions) or len(blocks) != int(count):
        raise ValueError(f"Invalid block count for {chrom} repeat {repeat_id}")
    aligned = [
        (start + offset, start + offset + size)
        for size, offset in zip(blocks, positions)
        if offset != -1
    ]

    # Missing alignments and offsets below -1 require rebuilding the aligned blocks.
    # Keep the unaligned consensus lengths, including negative lengths for overlaps.
    if not aligned or min(positions) < -1:
        aligned = [(int(part[5]), int(part[6])) for part in fragments] or [(thick_start, thick_end)]
        start = min(start, aligned[0][0])
        rebuilt = []
        positions = []
        for index, (a, b) in enumerate(aligned):
            rebuilt.extend((blocks[2 * index], b - a))
            positions.extend((-1, a - start))
        blocks = [*rebuilt, blocks[-1]]
        positions.append(-1)

    thick_start = min(thick_start, min(a for a, _ in aligned))
    thick_end = max(thick_end, max(b for _, b in aligned))
    # The mm10 chr8 ID_B1 record starts one base after its first aligned fragment.
    if chrom == "chr8" and repeat_id == "3929263" and start == thick_start + 1:
        start = thick_start
        positions = [-1, 0, -1, 76, -1]

    if not 0 <= start <= thick_start < thick_end <= end or not all(
        thick_start <= start + offset < start + offset + size <= thick_end
        for size, offset in zip(blocks, positions)
        if offset != -1
    ):
        raise ValueError(f"Invalid alignment for {chrom} repeat {repeat_id}")
    description = ",".join(map(describe, fragments)) or (
        f"{name} {chrom}:{thick_start + 1}-{thick_end} {strand} {repeat_id}"
    )
    return [
        chrom, str(start), str(end), name, str((int(score) + 5) // 10), strand,
        str(thick_start), str(thick_end), reserved, str(len(blocks)),
        ",".join(map(str, blocks)), ",".join(map(str, positions)), repeat_id, description,
    ]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Directory with both mm10 table dumps")
    directory = parser.parse_args().directory
    standard = rows(directory / "rmskOutCurrent.txt.gz")
    joined = rows(directory / "rmskJoinedCurrent.txt.gz")
    # UCSC groups both dumps by chromosome. Hold only one chromosome's fragments at a time.
    groups = iter(groupby(joined, lambda row: row[0]))
    current = next(groups, None)
    with (directory / "standard.bed").open("w") as standard_bed, (
        directory / "joined.bed"
    ).open("w") as joined_bed:
        for chrom, records in groupby(standard, lambda row: row[4]):
            fragments = defaultdict(list)
            for row in records:
                sw, div, deletion, insertion, _, start, end, left, strand, name, *rest = row
                bed = [
                    chrom, start, end, name, str(min(int(sw), 1000)), strand,
                    sw, div, deletion, insertion, left, *rest,
                ]
                standard_bed.write("\t".join(bed) + "\n")
                fragments[row[-1]].append(row)
            if current is None or current[0] != chrom:
                continue
            for row in current[1]:
                bed = joined_row(row, fragments.pop(row[-1], []))
                joined_bed.write("\t".join(bed) + "\n")
            current = next(groups, None)
    if current is not None:
        raise ValueError(f"Unmatched joined chromosome {current[0]}")


if __name__ == "__main__":
    main()
