import { getMcpEndpoint } from "../../../composition/server";

// Seconds. Must outlast `longestCommandMs` in platform/commands.ts.
export const maxDuration = 60;

function handle(request: Request) {
  return getMcpEndpoint().fetch(request);
}

export { handle as GET, handle as POST, handle as DELETE };
