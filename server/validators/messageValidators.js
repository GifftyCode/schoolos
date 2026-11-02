import { z } from "zod";

const objectId = (what) => z.string().regex(/^[a-f\d]{24}$/i, `Invalid ${what}`);
const body = z.string().trim().min(1, "Write a message").max(2000, "Keep messages under 2,000 characters");

export const startConversationSchema = z.object({ studentId: objectId("student"), recipientId: objectId("recipient"), body });
export const sendMessageSchema = z.object({ body });
