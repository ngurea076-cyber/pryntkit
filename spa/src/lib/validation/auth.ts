import { z } from "zod";

export const MIN_PASSWORD_LENGTH = 10;

const password = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(128, "Use at most 128 characters");

export const signInSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

export const signUpSchema = z
  .object({
    name: z.string().trim().min(2, "Enter your name").max(100),
    email: z.email("Enter a valid email address"),
    password,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" });

export const forgotPasswordSchema = z.object({ email: z.email("Enter a valid email address") });

export const resetPasswordSchema = z
  .object({ password, confirmPassword: z.string(), otp: z.string().optional() })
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
  username: z.string().trim().regex(/^[a-zA-Z0-9_]{3,30}$/, "Use 3–30 letters, numbers or underscores").or(z.literal("")),
  phone: z
    .string()
    .trim()
    .regex(/^(\+254|0)(7|1)\d{8}$/, "Enter a Kenyan mobile number, e.g. 0712345678 or +254712345678")
    .or(z.literal("")),
});
