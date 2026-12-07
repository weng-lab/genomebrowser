import { getScreenGraphql } from "../../../server";

export function POST(request: Request) {
  return getScreenGraphql()(request);
}
