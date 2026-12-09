/** An error of a service call. `field` names the form input it belongs to. */
export class ApiError extends Error {
  constructor(message, status = 400, field) {
    super(message);
    this.status = status;
    this.field = field;
  }
}
