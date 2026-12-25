import { useState } from "react";
import { api } from "../api/client";
import { useAction } from "../hooks/useAction";
import {
  Alert,
  Button,
  Field,
  Modal,
  inputClass,
  useToast,
} from "./ui";

const CODE_RE = /^[A-Z0-9-]+$/;

export function CourseModal({ course = null, close, onSaved }) {
  const isEdit = Boolean(course?.id);
  const { notify } = useToast();
  const { run, busy, error, setError } = useAction();

  const [values, setValues] = useState({
    code: course?.code ?? "",
    title: course?.title ?? "",
    description: course?.description ?? "",
  });
  const [fieldErrors, setFieldErrors] = useState({});

  function validate(current) {
    const errors = {};
    const code = current.code.trim().toUpperCase();
    const title = current.title.trim();
    const description = current.description.trim();

    if (code.length < 2 || code.length > 24 || !CODE_RE.test(code)) {
      errors.code = "Use 2–24 uppercase letters, numbers, or hyphens.";
    }
    if (title.length < 2 || title.length > 120) {
      errors.title = "Enter a course title of 2–120 characters.";
    }
    if (description.length > 2000) {
      errors.description = "Description cannot exceed 2000 characters.";
    }
    return errors;
  }

  function handleChange(name, value) {
    const next = { ...values, [name]: value };
    setValues(next);
    if (error) setError("");
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: "" }));
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    const errors = validate(values);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const normalized = {
      code: values.code.trim().toUpperCase(),
      title: values.title.trim(),
      description: values.description.trim(),
    };

    run(async () => {
      if (isEdit) {
        const changes = {};
        if (normalized.code !== course.code) changes.code = normalized.code;
        if (normalized.title !== course.title) changes.title = normalized.title;
        if (normalized.description !== (course.description ?? "")) {
          changes.description = normalized.description;
        }
        if (!Object.keys(changes).length) {
          setError("Change at least one field before saving.");
          return;
        }
        const res = await api.patch(`/admin/courses/${course.id}`, changes);
        notify(`Updated ${res.data.course.code}`);
        onSaved(res.data.course);
      } else {
        const res = await api.post("/admin/courses", normalized);
        notify(`Created ${res.data.course.code} — join code ready`);
        onSaved(res.data.course);
      }
      close();
    });
  }

  return (
    <Modal
      title={isEdit ? "Edit course" : "Create a new course"}
      description={
        isEdit
          ? "Update basic course details. The join code stays unchanged."
          : "A unique 8-character student join code will be generated automatically."
      }
      close={close}
      busy={busy}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Field
          label="Course code"
          htmlFor="course-code"
          hint="Example: CS304 or DBMS-101"
          error={fieldErrors.code}
        >
          <input
            id="course-code"
            type="text"
            autoFocus
            maxLength={24}
            placeholder="CS304"
            value={values.code}
            onChange={(e) => handleChange("code", e.target.value.toUpperCase())}
            disabled={busy}
            className={`${inputClass(Boolean(fieldErrors.code))} font-mono uppercase`}
          />
        </Field>

        <Field
          label="Course title"
          htmlFor="course-title"
          error={fieldErrors.title}
        >
          <input
            id="course-title"
            type="text"
            maxLength={120}
            placeholder="Distributed Systems"
            value={values.title}
            onChange={(e) => handleChange("title", e.target.value)}
            disabled={busy}
            className={inputClass(Boolean(fieldErrors.title))}
          />
        </Field>

        <Field
          label="Description (optional)"
          htmlFor="course-description"
          hint={`${values.description.length}/2000 characters`}
          error={fieldErrors.description}
        >
          <textarea
            id="course-description"
            rows={3}
            maxLength={2000}
            placeholder="Brief syllabus overview or submission expectations."
            value={values.description}
            onChange={(e) => handleChange("description", e.target.value)}
            disabled={busy}
            className={inputClass(Boolean(fieldErrors.description))}
          />
        </Field>

        {error && <Alert variant="error">{error}</Alert>}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button variant="secondary" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {busy
              ? "Saving…"
              : isEdit
                ? "Save changes"
                : "Create course"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}