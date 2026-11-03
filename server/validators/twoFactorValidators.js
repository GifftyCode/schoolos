import { z } from "zod";
const code = z.string().trim().min(6, "Enter your code").max(20);
export const verifyLoginSchema = z.object({ challengeToken: z.string().min(1), code });
export const enableSchema = z.object({ code });
export const disableSchema = z.object({ password: z.string().min(1, "Enter your password"), code });
export const backupSchema = z.object({ code });
