import type { ReactNode } from "react";
import { Archive, Pencil, Printer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { LrQuickAdd } from "@/components/stockbook-lr";
import { Button } from "@/components/ui/button";
import { formatIndianNumber, formatRupees } from "@/lib/stockbook";
import { colourText } from "@/lib/stockbook-colours";
import { periodOf } from "@/lib/stockbook-analytics";
import {
  chargeLabels,
  entryAmount,
  indiaToday,
  isMoneyOnly,
  type EntryKind,
} from "@/lib/stockbook-entries";
import { bestBillNo, billSummary, type EntryGroup } from "@/lib/stockbook-entry-bills";
import { entryNames, kindLabel, type EntryWithNames } from "@/lib/stockbook-entry-data";
import { printInvoice } from "@/lib/stockbook-invoice-print";

const dateLabel = (date: string) => periodOf(date, "day").label;
type CardProps = {
  group: EntryGroup<EntryWithNames>;
  own: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canEnterLr: boolean;
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onRestore: () => void;
  onUseBillNo: (billNo: string) => void;
};

/** One entry in the list: a whole sales bill, or a single payment, return, discount and so on. */
export function EntryCard(props: CardProps) {
  return props.group.isBill ? <BillCard {...props} /> : <SingleCard {...props} />;
}

function Actions({
  group,
  canEdit,
  canDelete,
  busy,
  onEdit,
  onDelete,
  onRestore,
  children,
}: CardProps & { children?: ReactNode }) {
  const deleted = Boolean(group.rows[0]!.deleted_at);
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {children}
      {!deleted && canEdit && (
        <Button variant="outline" size="sm" onClick={onEdit}>
          <Pencil className="size-3" />
          Edit
        </Button>
      )}
      {canDelete &&
        (deleted ? (
          <Button variant="outline" size="sm" disabled={busy} onClick={onRestore}>
            <Archive className="size-3" />
            Restore
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled={busy} onClick={onDelete}>
            <Trash2 className="size-3" />
            Delete
          </Button>
        ))}
    </div>
  );
}

function BillCard(props: CardProps) {
  const { group, own, canEdit, onUseBillNo } = props;
  const first = group.rows[0]!;
  const bill = billSummary(group.rows);
  const deleted = Boolean(first.deleted_at);
  const lrPending = bill.lrPending && !deleted;
  const party = first.names?.customer_name ?? "Customer";
  const salesman = group.rows.find((r) => r.names?.salesman_name)?.names?.salesman_name;
  const notes = [...new Set(bill.goods.map((r) => r.notes).filter(Boolean))].join(" · ");
  const billNo = bestBillNo(bill.billNos);
  return (
    <section
      className={`rounded-xl border bg-card p-4 ${lrPending ? "border-amber-400 dark:border-amber-700" : ""}`}
      aria-label={`Sale to ${party}${billNo ? `, bill ${billNo}` : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-primary">
            {bill.goods.length ? "Sale" : "Bill charges"}
            {billNo && ` · Bill ${billNo}`}
            {own && " · Your entry"}
            {deleted && " · Deleted"}
          </p>
          <p className="mt-1 font-semibold">{party}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {[dateLabel(first.entry_date), bill.transport, bill.lr && `LR ${bill.lr}`, salesman]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <span className="shrink-0 font-display text-lg font-bold tabular-nums">
          {formatRupees(bill.total)}
        </span>
      </div>
      <div className="mt-3 space-y-1 border-t pt-3 text-sm">
        {bill.goods.map((row) => (
          <div key={row.id} className="flex justify-between gap-3">
            <span className="min-w-0">
              {row.names?.item_name ?? "Item"}{" "}
              <span className="text-xs text-muted-foreground">
                {formatIndianNumber(row.quantity)} {row.names?.item_unit ?? ""} ×{" "}
                {formatRupees(row.rate)}
              </span>
              {colourText(row.colours) && (
                <span className="block text-xs text-muted-foreground">
                  {colourText(row.colours)}
                </span>
              )}
            </span>
            <span className="shrink-0 tabular-nums">{formatRupees(Number(row.total_amount))}</span>
          </div>
        ))}
        {bill.charges.map((row) => (
          <div key={row.id} className="flex justify-between gap-3 text-muted-foreground">
            <span className="min-w-0">
              {chargeLabels[row.charge_type ?? ""] ?? "Charge"}
              {row.notes && ` (${row.notes})`}
            </span>
            <span className="shrink-0 tabular-nums">
              {formatRupees(Number(row.payment_amount))}
            </span>
          </div>
        ))}
        {bill.withGst && (
          <div className="flex justify-between gap-3 text-muted-foreground">
            <span>GST</span>
            <span className="shrink-0 tabular-nums">{formatRupees(bill.gst)}</span>
          </div>
        )}
        {bill.roundOff !== 0 && (
          <div className="flex justify-between gap-3 text-muted-foreground">
            <span>Round off</span>
            <span className="shrink-0 tabular-nums">
              {bill.roundOff < 0 && "−"}
              {formatRupees(Math.abs(bill.roundOff))}
            </span>
          </div>
        )}
      </div>
      {notes && <p className="mt-2 text-sm text-muted-foreground">{notes}</p>}
      <Recorded row={first} />
      {bill.billNos.length > 1 && !deleted && (
        <div className="mt-3 rounded-lg bg-secondary p-3 text-xs">
          <p>
            Parts of this bill were saved under different numbers ({bill.billNos.join(", ")}), so
            the printed invoice will miss some of it.
          </p>
          {canEdit && (
            <Button
              variant="outline"
              size="sm"
              className="mt-2"
              disabled={props.busy}
              onClick={() => onUseBillNo(billNo)}
            >
              Use {billNo} for the whole bill
            </Button>
          )}
        </div>
      )}
      {lrPending && (
        <LrQuickAdd
          ids={group.rows.map((r) => r.id)}
          entryDate={first.entry_date}
          canEdit={props.canEnterLr}
        />
      )}
      <Actions {...props}>
        {!deleted && (
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              void printInvoice(bill.goods[0] ?? first).catch((e: unknown) =>
                toast.error(e instanceof Error ? e.message : "Invoice could not open."),
              )
            }
          >
            <Printer className="size-3" />
            Invoice
          </Button>
        )}
      </Actions>
    </section>
  );
}

function Recorded({ row }: { row: EntryWithNames }) {
  if (row.entry_date === indiaToday(Date.parse(row.created_at))) return null;
  return (
    <p className="mt-1 text-xs text-muted-foreground">
      Recorded {new Date(row.created_at).toLocaleString("en-IN")}
    </p>
  );
}

/** What a payment, discount or balance adjustment did, in plain words. */
function moneyEffect(row: EntryWithNames) {
  if (row.kind === "payments") return row.direction === "in" ? "Received" : "Paid";
  if (row.kind !== "balance_adjustments") return "Reduces what the customer owes";
  const effect = row.customer_id
    ? row.direction === "out"
      ? "customer owes more"
      : "customer owes less"
    : row.direction === "in"
      ? "you owe the supplier more"
      : "you owe the supplier less";
  return `${row.is_opening ? "Opening balance" : "Adjustment"}: ${effect}`;
}

function SingleCard(props: CardProps) {
  const row = props.group.rows[0]!;
  const names = entryNames(row);
  const unit = row.names?.item_unit;
  return (
    <section
      className="rounded-xl border bg-card p-4"
      aria-label={`${kindLabel(row.kind)} ${names || row.notes}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-primary">
            {kindLabel(row.kind)}
            {props.own && " · Your entry"}
            {row.deleted_at && " · Deleted"}
          </p>
          {names && <p className="mt-1 font-semibold">{names}</p>}
          <p className="mt-0.5 text-xs text-muted-foreground">
            {[
              dateLabel(row.entry_date),
              row.bill_no && `Bill ${row.bill_no}`,
              row.with_gst &&
                `incl. GST ${formatIndianNumber(row.gst_rate)}% (${formatRupees(row.gst_amount)})`,
              row.names?.salesman_name,
              isMoneyOnly(row.kind as EntryKind)
                ? moneyEffect(row)
                : `${formatIndianNumber(row.quantity)} ${unit ?? "units"} · ${formatRupees(row.rate)} per ${unit ?? "unit"}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {colourText(row.colours) && (
            <p className="mt-1 text-xs text-muted-foreground">{colourText(row.colours)}</p>
          )}
          {row.notes && <p className="mt-1 text-sm">{row.notes}</p>}
          <Recorded row={row} />
          {row.kind === "purchases" && (
            <p className="mt-1 text-xs text-muted-foreground">
              Landed expense: {formatRupees(row.landed_expense)} · Landed cost per unit:{" "}
              {formatRupees(row.rate + row.landed_expense / row.quantity)}
            </p>
          )}
        </div>
        <span className="shrink-0 font-display text-lg font-bold tabular-nums">
          {formatRupees(entryAmount(row))}
        </span>
      </div>
      <Actions {...props} />
    </section>
  );
}
