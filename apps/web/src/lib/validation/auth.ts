import { MIN_PASSWORD_LENGTH } from "@pryntkit/auth/permissions";
import { z } from "zod";

const password = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(128, "Use at most 128 characters");

const uppercaseLetter = /[A-Z]/;
const number = /\d/;

export const signUpPasswordRequirements = [
  { label: `At least ${MIN_PASSWORD_LENGTH} characters`, test: (value: string) => value.length >= MIN_PASSWORD_LENGTH },
  { label: "One uppercase letter", test: (value: string) => uppercaseLetter.test(value) },
  { label: "One number", test: (value: string) => number.test(value) },
] as const;

const signUpPassword = password
  .regex(uppercaseLetter, "Add at least one uppercase letter")
  .regex(number, "Add at least one number");

export const signInSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

export const signUpSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(100),
  email: z.email("Enter a valid email address"),
  password: signUpPassword,
});

export const forgotPasswordSchema = z.object({ email: z.email("Enter a valid email address") });

export const resetPasswordSchema = z
  .object({ password, confirmPassword: z.string() })
  .refine((d) => d.password === d.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: password,
    confirmPassword: z.string(),
    revokeOtherSessions: z.boolean(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" })
  .refine((d) => d.newPassword !== d.currentPassword, {
    path: ["newPassword"],
    message: "Choose a password different from your current one",
  });

export const profileSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(100),
  phone: z
    .string()
    .trim()
    .regex(/^(\+254|0)(7|1)\d{8}$/, "Enter a Kenyan mobile number, e.g. 0712345678 or +254712345678")
    .or(z.literal("")),
});
