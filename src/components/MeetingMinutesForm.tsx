import { Icon } from "@/components/ui";
import { saveMeetingMinutesAction } from "@/app/actions";
import { MEETING_MINUTES_TYPES, normalizeMeetingMinutesType } from "@/lib/meeting-minutes";

/** Modulo di creazione e modifica di un verbale di assemblea o consiglio direttivo. */
export function MeetingMinutesForm({ minute }: { minute?: any }) {
  const type = normalizeMeetingMinutesType(minute?.type ?? minute?.tipo);
  return (
    <form action={saveMeetingMinutesAction} className="grid gap-4 sm:grid-cols-2">
      {minute?.id ? <input type="hidden" name="minute_id" value={minute.id} /> : null}
      <div>
        <label htmlFor="f-minute-type" className="label">Tipo di riunione *</label>
        <select id="f-minute-type" name="type" defaultValue={type} required className="select">
          <option value="">Scegli il tipo</option>
          {MEETING_MINUTES_TYPES.map((item) => (
            <option key={item.value} value={item.value}>{item.label}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="f-minute-date" className="label">Data del verbale *</label>
        <input id="f-minute-date" name="date" type="date" defaultValue={String(minute?.date || "")} required className="input" />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="f-minute-title" className="label">Titolo del verbale *</label>
        <input
          id="f-minute-title"
          name="title"
          required
          maxLength={180}
          defaultValue={String(minute?.title || "")}
          className="input"
          placeholder="Es. Assemblea ordinaria dei soci 2026"
        />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="f-minute-place" className="label">Luogo</label>
        <input
          id="f-minute-place"
          name="place"
          maxLength={200}
          defaultValue={String(minute?.place || "")}
          className="input"
          placeholder="Es. Sede del club, Bellaria-Igea Marina"
        />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="f-minute-participants" className="label">Partecipanti</label>
        <textarea
          id="f-minute-participants"
          name="participants"
          rows={4}
          defaultValue={String(minute?.participants || "")}
          className="textarea"
          placeholder="Elenco dei presenti, uno per riga"
        />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="f-minute-agenda" className="label">Ordine del giorno</label>
        <textarea
          id="f-minute-agenda"
          name="agenda"
          rows={5}
          defaultValue={String(minute?.agenda || "")}
          className="textarea"
          placeholder="Punti all'ordine del giorno, uno per riga"
        />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="f-minute-body" className="label">Testo del verbale</label>
        <textarea
          id="f-minute-body"
          name="body"
          rows={14}
          defaultValue={String(minute?.body || "")}
          className="textarea"
          placeholder="Deliberazioni, discussioni e conclusioni della seduta"
        />
      </div>
      <div className="sm:col-span-2">
        <button type="submit" className="btn-primary">
          Salva verbale <Icon name="check" />
        </button>
      </div>
    </form>
  );
}
