import { ApiError } from "../utils/ApiError.js";

// Every module's routes will use this the same way:
//   router.post('/', validate(someSchema), controllerFn)
// Keeps validation declarative and out of controller bodies.
export const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    const details = result.error.issues.map((i) => ({
      field: i.path.join("."),
      message: i.message,
    }));
    return next(ApiError.badRequest("Validation failed", details));
  }
  req.body = result.data;
  next();
};
