import { Badge } from "@/components/ui/badge";
import { Clock, MessageSquareCheck, Lock } from "lucide-react";
import { TICKET_STATUS_LABELS } from "@/lib/validation";

/** نشان وضعیت تیکت */
export function TicketStatusBadge({ status }: { status: string }) {
  if (status === "ANSWERED") {
    return (
      <Badge variant="success">
        <MessageSquareCheck />
        {TICKET_STATUS_LABELS.ANSWERED}
      </Badge>
    );
  }
  if (status === "CLOSED") {
    return (
      <Badge variant="secondary">
        <Lock />
        {TICKET_STATUS_LABELS.CLOSED}
      </Badge>
    );
  }
  return (
    <Badge variant="warning">
      <Clock />
      {TICKET_STATUS_LABELS.OPEN}
    </Badge>
  );
}
