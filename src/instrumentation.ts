export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { isDataConfigured } = await import("./lib/data/bootstrap");
    if (!isDataConfigured()) return;
    const { ensureDataReady } = await import("./lib/data/bootstrap");
    // Avvia il bootstrap senza bloccare l'avvio del server: le pagine lo attenderanno se serve.
    void ensureDataReady()
      .then(async () => {
        // Riallineamento in background di cron, webhook Telegram e webhook email.
        // Con throttle: non più di una volta ogni 6 ore per istanza/avvio.
        const { syncAllServices } = await import("./lib/services-sync");
        await syncAllServices({ force: false, throttleMs: 6 * 60 * 60 * 1000 });
      })
      .catch((error) => console.warn("[instrumentation] allineamento servizi:", error));
  } catch (error) {
    console.warn("[instrumentation]", error);
  }
}