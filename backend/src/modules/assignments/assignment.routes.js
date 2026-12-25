import { Router } from "express";
import { z } from "zod";

import { requireAuth, authorize } from "../../middleware/auth.js";

import {
  assignmentId,
  courseId,
  listQuery,
  reportQuery,
  createBody,
  editBody,
  parse,
} from "./assignment.validation.js";

import {
  confirmSubmission,
  assignmentReport,
  groupProgress,
} from "./submission.service.js";
import * as service from "./assignment.service.js";

const router = Router();

function noStore(req, res, next) {
  res.set("Cache-Control", "no-store");
  next();
}

const admin = [noStore, requireAuth, authorize("ADMIN")];
const reader = [noStore, requireAuth, authorize("ADMIN", "STUDENT")];
const student = [noStore, requireAuth, authorize("STUDENT")];

// Scoped to courses owned by the authenticated professor.
router.get("/admin/groups", admin, async (req, res) => {
  const groups = await service.listGroups(req.user.id);
  res.json({ groups });
});

router.get("/admin/courses/:courseId/groups", admin, async (req, res) => {
  const id = parse(courseId, req.params.courseId);
  const groups = await service.listCourseGroups(req.user.id, id);
  res.json({ groups });
});

router.post("/admin/assignments", admin, async (req, res) => {
  const data = parse(createBody, req.body);
  const assignment = await service.createAssignment(req.user.id, data);
  res.status(201).json({ assignment });
});

router.patch("/admin/assignments/:id", admin, async (req, res) => {
  const id = parse(assignmentId, req.params.id);
  const changes = parse(editBody, req.body);
  const assignment = await service.editAssignment(req.user.id, id, changes);
  res.json({ assignment });
});

router.delete("/admin/assignments/:id", admin, async (req, res) => {
  const id = parse(assignmentId, req.params.id);
  await service.deleteAssignment(req.user.id, id);
  res.sendStatus(204);
});

router.get("/assignments", reader, async (req, res) => {
  const query = parse(listQuery, req.query);
  const assignments = await service.listAssignments(
    req.user,
    query.courseId ?? null,
  );
  res.json({ assignments });
});

router.get("/assignments/:id", reader, async (req, res) => {
  const id = parse(assignmentId, req.params.id);
  const assignment = await service.getAssignment(req.user, id);
  res.json({ assignment });
});

const confirmationBody = z.strictObject({
  confirmed: z.literal(true),
});

router.put("/assignments/:id/confirmation", student, async (req, res) => {
  const id = parse(assignmentId, req.params.id);
  parse(confirmationBody, req.body);

  const { created, confirmation } = await confirmSubmission(req.user.id, id);

  res.status(created ? 201 : 200).json({ confirmation });
});

router.get("/admin/assignments/:id/report", admin, async (req, res) => {
  const id = parse(assignmentId, req.params.id);
  const { status } = parse(reportQuery, req.query);
  const report = await assignmentReport(req.user.id, id, status);
  res.json({ report });
});

router.get(
  "/courses/:courseId/groups/me/progress",
  student,
  async (req, res) => {
    const id = parse(courseId, req.params.courseId);
    const progress = await groupProgress(req.user.id, id);
    res.json({ progress });
  },
);

export default router;
