import { useState } from "react";
import { ChevronDown, Info, Lock, Users } from "lucide-react";
import { api } from "../api/client";
import { useAction } from "../hooks/useAction";
import {
  Alert,
  Button,
  Field,
  Modal,
  StatusBadge,
  inputClass,
  useToast,
} from "./ui";
import { cn, isValidOneDriveUrl, toLocalDateTimeInput } from "../utils/format";

export function AssignmentModal({
  course,
  assignment = null,
  groups = [],
  close,
  onSaved,
}) {
  const isEdit = Boolean(assignment?.id);
  const { notify } = useToast();
  const { run, busy, error, setError } = useAction();

  const oldLocalDue = isEdit ? toLocalDateTimeInput(assignment.dueAt) : "";

  const [values, setValues] = useState({
    title: assignment?.title ?? "",
    description: assignment?.description ?? "",
    dueAt: oldLocalDue,
    oneDriveUrl: assignment?.oneDriveUrl ?? "",
    submissionType: assignment?.submissionType ?? "INDIVIDUAL",
    audience: assignment?.audience ?? "ALL",
    groupIds: [],
  });
  const [fieldErrors, setFieldErrors] = useState({});

  const isGroupTask = values.submissionType === "GROUP";

  function updateField(name, value) {
    setValues((prev) => {
      const next = { ...prev, [name]: value };
      // GROUP assignments must always target selected groups.
      if (name === "submissionType" && value === "GROUP") {
        next.audience = "GROUPS";
      }
      if (name === "audience" && value === "ALL") {
        next.groupIds = [];
      }
      return next;
    });
    if (error) setError("");
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: "" }));
    }
    if (name === "submissionType" || name === "audience") {
      setFieldErrors((prev) => ({ ...prev, groupIds: "" }));
    }
  }

  function toggleGroup(groupId) {
    setValues((prev) => {
      const exists = prev.groupIds.includes(groupId);
      return {
        ...prev,
        groupIds: exists
          ? prev.groupIds.filter((id) => id !== groupId)
          : [...prev.groupIds, groupId],
      };
    });
    if (error) setError("");
    if (fieldErrors.groupIds) {
      setFieldErrors((prev) => ({ ...prev, groupIds: "" }));
    }
  }

  function validate(current) {
    const errors = {};
    const title = current.title.trim();
    const description = current.description.trim();
    const oneDriveUrl = current.oneDriveUrl.trim();

    if (!title) {
      errors.title = "Enter an assignment title.";
    } else if (title.length > 160) {
      errors.title = "Title cannot exceed 160 characters.";
    }

    if (!description) {
      errors.description = "Enter assignment instructions.";
    }

    const dueChanged = !isEdit || current.dueAt !== oldLocalDue;
    if (!current.dueAt) {
      errors.dueAt = "Choose a due date and time.";
    } else if (dueChanged) {
      const parsed = new Date(current.dueAt);
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        errors.dueAt = "Choose a future due date and time.";
      }
    }

    if (!oneDriveUrl || !isValidOneDriveUrl(oneDriveUrl)) {
      errors.oneDriveUrl =
        "Enter a valid HTTPS OneDrive or SharePoint sharing link (not the root homepage).";
    }

    if (
      !isEdit &&
      current.audience === "GROUPS" &&
      current.groupIds.length === 0
    ) {
      errors.groupIds = "Select at least one group in this course.";
    }

    return errors;
  }

  function handleSubmit(e) {
    e.preventDefault();
    const errors = validate(values);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    run(async () => {
      if (isEdit) {
        const changes = {};
        const title = values.title.trim();
        const description = values.description.trim();
        const oneDriveUrl = values.oneDriveUrl.trim();

        if (title !== assignment.title) changes.title = title;
        if (description !== assignment.description) {
          changes.description = description;
        }
        if (oneDriveUrl !== assignment.oneDriveUrl) {
          changes.oneDriveUrl = oneDriveUrl;
        }
        // Only send dueAt when actually modified — preserves overdue edits safely.
        if (values.dueAt !== oldLocalDue) {
          changes.dueAt = new Date(values.dueAt).toISOString();
        }

        if (!Object.keys(changes).length) {
          setError("Change at least one field before saving.");
          return;
        }

        await api.patch(`/admin/assignments/${assignment.id}`, changes);
        notify("Assignment updated");
      } else {
        await api.post("/admin/assignments", {
          courseId: course.id,
          title: values.title.trim(),
          description: values.description.trim(),
          dueAt: new Date(values.dueAt).toISOString(),
          oneDriveUrl: values.oneDriveUrl.trim(),
          submissionType: values.submissionType,
          audience: isGroupTask ? "GROUPS" : values.audience,
          groupIds:
            isGroupTask || values.audience === "GROUPS" ? values.groupIds : [],
        });
        notify("Assignment published");
      }

      onSaved();
      close();
    });
  }

  return (
    <Modal
      title={isEdit ? "Edit assignment" : "New assignment"}
      description={
        isEdit
          ? `${course.code} · Only modified fields are updated.`
          : `Publish coursework to ${course.code} — ${course.title}.`
      }
      close={close}
      busy={busy}
      width="max-w-xl"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {isEdit && (
          <div className="space-y-2 rounded-lg border border-line bg-canvas p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-md bg-brand-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-brand">
                {course.code}
              </span>
              <StatusBadge value={assignment.submissionType} />
              <StatusBadge value={assignment.audience} />
              {(assignment.targets ?? []).map((t) => (
                <span
                  key={t.group.id}
                  className="rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-ink"
                >
                  {t.group.name}
                </span>
              ))}
            </div>
            <p className="flex items-center gap-1.5 text-xs text-muted">
              <Lock size={11} className="shrink-0" aria-hidden="true" />
              Course, submission type, audience, and targeted groups stay fixed
              after publication.
            </p>
          </div>
        )}

        <Field
          label="Title"
          htmlFor="assignment-title"
          error={fieldErrors.title}
        >
          <input
            id="assignment-title"
            type="text"
            autoFocus
            maxLength={160}
            value={values.title}
            onChange={(e) => updateField("title", e.target.value)}
            disabled={busy}
            className={inputClass(Boolean(fieldErrors.title))}
          />
        </Field>

        <Field
          label="Instructions"
          htmlFor="assignment-description"
          error={fieldErrors.description}
        >
          <textarea
            id="assignment-description"
            rows={3}
            value={values.description}
            onChange={(e) => updateField("description", e.target.value)}
            disabled={busy}
            className={inputClass(Boolean(fieldErrors.description))}
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Due date and time"
            htmlFor="assignment-due"
            hint={
              isEdit && values.dueAt === oldLocalDue
                ? "Unchanged (local time)"
                : "Local browser timezone"
            }
            error={fieldErrors.dueAt}
          >
            <input
              id="assignment-due"
              type="datetime-local"
              value={values.dueAt}
              onChange={(e) => updateField("dueAt", e.target.value)}
              disabled={busy}
              className={inputClass(Boolean(fieldErrors.dueAt))}
            />
          </Field>

          <Field
            label="OneDrive sharing link"
            htmlFor="assignment-onedrive"
            hint="https://1drv.ms/... or onedrive.live.com/..."
            error={fieldErrors.oneDriveUrl}
          >
            <input
              id="assignment-onedrive"
              type="url"
              placeholder="https://1drv.ms/f/..."
              value={values.oneDriveUrl}
              onChange={(e) => updateField("oneDriveUrl", e.target.value)}
              disabled={busy}
              className={inputClass(Boolean(fieldErrors.oneDriveUrl))}
            />
          </Field>
        </div>

        {!isEdit && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Submission type" htmlFor="assignment-type">
                <div className="relative">
                  <select
                    id="assignment-type"
                    value={values.submissionType}
                    onChange={(e) =>
                      updateField("submissionType", e.target.value)
                    }
                    disabled={busy}
                    className={cn(
                      inputClass(false),
                      "h-[42px] appearance-none truncate pr-9 leading-5",
                    )}
                  >
                    <option value="INDIVIDUAL">Individual</option>
                    <option value="GROUP">Group submission</option>
                  </select>
                  <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted"
                  />
                </div>
              </Field>

              <Field
                label="Audience"
                htmlFor="assignment-audience"
                hint={
                  isGroupTask
                    ? "Locked to selected groups for group assignments."
                    : ""
                }
              >
                <div className="relative">
                  <select
                    id="assignment-audience"
                    value={isGroupTask ? "GROUPS" : values.audience}
                    onChange={(e) => updateField("audience", e.target.value)}
                    disabled={busy || isGroupTask}
                    className={cn(
                      inputClass(false),
                      "h-[42px] appearance-none truncate pr-9 leading-5",
                      isGroupTask &&
                        "cursor-not-allowed bg-slate-50 text-muted",
                    )}
                  >
                    {!isGroupTask && (
                      <option value="ALL">All enrolled students</option>
                    )}
                    <option value="GROUPS">Selected groups</option>
                  </select>
                  <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted"
                  />
                </div>
              </Field>
            </div>

            {isGroupTask && (
              <div className="flex items-start gap-2 rounded-lg border border-brand-border bg-brand-soft/50 px-3 py-2 text-xs text-indigo-950">
                <Info
                  size={14}
                  className="mt-0.5 shrink-0 text-brand"
                  aria-hidden="true"
                />
                <p>
                  Only the <span className="font-semibold">Group Leader</span>{" "}
                  of each targeted group can acknowledge submission. Audience is
                  automatically set to selected groups.
                </p>
              </div>
            )}

            {(isGroupTask || values.audience === "GROUPS") && (
              <fieldset className="space-y-2 rounded-lg border border-line bg-canvas p-3.5">
                <legend className="px-1 text-sm font-medium text-ink">
                  Target groups in {course.code}
                </legend>

                {groups.length === 0 ? (
                  <p className="text-xs text-muted">
                    No groups exist in {course.code} yet. Enroll students and
                    have them form groups first.
                  </p>
                ) : (
                  <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
                    {groups.map((group) => {
                      const checked = values.groupIds.includes(group.id);
                      const count =
                        group.memberCount ?? group._count?.memberships ?? 0;
                      const leaderName =
                        group.leader?.name ?? group.creator?.name ?? "";
                      return (
                        <label
                          key={group.id}
                          className={cn(
                            "flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm transition-colors",
                            checked
                              ? "border-brand bg-brand-soft/50 text-ink"
                              : "border-line bg-surface hover:border-brand-border",
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleGroup(group.id)}
                              disabled={busy}
                              className="h-4 w-4 rounded accent-brand"
                            />
                            <span className="min-w-0">
                              <span className="block truncate font-medium text-ink">
                                {group.name}
                              </span>
                              {leaderName && (
                                <span className="block truncate text-xs text-muted">
                                  Leader: {leaderName}
                                </span>
                              )}
                            </span>
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-1 text-xs tabular-nums text-muted">
                            <Users size={12} aria-hidden="true" />
                            {count}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}

                {fieldErrors.groupIds && (
                  <p className="text-xs font-medium text-danger" role="alert">
                    {fieldErrors.groupIds}
                  </p>
                )}
              </fieldset>
            )}
          </>
        )}

        {error && <Alert variant="error">{error}</Alert>}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button variant="secondary" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {busy ? "Saving…" : isEdit ? "Save changes" : "Publish assignment"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
