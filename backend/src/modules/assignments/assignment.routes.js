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

export default router;