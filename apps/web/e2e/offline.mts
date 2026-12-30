import { readFileSync } from "node:fs";
import type { BrowserContext, Page } from "@playwright/test";

// The hosted Clerk script is the external boundary. React's ClerkProvider and
// the server proxy both read the identity of the same signed cookie.
function loadClerk() {
  const token = document.cookie
    .split("; ")
    .find((part) => part.startsWith("__session="))
    ?.split("=")[1];
  const claims =
    token && JSON.parse(atob(token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/")));
  const user = claims ? { id: claims.sub } : null;
  const session = claims
    ? {
        id: claims.sid,
        user,
        status: "active",
        lastActiveToken: { jwt: { claims } },
        getToken: async () => token,
      }
    : null;
  const resources = {
    user,
    session,
    organization: null,
    client: { activeSessions: session ? [session] : [] },
  };
  Object.assign(window, {
    Clerk: {
      ...resources,
      __internal_lastEmittedResources: resources,
      loaded: true,
      status: "ready",
      isSignedIn: Boolean(user),
      on(event: string, listener: (status: string) => void) {
        if (event === "status") listener("ready");
      },
      off() {},
      addListener(listener: (value: typeof resources) => void) {
        listener(resources);
        return () => {};
      },
      __internal_updateProps() {},
      mountUserAvatar(node: HTMLElement) {
        node.textContent = "T";
      },
      unmountUserAvatar() {},
      signOut() {
        for (const name of ["__session", "__client_uat"])
          document.cookie = `${name}=; Path=/; Max-Age=0`;
        location.assign("/browser");
      },
    },
  });
}

const readerFixtures = new URL("../../../packages/reader/test/fixtures/", import.meta.url);
const files = new Map<string, Uint8Array>([
  [
    "https://users.wenglab.org/niship/gencodefiles/human.gencode.v50.basic.annotation.bb",
    readFileSync(new URL("../test/fixtures/genes.bb", import.meta.url)),
  ],
  [
    "https://downloads.wenglab.org/GRCh38-cCREs.DCC.bigBed",
    readFileSync(new URL("../test/fixtures/ccres.bb", import.meta.url)),
  ],
  ["https://data.example.test/signal.bw", readFileSync(new URL("bigwig/basic.bw", readerFixtures))],
  ["https://data.example.test/peaks.bb", readFileSync(new URL("bigbed/basic.bb", readerFixtures))],
]);

/** Only the workspace itself reaches the network. Serve genuine HTTP byte ranges to the readers. */
export async function offline(context: BrowserContext) {
  await context.route(
    (url) => url.hostname !== "localhost",
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.hostname === "clerk.example.test" && request.resourceType() === "script") {
        return route.fulfill({
          contentType: "application/javascript",
          body: url.pathname.includes("clerk-js") ? `(${loadClerk.toString()})()` : "",
        });
      }
      // The search box also asks NLM for gene synonyms.
      if (
        url.origin === "https://clinicaltables.nlm.nih.gov" &&
        url.pathname === "/api/ncbi_genes/v3/search"
      ) {
        return route.fulfill({ json: [0, [], null, []] });
      }
      const bytes = files.get(url.href);
      const range = /^bytes=(\d+)-(\d+)$/.exec(request.headers().range ?? "");
      if (!bytes || !range) return route.abort("blockedbyclient");
      const start = Number(range[1]);
      const end = Math.min(Number(range[2]), bytes.length - 1);
      if (start > end) return route.fulfill({ status: 416 });
      return route.fulfill({
        status: 206,
        contentType: "application/octet-stream",
        headers: {
          "Content-Range": `bytes ${start}-${end}/${bytes.length}`,
          "Access-Control-Expose-Headers": "Content-Range",
        },
        body: Buffer.from(bytes.subarray(start, end + 1)),
      });
    },
  );
}

// Playwright CLI's initPage entry point.
export default async function initPage({ page }: { page: Page }) {
  await offline(page.context());
}
