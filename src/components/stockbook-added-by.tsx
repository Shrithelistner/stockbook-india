import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { UserRound } from "lucide-react";
import { useStockbookAuth } from "@/hooks/use-stockbook-auth";
import { addedAtText, addedByText, loadTeamNames, type TeamMember } from "@/lib/stockbook-added-by";

const nobody: TeamMember[] = [];

/** "Added by Ravi · 2 Jan 2027, 4:10 pm", so nobody enters the same thing twice. */
export function AddedBy({
  rows,
  className = "",
}: {
  rows: ReadonlyArray<{ created_by: string | null; created_at: string | null }>;
  className?: string;
}) {
  const { user } = useStockbookAuth();
  const names = useQuery({
    queryKey: ["stockbook", "team-names", user?.id],
    queryFn: loadTeamNames,
    staleTime: 5 * 60_000,
  });
  const members = names.data ?? nobody;
  const team = useMemo(() => new Map(members.map((m) => [m.user_id, m])), [members]);
  const who = addedByText(rows, team, user?.id ?? "");
  const first = rows
    .map((r) => r.created_at)
    .filter((at): at is string => Boolean(at))
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0];
  if (!first) return null;
  return (
    <p className={`flex items-start gap-1 text-xs text-muted-foreground ${className}`}>
      <UserRound className="mt-0.5 size-3 shrink-0" aria-hidden />
      <span>
        {who ? (
          <>
            Added by <span className="font-semibold text-foreground">{who}</span>
          </>
        ) : (
          "Added"
        )}{" "}
        · {addedAtText(first)}
      </span>
    </p>
  );
}
