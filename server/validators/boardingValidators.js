import { z } from "zod";
import { EXEAT_TYPES } from "../models/Exeat.js";
import { SESSIONS } from "../models/BoardingRoll.js";

const objectId = (what) => z.string().regex(/^[a-f\d]{24}$/i, `Invalid ${what}`);
const text = (n) => z.string().trim().max(n).optional();
const dateTime = z.string().datetime({ offset: true, message: "Choose a date and time" });

const houseFields = { name: z.string().trim().min(1, "Name the house").max(60), gender: z.enum(["boys", "girls", "mixed"]), houseParents: z.array(objectId("house parent")).max(6), phone: text(30), notes: text(300), active: z.boolean() };
export const createHouseSchema = z.object({ ...houseFields, gender: houseFields.gender.default("mixed"), houseParents: houseFields.houseParents.default([]), active: houseFields.active.default(true) });
export const updateHouseSchema = z.object(Object.fromEntries(Object.entries(houseFields).map(([k, v]) => [k, v.optional()])));

export const addRoomsSchema = z.object({ rooms: z.array(z.object({ name: z.string().trim().min(1, "Name each room").max(40), beds: z.coerce.number().int().min(1, "At least one bed").max(40) })).min(1).max(80) });
export const updateRoomSchema = z.object({ name: z.string().trim().min(1).max(40).optional(), beds: z.coerce.number().int().min(1).max(40).optional(), status: z.enum(["active", "maintenance"]).optional() });

export const allocateSchema = z.object({ studentId: objectId("student"), roomId: objectId("room"), bed: z.coerce.number().int().min(1).optional(), note: text(200) });
export const moveSchema = z.object({ roomId: objectId("room"), bed: z.coerce.number().int().min(1).optional() });
export const endBedSchema = z.object({ becomesDay: z.boolean().optional() });

export const exeatSchema = z.object({ studentId: objectId("student"), type: z.enum(EXEAT_TYPES).default("weekend"), reason: text(300), destination: text(160), leaveAt: dateTime, returnBy: dateTime, approved: z.boolean().optional() });
export const decisionSchema = z.object({ decision: z.enum(["approve", "reject"]), note: z.string().trim().max(200).optional() }).superRefine((v, ctx) => { if (v.decision === "reject" && !v.note) ctx.addIssue({ code: "custom", path: ["note"], message: "Tell the family why" }); });
export const outSchema = z.object({ name: z.string().trim().min(2, "Who is collecting them?").max(100), relationship: text(60), phone: text(30), confirmUnlisted: z.boolean().optional() });

export const startRollSchema = z.object({ session: z.enum(SESSIONS), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });
export const markRollSchema = z.object({ studentId: objectId("student"), status: z.enum(["present", "absent"]) });
export const completeRollSchema = z.object({ force: z.boolean().optional() });

export const visitorSchema = z.object({ studentId: objectId("student"), visitorName: z.string().trim().min(2, "Who is visiting?").max(100), relationship: text(60), phone: text(30), notes: text(200), confirmUnlisted: z.boolean().optional() });
