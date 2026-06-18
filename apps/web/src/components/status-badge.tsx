import { Badge } from "@/components/ui";
import { humanize } from "@/lib/utils";

export function StatusBadge({ value }: { value?: string | null }) {
  const normalized = value ?? "PENDING";
  const tone =
    /ACTIVE|AVAILABLE|RESOLVED|COMPLETED|CONNECTED|OPEN/i.test(normalized)
      ? "green"
      : /WAITING|HOLD|CALLBACK|DIALING|RINGING|PROGRESS|AWAY/i.test(normalized)
        ? "amber"
        : /FAILED|MISSED|ESCALATED|URGENT|SUSPENDED|OFFLINE/i.test(normalized)
          ? "red"
          : "neutral";

  return <Badge tone={tone}>{humanize(normalized)}</Badge>;
}
