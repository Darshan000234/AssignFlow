import { AppError } from "../utils/AppError.js";

export function notFound(req, res) {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: "Route not found",
    },
  });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error instanceof AppError) {
    return res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
      },
    });
  }

  if (error.type === "entity.parse.failed") {
    return res.status(400).json({
      error: {
        code: "BAD_JSON",
        message: "Invalid JSON",
      },
    });
  }

  if (error.type === "entity.too.large") {
    return res.status(413).json({
      error: {
        code: "TOO_LARGE",
        message: "Body too large",
      },
    });
  }

  console.error(req.method, req.path, error.name, error.code);

  res.status(500).json({
    error: {
      code: "SERVER_ERROR",
      message: "Unexpected server error",
    },
  });
}
