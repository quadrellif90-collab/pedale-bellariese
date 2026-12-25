import { describe, expect, it } from "vitest";
import { brevoEmailPayload, emailProviderFromEnv, resendEmailPayload, sendgridEmailPayload } from "../src/lib/email-payload";

const FROM = { email: "noreply@example.it", name: "Pedale Bellariese" };
const MESSAGE = {
  to: "socio@example.it",
  name: "Mario Rossi",
  subject: "Avviso del club",
  html: "<p>Ciao Mario</p>",
  text: "Ciao Mario",
};

describe("provider email", () => {
  it("sceglie SendGrid se presente, poi Brevo, poi Resend, altrimenti nessuno", () => {
    expect(emailProviderFromEnv({ SENDGRID_API_KEY: "sg", BREVO_API_KEY: "br" })).toBe("sendgrid");
    expect(emailProviderFromEnv({ SENDGRID_API_KEY: "sg", BREVO_API_KEY: "br", RESEND_API_KEY: "re" })).toBe("sendgrid");
    expect(emailProviderFromEnv({ SENDGRID_API_KEY: "  ", BREVO_API_KEY: "br" })).toBe("brevo");
    expect(emailProviderFromEnv({ BREVO_API_KEY: "br", RESEND_API_KEY: "re" })).toBe("brevo");
    expect(emailProviderFromEnv({ RESEND_API_KEY: "re" })).toBe("resend");
    expect(emailProviderFromEnv({ BREVO_API_KEY: "br" })).toBe("brevo");
    expect(emailProviderFromEnv({})).toBe("");
    expect(emailProviderFromEnv({ SENDGRID_API_KEY: " ", BREVO_API_KEY: "", RESEND_API_KEY: " " })).toBe("");
  });
});

describe("payload SendGrid", () => {
  it("compone destinatario, mittente, contenuto e oggetto", () => {
    const body = sendgridEmailPayload(MESSAGE, FROM);
    expect(body.from).toEqual(FROM);
    expect(body.subject).toBe("Avviso del club");
    expect(body.personalizations[0].to).toEqual([{ email: "socio@example.it", name: "Mario Rossi" }]);
    expect(body.personalizations[0].headers).toEqual({});
    expect(body.content).toEqual([
      { type: "text/plain", value: "Ciao Mario" },
      { type: "text/html", value: "<p>Ciao Mario</p>" },
    ]);
    expect(body.reply_to).toBeUndefined();
    expect(body.personalizations[0].custom_args).toBeUndefined();
  });

  it("aggiunge disiscrizione, reply-to e id della consegna", () => {
    const body = sendgridEmailPayload(
      { ...MESSAGE, marketing: true, unsubscribeUrl: "https://club.example.it/disiscrizione?k=m&t=abc", replyTo: "info@example.it", deliveryId: "d1" },
      FROM,
    );
    expect(body.personalizations[0].headers["List-Unsubscribe"]).toBe("<https://club.example.it/disiscrizione?k=m&t=abc>");
    expect(body.personalizations[0].headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(body.reply_to).toEqual({ email: "info@example.it", name: "Pedale Bellariese" });
    expect(body.personalizations[0].custom_args).toEqual({ deliveryId: "d1" });
  });
});

describe("payload Brevo", () => {
  it("compone mittente, destinatario e contenuto", () => {
    const body = brevoEmailPayload(MESSAGE, FROM);
    expect(body.sender).toEqual(FROM);
    expect(body.to).toEqual([{ email: "socio@example.it", name: "Mario Rossi" }]);
    expect(body.subject).toBe("Avviso del club");
    expect(body.htmlContent).toBe("<p>Ciao Mario</p>");
    expect(body.textContent).toBe("Ciao Mario");
    expect(body.headers).toBeUndefined();
    expect(body.replyTo).toBeUndefined();
  });

  it("aggiunge gli header di disiscrizione per il marketing e il reply-to", () => {
    const body = brevoEmailPayload(
      { ...MESSAGE, marketing: true, unsubscribeUrl: "https://club.example.it/disiscrizione?k=s&t=xyz", replyTo: "info@example.it" },
      FROM,
    );
    expect(body.headers["List-Unsubscribe"]).toBe("<https://club.example.it/disiscrizione?k=s&t=xyz>");
    expect(body.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(body.replyTo).toEqual({ email: "info@example.it", name: "Pedale Bellariese" });
  });
});

describe("payload Resend", () => {
  it("compone mittente con nome, destinatario, oggetto e contenuto", () => {
    const body = resendEmailPayload(MESSAGE, FROM);
    expect(body.from).toBe("Pedale Bellariese <noreply@example.it>");
    expect(body.to).toEqual(["socio@example.it"]);
    expect(body.subject).toBe("Avviso del club");
    expect(body.html).toBe("<p>Ciao Mario</p>");
    expect(body.text).toBe("Ciao Mario");
    expect(body.headers).toBeUndefined();
    expect(body.reply_to).toBeUndefined();
    expect(resendEmailPayload(MESSAGE, { email: "noreply@example.it", name: "" }).from).toBe("noreply@example.it");
  });

  it("aggiunge gli header di disiscrizione per il marketing e il reply-to", () => {
    const body = resendEmailPayload(
      { ...MESSAGE, marketing: true, unsubscribeUrl: "https://club.example.it/disiscrizione?k=u&t=resend", replyTo: "info@example.it" },
      FROM,
    );
    expect(body.headers["List-Unsubscribe"]).toBe("<https://club.example.it/disiscrizione?k=u&t=resend>");
    expect(body.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(body.reply_to).toBe("info@example.it");
  });
});
