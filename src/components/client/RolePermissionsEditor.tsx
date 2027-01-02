"use client";

import { useMemo, useState } from "react";
import { previewRole } from "@/lib/role-preview";

export type PermissionGroup = {
  group: string;
  permissions: Array<{ key: string; label: string }>;
};

/**
 * Checkbox dei permessi con anteprima live "cosa vede questo ruolo": mentre
 * l'admin spunta, vede sezioni visibili/nascoste e avvisi prima di salvare.
 * Le checkbox restano campi normali del form (`name="permissions"`), quindi
 * il salvataggio server-side non cambia.
 */
export function RolePermissionsEditor({
  groups,
  initial,
  roleName,
}: {
  groups: PermissionGroup[];
  initial: string[];
  roleName: string;
}) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initial));
  const preview = useMemo(() => previewRole(selected), [selected]);
  const toggle = (key: string, checked: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {groups.map(({ group, permissions }) => (
          <fieldset key={group} className="rounded-xl border border-nero/10 bg-paper/60 p-3.5">
            <legend className="eyebrow px-1">{group}</legend>
            <div className="space-y-1">
              {permissions.map((p) => (
                <label
                  key={p.key}
                  className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-1.5 text-sm hover:bg-nero/[0.04]"
                >
                  <input
                    type="checkbox"
                    name="permissions"
                    value={p.key}
                    checked={selected.has(p.key)}
                    onChange={(event) => toggle(p.key, event.target.checked)}
                    className="checkbox shrink-0"
                  />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>

      <div
        className="rounded-xl border border-cyano/30 bg-cyano/[0.06] p-4"
        aria-live="polite"
        aria-label={`Anteprima di cosa vede il ruolo ${roleName}`}
      >
        <div className="eyebrow mb-2">Anteprima — cosa vede «{roleName}»</div>
        {preview.canEnterAdmin ? (
          <>
            <p className="text-sm text-nero/75">
              Entra in gestione e vede {preview.visible.length} sezioni su {preview.visible.length + preview.hidden.length}:
            </p>
            <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Sezioni visibili">
              {preview.visible.map((item) => (
                <li key={item.href} className="rounded-full bg-nero px-2.5 py-1 text-[11px] font-bold text-paper">
                  {item.label}
                </li>
              ))}
            </ul>
            {preview.hidden.length ? (
              <p className="mt-2.5 text-xs leading-relaxed text-nero/60">
                Non vede: {preview.hidden.map((item) => item.label).join(", ")}.
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-nero/75">
            Non entra in gestione: vede solo la propria area socio, se l&apos;account è collegato a una scheda socio.
          </p>
        )}
        {preview.warnings.length ? (
          <ul className="mt-3 space-y-1.5 border-t border-cyano/20 pt-3 text-xs leading-relaxed text-nero/70">
            {preview.warnings.map((warning) => (
              <li key={warning}>⚠ {warning}</li>
            ))}
          </ul>
        ) : null}
        <p className="mt-3 text-[11px] text-nero/55">
          L&apos;anteprima segue le spunte in tempo reale; le modifiche valgono solo dopo «Salva permessi». Se una
          persona ha più ruoli, i permessi si sommano.
        </p>
      </div>
    </div>
  );
}
