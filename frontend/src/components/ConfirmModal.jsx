import { ShieldAlert, Users } from "lucide-react";
import { useAction } from "../hooks/useAction";
import { Alert, Button, Modal } from "./ui";

export function ConfirmModal({
  title,
  description,
  confirmLabel = "Confirm",
  confirmVariant = "primary",
  warning = "",
  groupInfo = null,
  onConfirm,
  onCheckStatus = null,
  close,
}) {
  const { run, busy, error } = useAction();

  function handleConfirm() {
    run(async () => {
      await onConfirm();
      close();
    });
  }

  function handleCheckStatus() {
    close();
    if (onCheckStatus) onCheckStatus();
  }

  return (
    <Modal title={title} description={description} close={close} busy={busy}>
      <div className="space-y-4">
        {groupInfo && (
          <div className="flex items-start gap-2.5 rounded-lg border border-brand-border bg-brand-soft/60 px-3.5 py-3 text-sm text-indigo-950">
            <Users
              size={16}
              className="mt-0.5 shrink-0 text-brand"
              aria-hidden="true"
            />
            <p>
              This records the authoritative group acknowledgment for{" "}
              <span className="font-semibold">{groupInfo.name}</span> (
              {groupInfo.memberCount}{" "}
              {groupInfo.memberCount === 1 ? "member" : "members"}).
            </p>
          </div>
        )}

        {warning && (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-warning-soft px-3.5 py-2.5 text-xs text-warning-ink">
            <ShieldAlert
              size={15}
              className="mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <p>{warning}</p>
          </div>
        )}

        {error && <Alert variant="error">{error}</Alert>}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button variant="secondary" disabled={busy} onClick={close}>
            Cancel
          </Button>

          {error && onCheckStatus ? (
            <Button onClick={handleCheckStatus}>Check saved status</Button>
          ) : (
            <Button
              variant={confirmVariant}
              loading={busy}
              onClick={handleConfirm}
            >
              {busy ? "Saving…" : confirmLabel}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}