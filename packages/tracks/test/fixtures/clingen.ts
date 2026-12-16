import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { serveNamedBigBeds } from "./rangeHost";

export const clinGenFiles = Object.fromEntries(
  ["clinGenHaplo", "clinGenTriplo", "clinGenGeneDisease", "clinGenCspec"].map((name) => [
    name,
    new Uint8Array(readFileSync(new NodeURL(`./clingen/${name}.bb`, import.meta.url))),
  ]),
);

export function serveClinGen(files = clinGenFiles) {
  return serveNamedBigBeds(files);
}
