import { z } from 'zod';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,50}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isValidIdentifier(value: string): boolean {
  return EMAIL_PATTERN.test(value) || USERNAME_PATTERN.test(value);
}

function isValidCalendarDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export const signupSchema = z.object({
  email: z
    .string({ required_error: 'Email or username is required.' })
    .trim()
    .min(1, 'Email or username is required.')
    .max(254, 'Email or username is too long.')
    .refine(
      isValidIdentifier,
      'Enter a valid email address or a username (3–50 letters, numbers, dots, dashes, or underscores).',
    )
    .transform((value) => value.toLowerCase()),
  password: z
    .string({ required_error: 'Password is required.' })
    .min(1, 'Password is required.')
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password must be 128 characters or fewer.'),
});

export const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email or username is required.' })
    .trim()
    .min(1, 'Email or username is required.')
    .max(254, 'Email or username is too long.')
    .transform((value) => value.toLowerCase()),
  password: z
    .string({ required_error: 'Password is required.' })
    .min(1, 'Password is required.')
    .max(128, 'Password is too long.'),
});

export const listNameSchema = z.object({
  name: z
    .string({ required_error: 'List name is required.' })
    .trim()
    .min(1, 'List name is required.')
    .max(100, 'List name must be 100 characters or fewer.'),
});

const dueDateSchema = z
  .union([z.string().trim(), z.null()])
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    return value;
  })
  .refine(
    (value) => value === undefined || value === null || isValidCalendarDate(value),
    'Due date must be a valid YYYY-MM-DD date.',
  );

export const createItemSchema = z.object({
  text: z
    .string({ required_error: 'Item text is required.' })
    .trim()
    .min(1, 'Item text is required.')
    .max(500, 'Item text must be 500 characters or fewer.'),
  dueDate: dueDateSchema,
});

export const updateItemSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(1, 'Item text cannot be empty.')
      .max(500, 'Item text must be 500 characters or fewer.')
      .optional(),
    isDone: z.boolean().optional(),
    dueDate: dueDateSchema,
  })
  .refine(
    (data) =>
      data.text !== undefined ||
      data.isDone !== undefined ||
      data.dueDate !== undefined,
    { message: 'At least one field must be provided to update.' },
  );

export const reorderItemsSchema = z.object({
  itemIds: z
    .array(z.string().min(1))
    .min(1, 'Provide at least one item ID to reorder.')
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Item IDs must be unique.',
    }),
});

export function formatZodError(error: z.ZodError) {
  const details = error.issues.map((issue) => ({
    field: issue.path.join('.') || 'body',
    message: issue.message,
  }));
  return {
    code: 'validation_error',
    message: details[0]?.message ?? 'Validation failed.',
    details,
  };
}
