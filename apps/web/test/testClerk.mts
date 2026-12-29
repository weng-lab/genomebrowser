import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  type KeyObject,
} from "node:crypto";

const frontendApi = "clerk.example.test";

/** Only the public key reaches Next. The real proxy and auth() verify each request. */
export function testClerk(signingKey?: string) {
  const privateKey = signingKey
    ? createPrivateKey(signingKey)
    : generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
  const publicKey = createPublicKey(privateKey);
  return {
    privateKey,
    env: {
      NEXT_PUBLIC_CLERK_TELEMETRY_DISABLED: "1",
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: `pk_test_${btoa(`${frontendApi}$`)}`,
      CLERK_SECRET_KEY: "sk_test_offline",
      CLERK_JWT_KEY: publicKey.export({ type: "spki", format: "pem" }).toString(),
    },
  };
}

export function sessionToken(userId: string, key: KeyObject | string, azp?: string) {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const claims = {
    sub: userId,
    sid: `sess_${userId}`,
    iss: `https://${frontendApi}`,
    iat: now,
    nbf: now - 5,
    // The offline Clerk client can't refresh a token during a long verify-web session.
    exp: now + 24 * 60 * 60,
    azp,
  };
  const content = `${encode({ alg: "RS256", typ: "JWT" })}.${encode(claims)}`;
  return `${content}.${sign("sha256", Buffer.from(content), key).toString("base64url")}`;
}

export function sessionCookies(userId: string | null, key: KeyObject | string, origin: string) {
  // Clerk otherwise redirects even signed-out document requests to a hosted handshake.
  const cookies = [{ name: "__clerk_db_jwt", value: "development-browser" }];
  if (userId) {
    cookies.push(
      { name: "__session", value: sessionToken(userId, key, origin) },
      { name: "__client_uat", value: String(Math.floor(Date.now() / 1000) - 10) },
    );
  }
  return cookies.map((cookie) => ({
    ...cookie,
    domain: new URL(origin).hostname,
    path: "/",
    httpOnly: false,
    expires: -1,
    secure: false,
    sameSite: "Lax" as const,
  }));
}
