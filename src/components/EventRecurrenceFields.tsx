import { WEEKDAYS } from "@/lib/event-recurrence";

/** Campi della ricorrenza di un evento: periodicità, giorno, intervallo e data di fine. */
export function EventRecurrenceFields({
  idPrefix = "rec",
  defaultFrequency = "",
  defaultWeekday = "",
  defaultInterval = 1,
  defaultUntil = "",
}: {
  idPrefix?: string;
  defaultFrequency?: string;
  defaultWeekday?: string;
  defaultInterval?: number;
  defaultUntil?: string;
}) {
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor={`${idPrefix}-frequency`} className="label">Periodicità</label>
          <select
            id={`${idPrefix}-frequency`}
            name="recurrence_frequency"
            defaultValue={defaultFrequency || ""}
            className="select"
          >
            <option value="">Nessuna (evento singolo)</option>
            <option value="weekly">Settimanale</option>
            <option value="biweekly">Quindicinale</option>
          </select>
        </div>
        <div>
          <label htmlFor={`${idPrefix}-weekday`} className="label">Giorno</label>
          <select
            id={`${idPrefix}-weekday`}
            name="recurrence_weekday"
            defaultValue={defaultWeekday || ""}
            className="select"
          >
            <option value="">Giorno dell&apos;evento</option>
            {WEEKDAYS.map((day) => (
              <option key={day.value} value={day.value}>{day.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${idPrefix}-interval`} className="label">Intervallo (settimane)</label>
          <input
            id={`${idPrefix}-interval`}
            name="recurrence_interval"
            type="number"
            min={1}
            max={26}
            defaultValue={defaultInterval}
            className="input"
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-until`} className="label">Data di fine</label>
          <input
            id={`${idPrefix}-until`}
            name="recurrence_until"
            type="date"
            defaultValue={defaultUntil || ""}
            className="input"
          />
        </div>
      </div>
      <p className="hint mt-2">
        Compila la ricorrenza al salvataggio per generare le occorrenze successive come bozze collegate, con gli stessi dati
        e orari, saltando le date già presenti in calendario. L&apos;evento salvato resta la prima occorrenza. La
        quindicinale usa almeno 2 settimane; l&apos;intervallo moltiplica la cadenza settimanale.
      </p>
    </div>
  );
}
