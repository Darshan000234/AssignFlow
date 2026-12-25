import { z } from "zod";

import { AppError } from "../../utils/AppError.js";

export const assignmentId = z.uuid().toLowerCase();
export const courseId = z.uuid().toLowerCase();

export const listQuery = z.strictObject({
  courseId: courseId.optional(),
});

export const reportStatus = z.enum([
  "ALL",
  "PENDING",
  "CONFIRMED",
  "ACKNOWLEDGED",
  "LATE",
  "OVERDUE",
]);

export const reportQuery = z.strictObject({
  status: z.string().trim().toUpperCase().pipe(reportStatus).default("ALL"),
});

function validLink(value) {
  const url = URL.parse(value);

  if (
    !url ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port
  ) {
    return false;
  }

  const host = url.hostname;

  const allowed =
    host === "1drv.ms" ||
    host === "onedrive.live.com" ||
    /^[a-z0-9-]+\.sharepoint\.com$/.test(host);

  return allowed && (url.pathname !== "/" || Boolean(url.search));
}

const fields = {
  title: z.string().trim().min(1).max(160),

  description: z.string().trim().min(1),

  dueAt: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value))
    .refine((date) => date.getTime() > Date.now(), "Choose a future due date"),

  oneDriveUrl: z
    .string()
    .trim()
    .refine(validLink, "Enter a valid HTTPS OneDrive sharing link"),
};

export const createBody = z
  .strictObject({
    courseId,

    ...fields,

    submissionType: z.enum(["INDIVIDUAL", "GROUP"]).default("INDIVIDUAL"),

    audience: z.enum(["ALL", "GROUPS"]),

    groupIds: z.array(z.uuid().toLowerCase()).default([]),
  })

  .refine(
    (data) =>
      data.submissionType === "GROUP" ? data.audience === "GROUPS" : true,
    "GROUP assignments must target selected groups (audience: GROUPS).",
  )

  .refine(
    (data) =>
      data.audience === "ALL"
        ? !data.groupIds.length
        : data.groupIds.length > 0,
    "ALL requires no groups. GROUPS requires at least one group.",
  )

  .refine(
    (data) => new Set(data.groupIds).size === data.groupIds.length,
    "Duplicate group IDs are not allowed",
  );

export const editBody = z
  .strictObject(fields)
  .partial()
  .refine(
    (data) => Object.keys(data).length > 0,
    "Send at least one field to edit",
  );

export function parse(schema, input) {
  const result = schema.safeParse(input);

  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue.path.join(".");

    throw new AppError(
      400,
      "INVALID_INPUT",
      field ? `${field}: ${issue.message}` : issue.message,
    );
  }

  return result.data;
}
