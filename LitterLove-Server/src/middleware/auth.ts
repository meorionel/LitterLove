import { createHash, timingSafeEqual } from "node:crypto";

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

export class ApiKeyAuth {
  private readonly keyHash: Buffer;

  constructor(key: string) {
    if (key.length < 32 || key.length > 4096 || key.trim() !== key || /\s/.test(key)) {
      throw new Error("API_KEY must contain 32 to 4096 characters without whitespace");
    }
    this.keyHash = digest(key);
  }

  verify(value: unknown): boolean {
    return typeof value === "string" && value.length > 0 && value.length <= 4096
      && timingSafeEqual(this.keyHash, digest(value));
  }

  verifyHeaders(headers: Headers): boolean {
    const authorization = headers.get("authorization");
    const apiKey = headers.get("x-api-key");
    if (authorization !== null && !/^Bearer \S+$/i.test(authorization)) return false;
    const bearer = authorization?.slice(7);
    if (bearer !== undefined && apiKey !== null && bearer !== apiKey) return false;
    return this.verify(bearer ?? apiKey);
  }
}
