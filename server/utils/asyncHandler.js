// Wrap async route handlers so thrown errors/rejected promises reach
// Express's error middleware instead of crashing the process or hanging.
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
