import type { z } from 'zod';

import { BodyTooLargeError, InvalidBodyError, bodyErrorResponse, checkJsonShape, LIMITS, readJsonText } from './limits.ts';

export const VALIDATION_ERROR_CODE = 'validation_failed';

export interface ValidationIssue {
  field: string;
  message: string;
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; response: Response };

function formatIssues(error: z.ZodError): ValidationIssue[] {
  if (error.issues.length === 0) {
    return [{ field: 'body', message: 'Validation failed' }];
  }

  return error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.map(String).join('.') : 'root',
    message: issue.message,
  }));
}

export function validationErrorResponse(
  issues: ValidationIssue[],
  status = 400,
): Response {
  const first = issues[0] ?? { field: 'root', message: 'Validation failed' };
  return Response.json(
    {
      code: VALIDATION_ERROR_CODE,
      field: first.field,
      message: first.message,
      issues,
    },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}

function validateWithSchema<T>(
  input: unknown,
  schema: z.ZodType<T>,
  fallbackField: string,
): ValidationResult<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issues = formatIssues(parsed.error).map((item) => ({
      field: item.field === 'root' ? fallbackField : item.field,
      message: item.message,
    }));
    return {
      ok: false,
      response: validationErrorResponse(issues, 400),
    };
  }
  return { ok: true, data: parsed.data };
}

/**
 * Parses raw JSON text with Zod and returns 400 { field, message } without echoing values.
 */
export function parseJsonText<T>(
  rawText: string,
  schema: z.ZodType<T>,
): ValidationResult<T> {
  let raw: unknown;
  try {
    raw = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      response: validationErrorResponse(
        [{ field: 'body', message: 'Invalid JSON body' }],
        400,
      ),
    };
  }

  try {
    checkJsonShape(raw);
  } catch (err) {
    if (err instanceof InvalidBodyError) {
      return {
        ok: false,
        response: validationErrorResponse([{ field: 'body', message: err.message }], 400),
      };
    }
    throw err;
  }

  return validateWithSchema(raw, schema, 'body');
}

/**
 * Parses JSON request body with Zod and returns 400 { field, message } without echoing values.
 */
export async function parseBody<T>(
  req: Request,
  schema: z.ZodType<T>,
): Promise<ValidationResult<T>> {
  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    return {
      ok: false,
      response: validationErrorResponse(
        [{ field: 'body', message: 'Invalid JSON body' }],
        400,
      ),
    };
  }

  return parseJsonText(rawText, schema);
}

/**
 * Parses URL query parameters with Zod and returns 400 { field, message } without echoing values.
 */
export function parseQuery<T>(
  reqOrUrl: Request | URL | URLSearchParams,
  schema: z.ZodType<T>,
): ValidationResult<T> {
  let searchParams: URLSearchParams;
  if (reqOrUrl instanceof URLSearchParams) {
    searchParams = reqOrUrl;
  } else if (reqOrUrl instanceof URL) {
    searchParams = reqOrUrl.searchParams;
  } else {
    searchParams = new URL(reqOrUrl.url).searchParams;
  }

  const raw: Record<string, string | string[]> = {};
  for (const key of new Set(searchParams.keys())) {
    const values = searchParams.getAll(key);
    raw[key] = values.length > 1 ? values : (values[0] ?? '');
  }

  return validateWithSchema(raw, schema, 'query');
}

/**
 * Parses route params (sync or Next.js 15 Promise params) with Zod and returns 400 { field, message }.
 */
export async function parseParams<T>(
  params: unknown,
  schema: z.ZodType<T>,
): Promise<ValidationResult<T>> {
  const resolved = await Promise.resolve(params);
  return validateWithSchema(resolved, schema, 'params');
}

/**
 * Como parseBody, mas com cap de bytes (Ronda 05): 413/415 em vez de OOM.
 */
export async function parseBodyLimited<T>(
  req: Request,
  schema: z.ZodType<T>,
  maxBytes: number = LIMITS.default,
): Promise<ValidationResult<T>> {
  let rawText: string;
  try {
    rawText = await readJsonText(req, maxBytes);
  } catch (err) {
    const res = bodyErrorResponse(err);
    if (res) {
      return { ok: false, response: res };
    }
    throw err;
  }
  return parseJsonText(rawText, schema);
}
