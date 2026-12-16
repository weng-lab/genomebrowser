import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { singleRecordBigBed } from "./bigBed";
import { serveRanges } from "./rangeHost";

export const exampleBigRmsk = new Uint8Array(
  readFileSync(new NodeURL("./bigRmskExample.bb", import.meta.url)),
);

export function serveBigRmsk(bytes = exampleBigRmsk) {
  return serveRanges(() => bytes);
}

export const singleRepeatFile = singleRecordBigBed;

export const joinedRepeatColumns = [
  "L1#LINE/L1",
  "242",
  "-",
  "110",
  "170",
  "0",
  "5",
  "10,20,-5,20,30,",
  "-1,10,-1,50,-1,",
  "7",
  "RepeatMasker annotation",
];
