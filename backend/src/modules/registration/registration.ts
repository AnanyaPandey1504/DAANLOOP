import { createHash } from 'node:crypto';
import { z } from 'zod';

export const cognitoPassword = z
  .string()
  .min(10, 'Password must be at least 10 characters.')
  .max(128, 'Password must be 128 characters or fewer.')
  .regex(/[a-z]/, 'Password must include a lowercase letter.')
  .regex(/[A-Z]/, 'Password must include an uppercase letter.')
  .regex(/\d/, 'Password must include a number.')
  .regex(/[^a-zA-Z0-9]/, 'Password must include a symbol.');

export const registrationInput = z.object({
  role: z.enum(['VOLUNTEER', 'NGO']),
  name: z.string().trim().min(2, 'Enter a full name (at least 2 characters).').max(100),
  email: z.string().trim().email('Enter a valid email address.').max(254).transform((email) => email.toLowerCase()),
  phone: z
    .string()
    .trim()
    .min(7, 'Enter a valid phone number.')
    .max(20, 'Phone number is too long.')
    .regex(/^[+0-9()\-\s]{7,20}$/, 'Phone number may contain digits, spaces, +, -, and parentheses.'),
  affiliation: z.string().trim().min(2, 'Enter your campus affiliation or NGO name.').max(150),
  password: cognitoPassword,
  campusId: z.string().trim().max(60).optional().default(''),
  preferredLocation: z.string().trim().max(40).optional().default(''),
  availability: z.string().trim().max(120).optional().default(''),
  registrationNumber: z.string().trim().max(80).optional().default(''),
  address: z.string().trim().max(200).optional().default(''),
  message: z.string().trim().max(500).optional().default(''),
});

export const approvalInput = z
  .object({
    password: cognitoPassword.optional(),
  })
  .optional()
  .default({});

export const requestIdInput = z.string().regex(/^[a-f0-9]{64}$/);

export type RegistrationProfile = Omit<z.infer<typeof registrationInput>, 'password'>;

export interface RegistrationRequest extends RegistrationProfile {
  requestId: string;
  status: 'CREATING' | 'PENDING' | 'APPROVING' | 'APPROVED' | 'REJECTED';
  passwordConfigured?: boolean;
  requestedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  accountId?: string;
  accountUsername?: string;
}

export function newRegistration(input: z.infer<typeof registrationInput>): RegistrationRequest {
  const { password: _omitted, ...profile } = input;
  return {
    ...profile,
    requestId: createHash('sha256').update(profile.email).digest('hex'),
    status: 'PENDING',
    passwordConfigured: true,
    requestedAt: new Date().toISOString(),
  };
}

export function publicRegistration(request: RegistrationRequest): Omit<RegistrationRequest, 'accountUsername'> {
  const { accountUsername: _internal, ...safe } = request;
  return safe;
}

export function registrationAccountName(request: RegistrationRequest) {
  return request.role === 'NGO' ? request.affiliation : request.name;
}
