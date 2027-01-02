import { useState } from "react";
import { DatabaseBackup } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { buildBackup } from "@/lib/stockbook-backup";
import { indiaToday } from "@/lib/stockbook-entries";

/** Owner-only: downloads every table as CSV files in one ZIP. */
export function BackupCard() {
  const [busy, setBusy] = useState<string | null>(null);
  async function download() {
    setBusy("starting");
    try {
      const { blob, counts } = await buildBackup((table) => setBusy(table));
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `StockBook backup ${indiaToday()}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      const rows = Object.values(counts).reduce((s, n) => s + n, 0);
      toast.success(`Backup downloaded: ${rows.toLocaleString("en-IN")} rows.`);
    } catch (e) {
      toast.error(e instanceof Error ? `Backup failed: ${e.message}` : "Backup failed.");
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="stockbook-surface space-y-3 rounded-2xl border bg-card p-6">
      <h2 className="flex items-center gap-2 font-bold">
        <DatabaseBackup className="size-5 text-primary" /> Backup
      </h2>
      <p className="text-sm text-muted-foreground">
        Download everything (items, customers, suppliers, entries, purchases, costs, your settings,
        saved views and activity) as one ZIP file of CSV sheets that open in Excel. Your PIN is left
        out. Do this once a month and keep the file in Google Drive.
      </p>
      <Button onClick={() => void download()} disabled={busy !== null}>
        {busy ? `Preparing… (${busy.replaceAll("_", " ")})` : "Download backup"}
      </Button>
    </section>
  );
}
