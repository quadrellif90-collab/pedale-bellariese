/** Redazione segreti per l'export completo: mai MFA, token o password fuori dal server. */
const SECRET_KEY = /(secret|token|password|recovery|private_?key|api_?key)/i;

export function redactSecrets(value: any): any {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (value && typeof value === "object") {
    const out: Record<string, any> = {};
    for (const [key, v] of Object.entries(value)) {
      if (key === "mfa" || SECRET_KEY.test(key)) {
        out[key] = "[rimosso nell'export]";
      } else {
        out[key] = redactSecrets(v);
      }
    }
    return out;
  }
  return value;
}
