import { describe, expect, it } from "vitest";
import { getR2Configuration } from "../src/lib/r2-config";

const VALID_ENV = {
  CLOUDFLARE_R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  CLOUDFLARE_R2_ACCESS_KEY_ID: "access-key-id",
  CLOUDFLARE_R2_SECRET_ACCESS_KEY: "secret-access-key",
  CLOUDFLARE_R2_BUCKET: "pedale-bellariese-files",
};

describe("getR2Configuration", () => {
  it("costruisce endpoint S3 nella giurisdizione UE", () => {
    const result = getR2Configuration(VALID_ENV);
    expect(result.missing).toEqual([]);
    expect(result.config).toEqual({
      accountId: "0123456789abcdef0123456789abcdef",
      accessKeyId: "access-key-id",
      secretAccessKey: "secret-access-key",
      bucket: "pedale-bellariese-files",
      endpoint: "https://0123456789abcdef0123456789abcdef.eu.r2.cloudflarestorage.com",
    });
  });

  it("elenca i nomi delle credenziali mancanti senza restituire valori", () => {
    const result = getR2Configuration({});
    expect(result.config).toBeNull();
    expect(result.missing).toEqual([
      "CLOUDFLARE_R2_ACCOUNT_ID",
      "CLOUDFLARE_R2_ACCESS_KEY_ID",
      "CLOUDFLARE_R2_SECRET_ACCESS_KEY",
      "CLOUDFLARE_R2_BUCKET",
    ]);
  });

  it("rifiuta account ID e nomi bucket malformati", () => {
    const result = getR2Configuration({
      ...VALID_ENV,
      CLOUDFLARE_R2_ACCOUNT_ID: "not-an-account-id",
      CLOUDFLARE_R2_BUCKET: "../private",
    });
    expect(result.config).toBeNull();
    expect(result.missing).toEqual([
      "CLOUDFLARE_R2_ACCOUNT_ID (formato non valido)",
      "CLOUDFLARE_R2_BUCKET (formato non valido)",
    ]);
  });
});
