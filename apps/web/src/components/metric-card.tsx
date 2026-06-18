import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui";

export function MetricCard({
  label,
  value,
  icon: Icon,
  helper
}: {
  label: string;
  value: string | number;
  icon: LucideIcon;
  helper?: string;
}) {
  return (
    <Card className="flex min-h-28 items-start justify-between">
      <div>
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <p className="mt-2 text-3xl font-semibold text-foreground">{value}</p>
        {helper ? <p className="mt-2 text-xs text-muted-foreground">{helper}</p> : null}
      </div>
      <span className="rounded-md bg-emerald-50 p-2 text-primary">
        <Icon size={20} />
      </span>
    </Card>
  );
}
