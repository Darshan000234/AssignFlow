import { z } from "zod";
import { AppError } from "../../utils/AppError.js";

export const courseId = z.uuid().toLowerCase();

const code = z
  .string()
  .trim()
  .toUpperCase()
  .min(2, "Course code must be at least 2 characters")
  .max(24, "Course code cannot exceed 24 characters")
  .regex(
    /^[A-Z0-9-]+$/,
    "Course code may only contain letters, numbers, and hyphens"
  );

const title = z
  .string()
  .trim()
  .min(2, "Course title must be at least 2 characters")
  .max(120, "Course title cannot exceed 120 characters");

const description = z
  .string()
  .trim()
  .max(2000, "Description cannot exceed 2000 characters");

export const createCourseBody = z.strictObject({
  code,
  title,
  description: description.default(""),
});

export const editCourseBody = z
  .strictObject({
    code,
    title,
    description,
  })
  .partial()
  .refine(
    (data) => Object.keys(data).length > 0,
    "Send at least one field to update"
  );

export const enrollBody = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).email("Enter a valid email"),
});

export const joinCourseBody = z.strictObject({
  joinCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{6,12}$/, "Enter a valid 6–12 character join code"),
});

export function parse(schema, input) {
  const result = schema.safeParse(input);

  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue.path.join(".");

    throw new AppError(
      400,
      "INVALID_INPUT",
      field ? `${field}: ${issue.message}` : issue.message
    );
  }

  return result.data;
}