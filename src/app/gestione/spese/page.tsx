import Link from "next/link";
import { matches, param, sortRows } from "@/lib/list-filters";
import { Badge, Icon, Notice, PageHeader, StatCard, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import {
  deleteExpenseAction,
  removeExpenseReceiptAction,
  saveExpenseAction,
  saveExpenseBudgetsAction,
  uploadExpenseReceiptAction,
} from "@/app/actions";
import { COLLECTIONS, getSetting, listAllDocs } from "@/lib/data";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  availableExpenseYears,
  expenseCategoryLabel,
  filterExpensesForList,
  hasExpenseFilters,
  normalizeExpenseCategory,
  normalizeExpenseFilters,
  summarizeExpenses,
  summarizeExpensesBySupplier,
} from "@/lib/expenses";
import { activeSupplierNames, supplierFilterOptions } from "@/lib/suppliers";
import { euro, formatDate, getErrorMessage, todayInRome } from "@/lib/utils";
import { exportUrl } from "@/lib/exports";
import { buildExpenseBudgetSummary, normalizeExpenseBudgets } from "@/lib/expense-budget";
import { EXPENSE_RECEIPT_ACCEPT } from "@/lib/expense-receipt";
import { ExpenseImportForm } from "@/components/client/ExpenseImportForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "Spese" };

export default async function AdminExpensesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  await requireStaffPage("payments.manage");
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const importCount = typeof sp.importate === "string" ? sp.importate.trim() : "";
  const importDuplicates = typeof sp.duplicati === "string" ? sp.duplicati.trim() : "";
  const currentYear = todayInRome().slice(0, 4);
  const requestedYear = typeof sp.anno === "string" ? sp.anno : currentYear;
  const filters = normalizeExpenseFilters({
    anno: requestedYear,
    categoria: typeof sp.categoria === "string" ? sp.categoria : "",
    q: typeof sp.q === "string" ? sp.q : "",
    metodo: typeof sp.metodo === "string" ? sp.metodo : "",
    fornitore: typeof sp.fornitore === "string" ? sp.fornitore : "",
    dal: typeof sp.dal === "string" ? sp.dal : "",
    al: typeof sp.al === "string" ? sp.al : "",
  });
  let expenses: any[] = [];
  let supplierDocs: any[] = [];
  let budgetsRaw: any = {};
  let loadError = "";
  try {
    const [expenseRows, supplierRows, budgetSetting] = await Promise.all([
      listAllDocs(COLLECTIONS.expenses, [], null, 5000),
      listAllDocs(COLLECTIONS.suppliers, [], null, 500),
      getSetting<any>("expense_budgets", {}),
    ]);
    expenses = expenseRows || [];
    supplierDocs = supplierRows || [];
    budgetsRaw = budgetSetting || {};
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const years = availableExpenseYears(expenses, currentYear, filters.year);
  const suppliers = supplierFilterOptions(supplierDocs, expenses, filters.supplier);
  const supplierSuggestions = activeSupplierNames(supplierDocs);
  const selectedSupplier =
    suppliers.find((supplier) => supplier.toLowerCase() === filters.supplier.toLowerCase()) || filters.supplier;
  const sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"desc";
  const filtered = sortRows(filterExpensesForList(expenses, filters),sort,dir,(e,k)=>k==="importo"?Number(e.amountCents||0):k==="fornitore"?e.supplier:k==="categoria"?e.category:e.date||e.createdAt||"",["data","importo","fornitore","categoria"],"data");
  const summary = summarizeExpenses(filtered);
  const supplierSummary = summarizeExpensesBySupplier(filtered);
  const budgets = normalizeExpenseBudgets(budgetsRaw);
  const budgetSummary = buildExpenseBudgetSummary({ budgets, expenses });
  const hasFilters = hasExpenseFilters(filters);
  const editingId = typeof sp.modifica === "string" ? sp.modifica.trim() : "";
  const editExpense = editingId ? expenses.find((expense) => String(expense.id) === editingId) || null : null;

  const listHref = (extra: Record<string, string> = {}): string => {
    const params = new URLSearchParams();
    if (typeof sp.anno === "string") params.set("anno", sp.anno);
    if (typeof sp.categoria === "string" && sp.categoria) params.set("categoria", sp.categoria);
    if (filters.query) params.set("q", filters.query);
    if (filters.method) params.set("metodo", filters.method);
    if (selectedSupplier) params.set("fornitore", selectedSupplier);
    if (filters.from) params.set("dal", filters.from);
    if (filters.to) params.set("al", filters.to);
    for (const [key, value] of Object.entries(extra)) {
      if (value) params.set(key, value);
    }
    const query = params.toString();
    return query ? `/gestione/spese?${query}` : "/gestione/spese";
  };
  const pageHref = listHref(editingId ? { modifica: editingId } : {});
  const printParams = new URLSearchParams();
  printParams.set("anno", filters.year);
  if (filters.category) printParams.set("categoria", filters.category);
  if (selectedSupplier) printParams.set("fornitore", selectedSupplier);
  if (filters.query) printParams.set("q", filters.query);
  if (filters.method) printParams.set("metodo", filters.method);
  const printHref = `/gestione/spese/stampa?${printParams.toString()}`;
  const exportParams = {
    anno: filters.year,
    categoria: filters.category,
    fornitore: selectedSupplier,
    q: filters.query,
    metodo: filters.method,
    dal: filters.from,
    al: filters.to,
  };

  return (
    <div>
      <PageHeader
        kicker="Uscite del club"
        title="Spese."
        intro="Registro delle spese del club con categoria, fornitore, metodo di pagamento e documento: cerca per testo, filtra per anno, periodo, categoria, fornitore e metodo, controlla i totali e il budget mensile."
        actions={
          <>
            <Link href="/gestione/rimborsi" className="btn-outline btn-sm">
              <Icon name="users" /> Rimborsi
            </Link>
            <Link href="/gestione/fornitori" className="btn-outline btn-sm">
              <Icon name="users" /> Fornitori
            </Link>
            <Link href="/gestione/pagamenti/bilancio" className="btn-outline btn-sm">
              <Icon name="chart" /> Bilancio
            </Link>
            <Link href="/gestione/pagamenti" className="btn-outline btn-sm">
              <Icon name="arrow" className="rotate-180" /> Pagamenti
            </Link>
          </>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">Errore nel caricamento dati: {loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok === "spesa-creata" ? <Notice tone="ok" className="mb-6">Spesa registrata.</Notice> : null}
      {ok === "spesa-modificata" ? <Notice tone="ok" className="mb-6">Spesa aggiornata.</Notice> : null}
      {ok === "spesa-eliminata" ? <Notice tone="ok" className="mb-6">Spesa eliminata.</Notice> : null}
      {ok === "budget" ? <Notice tone="ok" className="mb-6">Budget mensile salvato.</Notice> : null}
      {ok === "ricevuta" ? <Notice tone="ok" className="mb-6">Ricevuta allegata alla spesa.</Notice> : null}
      {ok === "ricevuta-rimossa" ? <Notice tone="ok" className="mb-6">Ricevuta rimossa dalla spesa.</Notice> : null}
      {ok === "spese-importate" ? (
        <Notice tone="ok" className="mb-6">
          Spese importate{importCount ? `: ${importCount}` : ""}.
          {importDuplicates ? ` Possibili duplicati segnalati: ${importDuplicates}.` : ""}
        </Notice>
      ) : null}

      <form method="get" className="card-flat mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <label htmlFor="expenses-q" className="label">Cerca</label>
          <input
            id="expenses-q"
            name="q"
            defaultValue={filters.query}
            placeholder="Descrizione, fornitore o documento…"
            className="input"
          />
        </div>
        <div>
          <label htmlFor="expenses-year" className="label">Anno</label>
          <select id="expenses-year" name="anno" defaultValue={filters.year} className="select">
            <option value="">Tutti gli anni</option>
            {years.map((year) => (
              <option key={year} value={year}>{year}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="expenses-category" className="label">Categoria</label>
          <select id="expenses-category" name="categoria" defaultValue={filters.category} className="select">
            <option value="">Tutte le categorie</option>
            {EXPENSE_CATEGORIES.map((category) => (
              <option key={category.value} value={category.value}>{category.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="expenses-supplier" className="label">Fornitore</label>
          <select id="expenses-supplier" name="fornitore" defaultValue={selectedSupplier} className="select">
            <option value="">Tutti i fornitori</option>
            {suppliers.map((supplier) => (
              <option key={supplier} value={supplier}>{supplier}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="expenses-method" className="label">Metodo</label>
          <select id="expenses-method" name="metodo" defaultValue={filters.method} className="select">
            <option value="">Tutti i metodi</option>
            {EXPENSE_PAYMENT_METHODS.map((method) => (
              <option key={method} value={method}>{method}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="expenses-from" className="label">Dal</label>
          <input id="expenses-from" name="dal" type="date" defaultValue={filters.from} className="input" />
        </div>
        <div>
          <label htmlFor="expenses-to" className="label">Al</label>
          <input id="expenses-to" name="al" type="date" defaultValue={filters.to} className="input" />
        </div>
        <div><label className="label" htmlFor="expenses-sort">Ordina per</label><select id="expenses-sort" name="sort" defaultValue={sort} className="select"><option value="data">Data</option><option value="importo">Importo</option><option value="fornitore">Fornitore</option><option value="categoria">Categoria</option></select></div>
        <div><label className="label" htmlFor="expenses-dir">Direzione</label><select id="expenses-dir" name="dir" defaultValue={dir} className="select"><option value="asc">Crescente ↑</option><option value="desc">Decrescente ↓</option></select></div>
        <div className="flex flex-wrap items-end gap-2">
          <SubmitButton variant="dark"><Icon name="search" /> Filtra</SubmitButton>
          <Link href="/gestione/spese" className="btn-ghost">Azzera filtri</Link>
        </div>
      </form>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Totale spese"
          value={euro(summary.totalCents)}
          hint={filters.year ? `Anno ${filters.year}` : "Tutti gli anni"}
        />
        <StatCard
          label="Movimenti"
          value={String(summary.count)}
          hint={filters.category ? expenseCategoryLabel(filters.category) : "Tutte le categorie"}
        />
        <StatCard
          label="Categoria maggiore"
          value={summary.topCategory ? summary.topCategory.label : "—"}
          hint={summary.topCategory ? euro(summary.topCategory.totalCents) : "Nessuna spesa"}
        />
      </div>

      {summary.byCategory.length ? (
        <section className="card mt-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="panel-title">Totali per categoria</h2>
            <Badge tone="neutral">{summary.count} movimenti</Badge>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {summary.byCategory.map((row) => (
              <div key={row.category} className="flex items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-3.5 py-2.5">
                <span className="text-sm font-semibold">{row.label}</span>
                <span className="text-right text-xs">
                  <span className="block font-semibold text-nero">{euro(row.totalCents)}</span>
                  <span className="text-nero/65">{row.count} mov.</span>
                </span>
              </div>
            ))}
          </div>
          {!filters.year && summary.byYear.length ? (
            <div className="mt-4 border-t border-nero/10 pt-4">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/55">Totali per anno</h3>
              <div className="flex flex-wrap gap-2">
                {summary.byYear.map((row) => (
                  <span key={row.year} className="rounded-full border border-nero/10 bg-paper/60 px-3 py-1.5 text-xs font-semibold">
                    {row.year}: {euro(row.totalCents)} · {row.count} mov.
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="card mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="panel-title">Spese per fornitore</h2>
          <Badge tone="neutral">{supplierSummary.length} fornitori</Badge>
        </div>
        {supplierSummary.length ? (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {supplierSummary.map((row) => (
              <div key={row.supplier} className="flex items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-3.5 py-2.5">
                <Link
                  href={listHref({ fornitore: row.supplier })}
                  title={`Filtra per ${row.supplier}`}
                  className="text-sm font-semibold underline decoration-nero/20 underline-offset-2 hover:text-cyano-dark"
                >
                  {row.supplier}
                </Link>
                <span className="text-right text-xs">
                  <span className="block font-semibold text-nero">{euro(row.totalCents)}</span>
                  <span className="text-nero/65">{row.count} mov. · {row.percent}% del totale</span>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/65">
            Nessun fornitore tra le spese filtrate.
          </div>
        )}
      </section>

      <section id="budget" className="card mt-8">
        <div className="mb-5">
          <div className="kicker mb-1">Controllo di gestione</div>
          <h2 className="panel-title">Budget mensile per categoria</h2>
          <p className="mt-1 text-sm text-nero/65">
            Definisci un budget mensile per categoria: il confronto usa le spese del mese corrente
            {budgetSummary.monthLabel ? ` (${budgetSummary.monthLabel})` : ""} a Roma.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {budgetSummary.rows.map((row) => (
            <div
              key={row.category}
              className={`rounded-xl border p-4 ${
                row.overBudget ? "border-danger/40 bg-danger/5" : "border-nero/10 bg-paper/60"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="text-sm font-semibold">{row.label}</div>
                <Badge tone={!row.hasBudget ? "neutral" : row.overBudget ? "danger" : "ok"}>
                  {!row.hasBudget ? "Nessun budget" : row.overBudget ? "Superato" : "Nel budget"}
                </Badge>
              </div>
              <div className="mt-2 text-xs leading-relaxed text-nero/70">
                {row.hasBudget ? (
                  <>
                    Budget <strong>{euro(row.budgetCents)}</strong> · Speso <strong>{euro(row.spentCents)}</strong> · Residuo{" "}
                    <strong className={row.overBudget ? "text-danger" : "text-nero"}>
                      {euro(row.remainingCents ?? 0)}
                    </strong>
                  </>
                ) : (
                  <>
                    Nessun budget · Speso <strong>{euro(row.spentCents)}</strong>
                  </>
                )}
              </div>
              <div className="summary-bar mt-3" aria-hidden="true">
                <span
                  style={{
                    width: `${row.barPercent}%`,
                    backgroundColor: row.overBudget ? "#c0392b" : undefined,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
        <form action={saveExpenseBudgetsAction} className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {EXPENSE_CATEGORIES.map((category) => {
            const centsValue = budgets[category.value] || 0;
            return (
              <div key={category.value}>
                <label htmlFor={`budget-${category.value}`} className="label">Budget {category.label} €</label>
                <input
                  id={`budget-${category.value}`}
                  name={`budget_${category.value}`}
                  inputMode="decimal"
                  defaultValue={centsValue > 0 ? (centsValue / 100).toFixed(2).replace(".", ",") : ""}
                  placeholder="Nessun budget"
                  className="input"
                />
              </div>
            );
          })}
          <div className="flex items-end sm:col-span-2 xl:col-span-3">
            <SubmitButton variant="primary" className="btn-sm">Salva budget <Icon name="check" /></SubmitButton>
          </div>
        </form>
      </section>

      <section id="nuova-spesa" className="card mt-8">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="kicker mb-1">{editExpense ? "Modifica spesa" : "Nuova spesa"}</div>
            <h2 className="panel-title">{editExpense ? "Modifica spesa" : "Nuova spesa"}</h2>
            <p className="mt-1 text-sm text-nero/65">
              {editExpense
                ? "Aggiorna i dati della spesa selezionata e salva le modifiche."
                : "Registra una spesa del club con data, categoria, importo e gli eventuali riferimenti al documento."}
            </p>
          </div>
          {editExpense ? (
            <Link href={listHref()} className="btn-ghost btn-sm">Annulla modifica</Link>
          ) : null}
        </div>
        <form key={editExpense?.id || "nuova-spesa"} action={saveExpenseAction} className="grid gap-4 sm:grid-cols-2">
          {editExpense ? <input type="hidden" name="expense_id" value={editExpense.id} /> : null}
          <div>
            <label htmlFor="f-expense-date" className="label">Data *</label>
            <input
              id="f-expense-date"
              name="date"
              type="date"
              required
              defaultValue={editExpense?.date || todayInRome()}
              className="input"
            />
          </div>
          <div>
            <label htmlFor="f-expense-category" className="label">Categoria *</label>
            <select
              id="f-expense-category"
              name="category"
              defaultValue={normalizeExpenseCategory(editExpense?.category) || "quota_federale"}
              className="select"
            >
              {EXPENSE_CATEGORIES.map((category) => (
                <option key={category.value} value={category.value}>{category.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-expense-description" className="label">Descrizione *</label>
            <input
              id="f-expense-description"
              name="description"
              required
              defaultValue={editExpense?.description || ""}
              placeholder="Es. Quota federale, acquisto maglie…"
              className="input"
            />
          </div>
          <div>
            <label htmlFor="f-expense-supplier" className="label">Fornitore</label>
            <input
              id="f-expense-supplier"
              name="supplier"
              list="expense-supplier-options"
              defaultValue={editExpense?.supplier || ""}
              placeholder="Scegli un fornitore o scrivi un nome"
              className="input"
            />
            <datalist id="expense-supplier-options">
              {supplierSuggestions.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>
          <div>
            <label htmlFor="f-expense-amount" className="label">Importo € *</label>
            <input
              id="f-expense-amount"
              name="amount"
              inputMode="decimal"
              required
              defaultValue={editExpense ? (Number(editExpense.amountCents || 0) / 100).toFixed(2).replace(".", ",") : ""}
              placeholder="0,00"
              className="input"
            />
          </div>
          <div>
            <label htmlFor="f-expense-method" className="label">Metodo di pagamento</label>
            <select
              id="f-expense-method"
              name="method"
              defaultValue={
                (EXPENSE_PAYMENT_METHODS as readonly string[]).includes(String(editExpense?.method || ""))
                  ? String(editExpense?.method)
                  : "bonifico"
              }
              className="select"
            >
              {EXPENSE_PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>{method}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-expense-document" className="label">Numero documento</label>
            <input
              id="f-expense-document"
              name="document_number"
              defaultValue={editExpense?.documentNumber || editExpense?.document_number || ""}
              className="input"
            />
          </div>
          <div className="flex items-end sm:col-span-2">
            <SubmitButton variant="primary">
              {editExpense ? "Salva modifiche" : "Registra spesa"} <Icon name="check" />
            </SubmitButton>
          </div>
        </form>
      </section>

      <section id="importa-spese" className="card mt-8">
        <div className="mb-5">
          <div className="kicker mb-1">Importazione</div>
          <h2 className="panel-title">Importa spese</h2>
          <p className="mt-1 text-sm text-nero/65">
            Carica un file CSV o XLSX con colonne Data, Categoria, Descrizione, Fornitore, Importo, Metodo e Documento
            (anche con intestazioni simili): l&apos;anteprima mostra righe valide, avvisi, scarti e possibili duplicati
            prima di creare le spese in elenco.
          </p>
        </div>
        <ExpenseImportForm />
      </section>

      <section className="card mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Spese registrate</h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-nero/60">Ricevute: PDF, JPG o PNG · max 10 MB</span>
            <Badge tone="neutral">{filtered.length} risultati</Badge>
            <Link href={printHref} className="btn-outline btn-sm">
              <Icon name="download" /> Stampa spese
            </Link>
            <a href={exportUrl("spese", "csv", exportParams)} className="btn-outline btn-sm">
              <Icon name="download" /> CSV
            </a>
            <a href={exportUrl("spese", "xlsx", exportParams)} className="btn-outline btn-sm">
              <Icon name="download" /> XLSX
            </a>
          </div>
        </div>
        {filtered.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Descrizione</th>
                  <th>Categoria</th>
                  <th>Fornitore</th>
                  <th>Metodo</th>
                  <th>Documento</th>
                  <th>Ricevuta</th>
                  <th>Importo</th>
                  <th>Azione</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((expense) => (
                  <tr key={expense.id}>
                    <td className="whitespace-nowrap text-sm">{expense.date ? formatDate(expense.date) : "—"}</td>
                    <td className="min-w-[160px] font-semibold">{expense.description || "—"}</td>
                    <td>
                      <Badge tone="neutral">{expenseCategoryLabel(expense.category)}</Badge>
                    </td>
                    <td className="text-sm">{expense.supplier || "—"}</td>
                    <td className="text-sm capitalize">{expense.method || "—"}</td>
                    <td className="text-sm">{expense.documentNumber || expense.document_number || "—"}</td>
                    <td className="align-top">
                      <div className="min-w-[180px] space-y-1.5">
                        {expense.receiptFileId ? (
                          <>
                            <a
                              href={`/api/documenti?tipo=spesa&id=${encodeURIComponent(String(expense.id))}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-[0.08em] text-nero underline decoration-cyano underline-offset-4"
                              title={expense.receiptName || "Apri ricevuta"}
                            >
                              Apri ricevuta <Icon name="external" />
                            </a>
                            <form action={uploadExpenseReceiptAction} className="space-y-1">
                              <input type="hidden" name="expense_id" value={expense.id} />
                              <input type="hidden" name="back" value={pageHref} />
                              <input
                                type="file"
                                name="file"
                                accept={EXPENSE_RECEIPT_ACCEPT}
                                required
                                aria-label={`Sostituisci ricevuta per ${expense.description || "spesa"}`}
                                className="input max-w-[190px] py-1 text-xs"
                              />
                              <SubmitButton variant="outline" className="btn-sm">Sostituisci</SubmitButton>
                            </form>
                            <form action={removeExpenseReceiptAction}>
                              <input type="hidden" name="expense_id" value={expense.id} />
                              <input type="hidden" name="back" value={pageHref} />
                              <SubmitButton variant="ghost" className="btn-sm">Rimuovi</SubmitButton>
                            </form>
                          </>
                        ) : (
                          <form action={uploadExpenseReceiptAction} className="space-y-1">
                            <input type="hidden" name="expense_id" value={expense.id} />
                            <input type="hidden" name="back" value={pageHref} />
                            <input
                              type="file"
                              name="file"
                              accept={EXPENSE_RECEIPT_ACCEPT}
                              required
                              aria-label={`Ricevuta per ${expense.description || "spesa"}`}
                              className="input max-w-[190px] py-1 text-xs"
                            />
                            <SubmitButton variant="outline" className="btn-sm">Carica</SubmitButton>
                          </form>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap font-semibold">{euro(expense.amountCents)}</td>
                    <td className="whitespace-nowrap">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={listHref({ modifica: String(expense.id) })} className="btn-outline btn-sm">
                          <Icon name="edit" /> Modifica
                        </Link>
                        <form action={deleteExpenseAction} className="inline">
                          <input type="hidden" name="expense_id" value={expense.id} />
                          <SubmitButton variant="danger" className="btn-sm">
                            <Icon name="trash" /> Elimina
                          </SubmitButton>
                        </form>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/65">
            {hasFilters || expenses.length
              ? "Nessuna spesa corrisponde ai filtri."
              : "Nessuna spesa registrata. Usa il modulo «Nuova spesa» per inserire la prima."}
          </div>
        )}
      </section>
    </div>
  );
}
