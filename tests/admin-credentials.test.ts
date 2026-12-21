import { afterEach, describe, expect, it } from "vitest";
import { adminCredentials } from "../src/lib/firebase/admin";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

const PEM_BODY =
  "MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7VJTUt9Us8cKjMzEfYyjiWA4R4/M2bS1GB4t7NXp98C3SC6dVMvDuictGeur8+Umq5XOShw1kUaaaaaaa";

describe("adminCredentials", () => {
  it("ricava project_id e client_email dall'intero JSON incollato nella chiave", () => {
    delete process.env.FIREBASE_ADMIN_PROJECT_ID;
    delete process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
    process.env.FIREBASE_ADMIN_PRIVATE_KEY = JSON.stringify({
      project_id: "club-123",
      client_email: "firebase-adminsdk@club-123.iam.gserviceaccount.com",
      private_key: `-----BEGIN PRIVATE KEY-----\n${PEM_BODY}\n-----END PRIVATE KEY-----\n`,
    });
    const creds = adminCredentials();
    expect(creds.projectId).toBe("club-123");
    expect(creds.clientEmail).toBe("firebase-adminsdk@club-123.iam.gserviceaccount.com");
    expect(creds.privateKey).toContain("-----BEGIN PRIVATE KEY-----\n");
  });

  it("ricostruisce il PEM da una chiave incollata su riga unica con spazi al posto degli a capo", () => {
    process.env.FIREBASE_ADMIN_PRIVATE_KEY = `-----BEGIN PRIVATE KEY----- ${PEM_BODY} -----END PRIVATE KEY-----`;
    const creds = adminCredentials();
    expect(creds.privateKey).toContain("-----BEGIN PRIVATE KEY-----\n");
    expect(creds.privateKey).toContain("\n-----END PRIVATE KEY-----\n");
    expect(creds.privateKey.split("\n").length).toBeGreaterThan(3);
    // Il corpo ricostruito non contiene più spazi
    const body = creds.privateKey.replace(/-----[A-Z ]*-----/g, "").replace(/\n/g, "");
    expect(body).toBe(PEM_BODY);
  });

  it("converte i \\n letterali in veri a capo", () => {
    process.env.FIREBASE_ADMIN_PRIVATE_KEY = `-----BEGIN PRIVATE KEY-----\\n${PEM_BODY}\\n-----END PRIVATE KEY-----\\n`;
    const creds = adminCredentials();
    expect(creds.privateKey).toContain("-----BEGIN PRIVATE KEY-----\n");
    expect(creds.privateKey).toContain("\n-----END PRIVATE KEY-----\n");
  });

  it("usa i default pubblici per project ID e service account quando le variabili mancano", () => {
    delete process.env.FIREBASE_ADMIN_PROJECT_ID;
    delete process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
    process.env.FIREBASE_ADMIN_PRIVATE_KEY = `-----BEGIN PRIVATE KEY-----\n${PEM_BODY}\n-----END PRIVATE KEY-----\n`;
    const creds = adminCredentials();
    expect(creds.projectId).toBe("pedale-bellariese");
    expect(creds.clientEmail).toBe("firebase-adminsdk-fbsvc@pedale-bellariese.iam.gserviceaccount.com");
  });
});
