import { Router } from "express";

import {
  requireAuth,
  authorize,
} from "../../middleware/auth.js";

import {
  assignmentId,
  createBody,
  editBody,
  parse,
} from "./assignment.validation.js";
import { z } from "zod";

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

const admin = [
  noStore,
  requireAuth,
  authorize("ADMIN"),
];

const reader = [
  noStore,
  requireAuth,
  authorize("ADMIN", "STUDENT"),
];

router.get(
  "/admin/groups",
  admin,
  async (req, res) => {
    const groups = await service.listGroups();

    res.json({
      groups,
    });
  }
);

router.post(
  "/admin/assignments",
  admin,
  async (req, res) => {
    const data = parse(
      createBody,
      req.body
    );

    const assignment =
      await service.createAssignment(
        req.user.id,
        data
      );

    res.status(201).json({
      assignment,
    });
  }
);

router.patch(
  "/admin/assignments/:id",
  admin,
  async (req, res) => {
    const id = parse(
      assignmentId,
      req.params.id
    );

    const changes = parse(
      editBody,
      req.body
    );

    const assignment =
      await service.editAssignment(
        req.user.id,
        id,
        changes
      );

    res.json({
      assignment,
    });
  }
);

router.get(
  "/assignments",
  reader,
  async (req, res) => {
    const assignments =
      await service.listAssignments(
        req.user
      );

    res.json({
      assignments,
    });
  }
);

router.get(
  "/assignments/:id",
  reader,
  async (req, res) => {
    const id = parse(
      assignmentId,
      req.params.id
    );

    const assignment =
      await service.getAssignment(
        req.user,
        id
      );

    res.json({
      assignment,
    });
  }
);

const student = [
  noStore,
  requireAuth,
  authorize("STUDENT"),
];

const confirmationBody = z.strictObject({
  confirmed: z.literal(true),
});

router.put(
  "/assignments/:id/confirmation",
  student,
  async (req, res) => {
    const id = parse(
      assignmentId,
      req.params.id
    );

    parse(confirmationBody, req.body);

    const {
      created,
      confirmation,
    } = await confirmSubmission(
      req.user.id,
      id
    );

    res.status(created ? 201 : 200).json({
      confirmation,
    });
  }
);

router.get(
  "/admin/assignments/:id/report",
  admin,
  async (req, res) => {
    const id = parse(
      assignmentId,
      req.params.id
    );

    const report = await assignmentReport(
      req.user.id,
      id
    );

    res.json({
      report,
    });
  }
);

router.get(
  "/groups/me/progress",
  student,
  async (req, res) => {
    const progress = await groupProgress(
      req.user.id
    );

    res.json({
      progress,
    });
  }
);

export default router;