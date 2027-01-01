import Link from "next/link";
import { Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { PrintButton } from "@/components/client/PrintButton";
import { requireStaffPage } from "@/lib/auth";
import { getSiteSettings } from "@/lib/content";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import { buildExpensePrint } from "@/lib/expense-print";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  availableExpenseSuppliers,
  availableExpenseYears,
  normalizeExpenseFilters,
} from "@/lib/expenses";
import { getErrorMessage, todayInRome } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Stampa spese" };

export default async function ExpensePrintPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  await requireStaffPage("payments.manage");
  const currentYear = todayInRome().slice(0, 4);
  const requestedYear = typeof sp.anno === "string" ? sp.anno : currentYear;
  const filters = normalizeExpenseFilters({
    anno: requestedYear,
    categoria: typeof sp.categoria === "string" ? sp.categoria : "",
    q: typeof sp.q === "string" ? sp.q : "",
    metodo: typeof sp.metodo === "string" ? sp.metodo : "",
    fornitore: typeof sp.fornitore === "string" ? sp.fornitore : "",
  });
  let expenses: any[] = [];
  let loadError = "";
  try {
    const rows = await listAllDocs(COLLECTIONS.expenses, [], null, 5000);
    expenses = rows || [];
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const settings = await getSiteSettings();
  const years = availableExpenseYears(expenses, currentYear, filters.year);
  const suppliers = availableExpenseSuppliers(expenses, filters.supplier);
  const selectedSupplier =
    suppliers.find((supplier) => supplier.toLowerCase() === filters.supplier.toLowerCase()) || filters.supplier;
  const sheet = buildExpensePrint({
    expenses,
    filters,
    clubName: settings.club_name || "Pedale Bellariese",
  });
  const backParams = new URLSearchParams();
  backParams.set("anno", filters.year);
  if (filters.category) backParams.set("categoria", filters.category);
  if (selectedSupplier) backParams.set("fornitore", selectedSupplier);
  if (filters.query) backParams.set("q", filters.query);
  if (filters.method) backParams.set("metodo", filters.method);
  const backHref = `/gestione/spese?${backParams.toString()}`;

  return (
    <div>
      <div className="no-print">
        <Link
          href={backHref}
          className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
        >
          <Icon name="arrow" className="rotate-180" /> Spese
        </Link>
        <PageHeader
          kicker="Stampa spese"
          title="Riepilogo spese."
          intro="Foglio A4 verticale in bianco e nero con le spese filtrate: totale, movimenti, categoria maggiore, totali per categoria e per fornitore e tabella dei movimenti. Menu e pulsanti vengono nascosti in stampa."
          actions={
            <PrintButton className="btn-primary btn-sm">
              <Icon name="download" /> Stampa spese
            </PrintButton>
          }
        />
        {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
        <form
          method="get"
          className="card-flat mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_130px_160px_180px_160px_auto]"
        >
          <div>
            <label htmlFor="print-expenses-q" className="label">Cerca</label>
            <input
              id="print-expenses-q"
              name="q"
              defaultValue={filters.query}
              placeholder="Descrizione, fornitore o documento…"
              className="input"
            />
          </div>
          <div>
            <label htmlFor="print-expenses-year" className="label">Anno</label>
            <select id="print-expenses-year" name="anno" defaultValue={filters.year} className="select">
              <option value="">Tutti gli anni</option>
              {years.map((year) => (
                <option key={year} value={year}>{year}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="print-expenses-category" className="label">Categoria</label>
            <select
              id="print-expenses-category"
              name="categoria"
              defaultValue={filters.category}
              className="select"
            >
              <option value="">Tutte le categorie</option>
              {EXPENSE_CATEGORIES.map((category) => (
                <option key={category.value} value={category.value}>{category.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="print-expenses-supplier" className="label">Fornitore</label>
            <select
              id="print-expenses-supplier"
              name="fornitore"
              defaultValue={selectedSupplier}
              className="select"
            >
              <option value="">Tutti i fornitori</option>
              {suppliers.map((supplier) => (
                <option key={supplier} value={supplier}>{supplier}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="print-expenses-method" className="label">Metodo</label>
            <select
              id="print-expenses-method"
              name="metodo"
              defaultValue={filters.method}
              className="select"
            >
              <option value="">Tutti i metodi</option>
              {EXPENSE_PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>{method}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <SubmitButton variant="dark"><Icon name="search" /> Filtra</SubmitButton>
            <Link href="/gestione/spese/stampa" className="btn-ghost">Azzera filtri</Link>
          </div>
        </form>
      </div>

      <article className="expense-print-sheet" aria-label={sheet.title}>
        <header className="expense-print-header">
          <div className="expense-print-club">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/loghi/pb-pixel.svg" alt="" aria-hidden="true" className="expense-print-logo" />
            <div>
              <div className="expense-print-club-name">{sheet.clubName}</div>
              <div className="expense-print-kicker">Riepilogo spese</div>
            </div>
          </div>
          <div className="expense-print-year">
            <span>Anno</span>
            <strong>{sheet.year || "Tutti"}</strong>
          </div>
        </header>

        <h1 className="expense-print-title">{sheet.title}</h1>
        {sheet.filterLabels.length ? (
          <p className="expense-print-filters">Filtri: {sheet.filterLabels.join(" · ")}</p>
        ) : null}

        <div className="expense-print-summary">
          <div className="expense-print-summary-box">
            <span className="expense-print-summary-label">Totale spese</span>
            <strong className="expense-print-summary-value">{sheet.total}</strong>
          </div>
          <div className="expense-print-summary-box">
            <span className="expense-print-summary-label">Movimenti</span>
            <strong className="expense-print-summary-value">{sheet.movements}</strong>
          </div>
          <div className="expense-print-summary-box">
            <span className="expense-print-summary-label">Categoria maggiore</span>
            <strong className="expense-print-summary-value">{sheet.topCategory}</strong>
            {sheet.topCategoryTotal ? (
              <span className="expense-print-summary-hint">{sheet.topCategoryTotal}</span>
            ) : null}
          </div>
        </div>

        <section className="expense-print-section">
          <h2>Totali per categoria</h2>
          {sheet.categories.length ? (
            <table className="expense-print-table">
              <thead>
                <tr>
                  <th>Categoria</th>
                  <th className="expense-print-num">Movimenti</th>
                  <th className="expense-print-num">Totale</th>
                </tr>
              </thead>
              <tbody>
                {sheet.categories.map((row) => (
                  <tr key={row.category}>
                    <td>{row.label}</td>
                    <td className="expense-print-num">{row.count}</td>
                    <td className="expense-print-num">{row.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="expense-print-empty">Nessuna spesa registrata con i filtri scelti.</p>
          )}
        </section>

        <section className="expense-print-section">
          <h2>Riepilogo per fornitore</h2>
          {sheet.suppliers.length ? (
            <table className="expense-print-table">
              <thead>
                <tr>
                  <th>Fornitore</th>
                  <th className="expense-print-num">Movimenti</th>
                  <th className="expense-print-num">Totale</th>
                  <th className="expense-print-num">Quota</th>
                </tr>
              </thead>
              <tbody>
                {sheet.suppliers.map((row) => (
                  <tr key={row.supplier}>
                    <td>{row.supplier}</td>
                    <td className="expense-print-num">{row.count}</td>
                    <td className="expense-print-num">{row.total}</td>
                    <td className="expense-print-num">{row.percent}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="expense-print-empty">Nessun fornitore tra le spese filtrate.</p>
          )}
        </section>

        <section className="expense-print-section expense-print-section-rows">
          <h2>Spese filtrate</h2>
          {sheet.rows.length ? (
            <table className="expense-print-table expense-print-table-rows">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Categoria</th>
                  <th>Descrizione</th>
                  <th>Fornitore</th>
                  <th>Metodo</th>
                  <th>Documento</th>
                  <th className="expense-print-num">Importo</th>
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((row, index) => (
                  <tr key={row.id || index}>
                    <td className="expense-print-nowrap">{row.date}</td>
                    <td>{row.category}</td>
                    <td>{row.description}</td>
                    <td>{row.supplier}</td>
                    <td>{row.method}</td>
                    <td>{row.document}</td>
                    <td className="expense-print-num">{row.amount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="expense-print-empty">Nessuna spesa corrisponde ai filtri.</p>
          )}
        </section>

        <p className="expense-print-note">{sheet.note}</p>
      </article>
    </div>
  );
}
