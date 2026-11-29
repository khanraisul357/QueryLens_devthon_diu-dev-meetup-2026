/** An error meant for the learner: what went wrong, how to fix it, and where. */
export class SqlError extends Error {
  constructor(message, hint, pos) {
    super(message);
    this.hint = hint || '';
    this.pos = pos;
  }
}
