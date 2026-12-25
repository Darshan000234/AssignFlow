import { Router } from "express";
import { requireAuth, authorize } from "../../middleware/auth.js";
import {
  courseId,
  createCourseBody,
  editCourseBody,
  enrollBody,
  joinCourseBody,
  parse,
} from "./course.validation.js";
import * as service from "./course.service.js";

const router = Router();

function noStore(req, res, next) {
  res.set("Cache-Control", "no-store");
  next();
}

const admin = [noStore, requireAuth, authorize("ADMIN")];
const student = [noStore, requireAuth, authorize("STUDENT")];

// Professor course management (ownership enforced in service).
router.get("/admin/courses", admin, async (req, res) => {
  const courses = await service.listProfessorCourses(req.user.id);
  res.json({ courses });
});

router.post("/admin/courses", admin, async (req, res) => {
  const data = parse(createCourseBody, req.body);
  const course = await service.createCourse(req.user.id, data);
  res.status(201).json({ course });
});

router.get("/admin/courses/:courseId", admin, async (req, res) => {
  const id = parse(courseId, req.params.courseId);
  const result = await service.getProfessorCourse(req.user.id, id);
  res.json(result);
});

router.patch("/admin/courses/:courseId", admin, async (req, res) => {
  const id = parse(courseId, req.params.courseId);
  const changes = parse(editCourseBody, req.body);
  const course = await service.editCourse(req.user.id, id, changes);
  res.json({ course });
});

router.post(
  "/admin/courses/:courseId/enrollments",
  admin,
  async (req, res) => {
    const id = parse(courseId, req.params.courseId);
    const { email } = parse(enrollBody, req.body);
    const enrollment = await service.enrollStudentByEmail(
      req.user.id,
      id,
      email
    );
    res.status(201).json({ enrollment });
  }
);

router.post(
  "/admin/courses/:courseId/join-code",
  admin,
  async (req, res) => {
    const id = parse(courseId, req.params.courseId);
    const course = await service.rotateJoinCode(req.user.id, id);
    res.json({ course });
  }
);

// Student course discovery & enrollment.
router.get("/courses", student, async (req, res) => {
  const courses = await service.listStudentCourses(req.user.id);
  res.json({ courses });
});

router.post("/courses/join", student, async (req, res) => {
  const { joinCode } = parse(joinCourseBody, req.body);
  const course = await service.joinCourseByCode(req.user.id, joinCode);
  res.status(201).json({ course });
});

router.get("/courses/:courseId", student, async (req, res) => {
  const id = parse(courseId, req.params.courseId);
  const result = await service.getStudentCourse(req.user.id, id);
  res.json(result);
});

export default router;