table gap
"Gaps in the reference assembly"
(
    string chrom;        "Reference chromosome"
    uint chromStart;     "Zero-based start"
    uint chromEnd;       "Exclusive end"
    int ix;              "AGP component number"
    char[1] n;           "AGP gap code"
    uint size;           "Length in bases"
    string type;         "Gap type"
    string bridge;       "Whether the gap is bridged"
)
