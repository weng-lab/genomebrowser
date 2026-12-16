import { readerFixture } from "./rangeHost";

export const standardRepeatFile = readerFixture("bigbed/repeatmasker.bb");
export { serveBigRmsk as serveRepeats } from "./bigRmsk";
