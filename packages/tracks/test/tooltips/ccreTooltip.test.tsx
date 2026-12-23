import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ccreFields } from "../../src/ccre/fields";
import { CcreBigBedTooltip } from "../../src/ccre/tooltip";

describe("cCRE BigBed tooltip", () => {
  it("shows the classification's name and a title swatch using the row color", () => {
    const markup = renderToStaticMarkup(
      <CcreBigBedTooltip
        item={{
          chromosome: "chr12",
          start: 53_322_309,
          end: 53_322_659,
          fields: [],
          name: "EH38E4064164",
          score: 0,
          strand: ".",
          thickStart: 53_322_309,
          thickEnd: 53_322_659,
          color: "rgb(255,167,0)",
          ccreClass: "pELS",
        }}
        context={{
          type: "ccre-bigbed",
          base: {
            id: "ccres",
            title: "cCREs",
            display: "dense",
            height: 12,
            color: "#4b9560",
          },
          config: { url: "YOUR_URL_HERE", rowHeight: 12 },
          metadata: {},
        }}
      />,
    );

    expect(markup).toContain('fill="rgb(255,167,0)"');
    expect(markup).toContain("EH38E4064164");
    expect(markup).toContain("Classification");
    expect(markup).toContain("Proximal Enhancer");
    expect(markup).not.toContain("pELS");
    expect(markup).toContain("chr12:53,322,310-53,322,659");
  });

  it.each([
    ["Low-DNase", "Low CA"],
    ["CA-only", "CA"],
    ["CA-CTCF", "CA-CTCF"],
    ["High-H3K27ac", "High-H3K27ac"],
  ])("shows the biosample class %s as %s", (ccreClass, name) => {
    const fields = ccreFields({
      chromosome: "chr12",
      start: 53_322_309,
      end: 53_322_659,
      fields: [],
      name: "EH38E4064164",
      score: 0,
      strand: ".",
      thickStart: 53_322_309,
      thickEnd: 53_322_659,
      color: "rgb(255,167,0)",
      ccreClass,
    });

    expect(fields.rows?.[0]).toEqual({ label: "Classification", value: name });
  });
});
