export const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

export function errorBody(code, message, status) {
  const error = new Error(message);
  error.status = status;
  error.codeName = code;
  return error;
}
