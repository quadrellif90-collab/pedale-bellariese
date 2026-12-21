import { describe, expect, it } from "vitest";
import { getStorageConfiguration } from "../src/lib/storage-config";

const VALID_ENV = {
  S3_ENDPOINT: "https://yfevncleekmwuxxfvjja.storage.supabase.co/storage/v1/s3",
  S3_REGION: "eu-central-1",
  S3_ACCESS_KEY_ID: "access-key-id",
  S3_SECRET_ACCESS_KEY: "secret-access-key",
  S3_BUCKET: "pedale-bellariese-files",
};

describe("getStorageConfiguration", () => {
  it("legge endpoint, regione e credenziali dall'ambiente", () => {
    const result = getStorageConfiguration(VALID_ENV);
    expect(result.missing).toEqual([]);
    expect(result.config).toEqual({
      endpoint: "https://yfevncleekmwuxxfvjja.storage.supabase.co/storage/v1/s3",
      region: "eu-central-1",
      accessKeyId: "access-key-id",
      secretAccessKey: "secret-access-key",
      bucket: "pedale-bellariese-files",
      forcePathStyle: true,
    });
  });

  it("toglie la barra finale dell'endpoint e rispetta S3_FORCE_PATH_STYLE", () => {
    const result = getStorageConfiguration({
      ...VALID_ENV,
      S3_ENDPOINT: "https://storage.example.com/s3/",
      S3_FORCE_PATH_STYLE: "false",
    });
    expect(result.config?.endpoint).toBe("https://storage.example.com/s3");
    expect(result.config?.forcePathStyle).toBe(false);
  });

  it("elenca le credenziali mancanti senza restituire valori", () => {
    const result = getStorageConfiguration({});
    expect(result.config).toBeNull();
    expect(result.missing).toEqual(["S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]);
  });

  it("usa i valori pubblici predefiniti per endpoint, regione e bucket quando l'ambiente non li fornisce", () => {
    const result = getStorageConfiguration({
      S3_ACCESS_KEY_ID: "access-key-id",
      S3_SECRET_ACCESS_KEY: "secret-access-key",
    });
    expect(result.missing).toEqual([]);
    expect(result.config?.endpoint).toBe("https://yfevncleekmwuxxfvjja.storage.supabase.co/storage/v1/s3");
    expect(result.config?.region).toBe("eu-west-2");
    expect(result.config?.bucket).toBe("pedale-bellariese-files");
  });

  it("rifiuta endpoint e nomi bucket malformati", () => {
    const result = getStorageConfiguration({
      ...VALID_ENV,
      S3_ENDPOINT: "non-un-url",
      S3_BUCKET: "../private",
    });
    expect(result.config).toBeNull();
    expect(result.missing).toEqual(["S3_ENDPOINT (formato non valido)", "S3_BUCKET (formato non valido)"]);
  });
});
