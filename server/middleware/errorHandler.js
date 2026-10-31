import { ApiError } from "../utils/ApiError.js";
import { logger } from "../config/logger.js";

export function notFoundHandler(req, res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

// Centralised error handler — every controller can just `throw` or call
// next(err) and land here with a consistent JSON shape. Never leaks stack
// traces or internals in production.
export function errorHandler(err, req, res, next) {
  let { statusCode, message } = err;
  const { details } = err;

  if (err.name === "ValidationError") {
    statusCode = 400;
    message = Object.values(err.errors)
      .map((e) => e.message)
      .join(", ");
  }
  if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyValue || {})[0];
    message = `${field ? field.charAt(0).toUpperCase() + field.slice(1) : "Field"} already in use`;
  }
  if (err.name === "CastError") {
    statusCode = 400;
    message = `Invalid ${err.path}`;
  }
  if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError") {
    statusCode = 401;
    message = "Invalid or expired session, please log in again";
  }
  if (err.name === "MulterError") {
    statusCode = 400;
    message =
      err.code === "LIMIT_FILE_SIZE" ? "File is too large (max 10MB)"
      : err.code === "LIMIT_UNEXPECTED_FILE" || err.code === "LIMIT_FILE_COUNT" ? "You can attach up to 5 files"
      : err.message;
  }

  statusCode = statusCode || 500;
  message = message || "Something went wrong on our end";

  if (statusCode >= 500) {
    (req.log || logger).error({ err }, "[error]");
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(details ? { details } : {}),
  });
}
