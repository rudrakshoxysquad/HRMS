export class ApiResponse {
  constructor(statusCode, data, message = 'Success', meta = null) {
    this.success = statusCode < 400;
    this.statusCode = statusCode;
    this.message = message;
    this.data = data;
    if (meta) {
      this.meta = meta;
    }
  }
}

export function sendSuccess(res, data = null, message = 'Success', statusCode = 200, meta = null) {
  return res.status(statusCode).json(new ApiResponse(statusCode, data, message, meta));
}
