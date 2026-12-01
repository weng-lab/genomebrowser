import { getScreenGraphql } from "../../../composition/server";

export function POST(request: Request) {
  return getScreenGraphql()(request);
}
