export type BigLollyDisplay = "dense" | "squish" | "pack" | "full";

export const axisFontHeight = 14;

export function bigLollyHeight(height: number, display: BigLollyDisplay) {
  switch (display) {
    case "dense":
      return axisFontHeight;
    case "squish":
      return Math.floor(height / 2);
    case "pack":
      return Math.floor(height / 1.5);
    case "full":
      return height;
  }
}
