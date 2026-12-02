export class HttpError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message?: string) {
    super(message ?? code);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

export const badRequest = (message: string, code = 'bad_request') => new HttpError(400, code, message);
export const unauthorized = (message = 'لازم تسجل دخول أول') => new HttpError(401, 'unauthorized', message);
export const forbidden = (message = 'ما عندك صلاحية') => new HttpError(403, 'forbidden', message);
export const notFound = (message = 'ما لقيت الشي المطلوب') => new HttpError(404, 'not_found', message);
export const conflict = (message: string) => new HttpError(409, 'conflict', message);
