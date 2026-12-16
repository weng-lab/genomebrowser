import { serveRanges } from "./rangeHost";
export { requestUrl } from "./rangeHost";
import { standardRepeatFile } from "./repeatMaskerStandard";
import { singleRepeatFile, joinedRepeatColumns } from "./bigRmsk";
export const sources = {
  standard: "https://users.wenglab.org/niship/hg38_ucsc_std_rmsk.bb",
  joined: "https://users.wenglab.org/niship/hg38_rmsk.bb",
};
export function serveRepeatMasker(
  standard = standardRepeatFile,
  joined = singleRepeatFile(joinedRepeatColumns),
) {
  return serveRanges((url) => {
    if (url === sources.standard) {
      return standard;
    }
    if (url === sources.joined) {
      return joined;
    }
    throw new Error(`Unexpected source: ${url}`);
  });
}
