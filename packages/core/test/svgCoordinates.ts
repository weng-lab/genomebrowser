/** jsdom has no SVG screen transform. Give pointer and tooltip tests the same pixel scale. */
export function installSvgCoordinates(svg: SVGSVGElement, scale = 1) {
  const matrix = (factor: number) => ({ a: factor, b: 0, c: 0, d: factor, e: 0, f: 0 });
  Object.assign(svg, {
    getScreenCTM: () => ({ ...matrix(scale), inverse: () => matrix(1 / scale) }),
    createSVGPoint: () => ({
      x: 0,
      y: 0,
      matrixTransform({ a, d }: DOMMatrix) {
        return { x: this.x * a, y: this.y * d };
      },
    }),
  });
}
