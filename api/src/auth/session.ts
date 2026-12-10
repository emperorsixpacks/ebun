import { SignJWT, jwtVerify } from "jose";

const key = (s: string) => new TextEncoder().encode(s);

export const signSession = (secret: string, telegramId: number) =>
  new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(String(telegramId)).setIssuedAt().setExpirationTime("2h").sign(key(secret));

export async function verifySession(secret: string, token: string): Promise<number> {
  const { payload } = await jwtVerify(token, key(secret), { algorithms: ["HS256"] });
  const id = Number(payload.sub);
  if (!Number.isSafeInteger(id)) throw new Error("Bad subject");
  return id;
}
