export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { isAppwriteConfigured } = await import("./lib/appwrite/server");
    if (!isAppwriteConfigured()) return;
    const { ensureAppReady } = await import("./lib/appwrite/bootstrap");
    // Avvia il bootstrap senza bloccare l'avvio del server: le pagine lo attenderanno se serve.
    void ensureAppReady().catch((error) => console.warn("[instrumentation] bootstrap:", error));
  } catch (error) {
    console.warn("[instrumentation]", error);
  }
}
