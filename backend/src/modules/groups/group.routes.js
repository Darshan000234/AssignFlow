import { Router } from "express";
import { z } from "zod";

import {
  requireAuth,
  authorize,
} from "../../middleware/auth.js";

import {
  AppError,
} from "../../utils/AppError.js";

import * as groups from "./group.service.js";

const router = Router();

const student = [
  requireAuth,
  authorize("STUDENT"),
];

const id = z.uuid().toLowerCase();

const createBody = z.strictObject({
  name: z.string().trim().min(2).max(100),
});

const inviteBody = z.union([
  z.strictObject({
    email: z.string()
      .trim()
      .toLowerCase()
      .max(254)
      .email(),
  }),

  z.strictObject({
    studentId: id,
  }),
]);

const replyBody = z.strictObject({
  action: z.enum(["ACCEPT", "DECLINE"]),
});

function parse(schema, value, message) {
  const result = schema.safeParse(value);

  if (!result.success) {
    throw new AppError(
      400,
      "INVALID_INPUT",
      message
    );
  }

  return result.data;
}

router.post(
  "/groups",
  student,
  async (req, res) => {
    const { name } = parse(
      createBody,
      req.body,
      "Enter a group name of 2–100 characters"
    );

    const group = await groups.createGroup(
      req.user.id,
      name
    );

    res.status(201).json({
      group,
    });
  }
);

router.get(
  "/groups/me",
  student,
  async (req, res) => {
    const group = await groups.getMyGroup(
      req.user.id
    );

    res
      .set("Cache-Control", "no-store")
      .json({ group });
  }
);

router.post(
  "/groups/:id/invitations",
  student,
  async (req, res) => {
    const groupId = parse(
      id,
      req.params.id,
      "Invalid group ID"
    );

    const input = parse(
      inviteBody,
      req.body,
      "Send either email or studentId"
    );

    const invitation = await groups.inviteStudent(
      req.user.id,
      groupId,
      input
    );

    res.status(201).json({
      invitation,
    });
  }
);

router.get(
  "/invitations",
  student,
  async (req, res) => {
    const invitations =
      await groups.listInvitations(
        req.user.id
      );

    res
      .set("Cache-Control", "no-store")
      .json({ invitations });
  }
);

router.patch(
  "/invitations/:id",
  student,
  async (req, res) => {
    const inviteId = parse(
      id,
      req.params.id,
      "Invalid invitation ID"
    );

    const { action } = parse(
      replyBody,
      req.body,
      "Use ACCEPT or DECLINE"
    );

    const invitation =
      await groups.respondToInvitation(
        req.user.id,
        inviteId,
        action
      );

    res.json({
      invitation,
    });
  }
);

export default router;