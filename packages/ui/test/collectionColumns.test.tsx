import { isValidElement } from "react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { DataGridCellValue, ValueMarkerCell } from "../src/TrackSelect/collection/CollectionCells";
import {
  getCollectionColumns,
  getFieldLabel,
  withValueMarkers,
} from "../src/TrackSelect/collection/collectionColumns";

const catalog = (id: string) => ({ id, fields: ["assay", "biosample"] });

describe("TrackSelect collection columns", () => {
  it("shows the track's ID and title, then each metadata field, labeled by its name", () => {
    const columns = getCollectionColumns(catalog("catalog-a"));

    expect(
      columns.map(({ field, headerName, groupable }) => [field, headerName, groupable]),
    ).toEqual([
      ["id", "ID", false],
      ["title", "Track", false],
      ["assay", "assay", true],
      ["biosample", "biosample", true],
    ]);
  });

  it("labels fields with the host's header overrides", () => {
    const columnOverrides = { "catalog-a": { biosample: { headerName: "Biosample" } } };

    expect(getFieldLabel("catalog-a", "biosample", columnOverrides)).toBe("Biosample");
    expect(getFieldLabel("catalog-b", "biosample", columnOverrides)).toBe("biosample");
    expect(getFieldLabel("catalog-a", "title")).toBe("Track");
    expect(getFieldLabel("catalog-a", "constructor")).toBe("constructor");
  });

  it("adds the default value renderer to generated columns", () => {
    const columns = getCollectionColumns(catalog("catalog-a"));
    const assayColumn = columns.find((column) => column.field === "assay");
    const rendered = assayColumn?.renderCell?.({
      value: "ATAC",
      formattedValue: "Assay: ATAC",
    } as never);

    expect(assayColumn?.renderCell).toBeTypeOf("function");
    expect(rendered).toSatisfy(isValidElement);
    expect(getElementType(rendered)).toBe(DataGridCellValue);
    expect(getElementProps<{ value: unknown }>(rendered).value).toBe("Assay: ATAC");
  });

  it("applies overrides by collection and field", () => {
    const renderCell = () => "custom cell";
    const columnOverrides = {
      "catalog-a": {
        assay: { width: 220, renderCell },
        missing: { width: 500 },
      },
      "catalog-b": {
        assay: { width: 300 },
      },
    };

    const collectionAColumns = getCollectionColumns(catalog("catalog-a"), columnOverrides);
    const collectionBColumns = getCollectionColumns(catalog("catalog-b"), columnOverrides);
    const collectionCColumns = getCollectionColumns(catalog("catalog-c"), columnOverrides);

    expect(collectionAColumns.find((column) => column.field === "assay")).toMatchObject({
      width: 220,
      renderCell,
    });
    expect(collectionAColumns.find((column) => column.field === "assay")?.flex).toBeUndefined();
    expect(collectionBColumns.find((column) => column.field === "assay")?.width).toBe(300);
    expect(collectionCColumns.find((column) => column.field === "assay")?.width).toBeUndefined();
    expect(collectionAColumns.some((column) => column.field === "missing")).toBe(false);
  });
});

describe("DataGridCellValue", () => {
  it("renders empty nullish values with ellipsis and tooltip behavior", () => {
    const tooltip = DataGridCellValue({ value: null });
    const tooltipProps = getElementProps<{ title: string; children: ReactNode }>(tooltip);
    const valueProps = getElementProps<{
      children: string;
      sx: Record<string, unknown>;
    }>(tooltipProps.children);

    expect(tooltipProps.title).toBe("");
    expect(valueProps.children).toBe("");
    expect(valueProps.sx).toMatchObject({
      minWidth: 0,
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    });
  });
});

describe("withValueMarkers", () => {
  const markerColumn = withValueMarkers({
    ATAC: "#02c7b9",
    RNA: { color: "#00aa00" },
  });

  it("normalizes marker colors and uses formatted values for matching", () => {
    const atacCell = markerColumn.renderCell?.({
      value: "atac",
      formattedValue: "ATAC",
    } as never);
    const rnaCell = markerColumn.renderCell?.({ value: "RNA" } as never);

    expect(getElementType(atacCell)).toBe(ValueMarkerCell);
    expect(getElementProps<{ marker: { color: string } }>(atacCell).marker).toEqual({
      color: "#02c7b9",
    });
    expect(getElementProps<{ marker: { color: string } }>(rnaCell).marker).toEqual({
      color: "#00aa00",
    });
  });

  it("renders a square marker and the normal value cell", () => {
    const markerCell = ValueMarkerCell({ value: "ATAC", marker: { color: "#02c7b9" } });
    const markerCellProps = getElementProps<{ children: ReactNode[] }>(markerCell);
    const [marker, valueCell] = markerCellProps.children;

    expect(getElementProps<{ sx: Record<string, unknown> }>(marker).sx).toMatchObject({
      width: 10,
      height: 10,
      backgroundColor: "#02c7b9",
    });
    expect(getElementType(valueCell)).toBe(DataGridCellValue);
    expect(getElementProps<{ value: unknown }>(valueCell).value).toBe("ATAC");
  });

  it("falls back to the normal value cell when no marker matches", () => {
    const rendered = markerColumn.renderCell?.({ value: "WGBS" } as never);
    const markerProps = getElementProps<{
      value: unknown;
      marker: { color: string } | undefined;
    }>(rendered);
    const valueCell = ValueMarkerCell(markerProps);

    expect(markerProps.marker).toBeUndefined();
    expect(getElementType(valueCell)).toBe(DataGridCellValue);
    expect(getElementProps<{ value: unknown }>(valueCell).value).toBe("WGBS");
  });
});

function getElementProps<Props>(node: ReactNode) {
  if (!isValidElement<Props>(node)) {
    throw new Error("Expected a React element");
  }
  return node.props;
}

function getElementType(node: ReactNode) {
  if (!isValidElement(node)) {
    throw new Error("Expected a React element");
  }
  return node.type;
}
