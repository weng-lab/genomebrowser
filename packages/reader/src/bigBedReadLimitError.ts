/** A bounded BigBed read would exceed the caller's record or compressed byte budget. */
export class BigBedReadLimitError extends Error {
  constructor(readonly resource: "records" | "data bytes") {
    super(`BigBed query exceeds its limit for ${resource}.`);
    this.name = "BigBedReadLimitError";
  }
}
