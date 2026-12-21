import { formatGenomicInterval, sourceText } from "../shared/tooltips";
import type { ProblematicRegion } from "./schema";

export function regionName(item: ProblematicRegion) {
  return sourceText(item.name);
}

export function regionLocation(item: ProblematicRegion) {
  return formatGenomicInterval(item.start, item.end, item.chromosome);
}

export function regionTitle(item: ProblematicRegion) {
  return regionName(item) || regionLocation(item);
}
