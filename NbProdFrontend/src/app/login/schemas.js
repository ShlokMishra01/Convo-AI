import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email({ message: "Invalid email address" }),
  password: z.string().min(6, { message: "Password must be at least 6 characters long" }),
});

export const resetPasswordSchema = z.object({
  resetEmail: z.string().email({ message: "Invalid email address" }),
  otp: z.string().optional(),
  newPassword: z.string().min(6, { message: "Password must be at least 6 characters long" }).optional(),
  confirmNewPassword: z.string().optional(),
}).refine(data => data.newPassword === data.confirmNewPassword, {
  message: "Passwords don't match",
  path: ["confirmNewPassword"],
});