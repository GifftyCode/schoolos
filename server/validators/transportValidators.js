import { z } from "zod";
import { normalizePhone } from "../utils/phone.js";

const objectId = (what) => z.string().regex(/^[a-f\d]{24}$/i, `Invalid ${what}`);
const optionalDate = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-01"), z.literal(""), z.null()]).transform((v) => (v ? new Date(`${v}T00:00:00Z`) : null)).optional();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time like 06:45").or(z.literal("")).transform((v) => v || undefined).optional();

const vehicleFields = {
  registration: z.string().trim().min(3, "Enter the plate number").max(20),
  name: z.string().trim().max(60).optional(),
  type: z.enum(["bus", "minibus", "van", "car"]),
  make: z.string().trim().max(60).optional(),
  capacity: z.coerce.number().int().min(1, "How many seats?").max(100),
  status: z.enum(["active", "maintenance", "retired"]),
  insuranceExpiry: optionalDate,
  roadworthinessExpiry: optionalDate,
  lastServiceDate: optionalDate,
  nextServiceDue: optionalDate,
  notes: z.string().trim().max(300).optional(),
};
export const createVehicleSchema = z.object({ ...vehicleFields, type: vehicleFields.type.default("bus"), status: vehicleFields.status.default("active") });
export const updateVehicleSchema = z.object(Object.fromEntries(Object.entries(vehicleFields).map(([k, v]) => [k, v.optional()])));

const staffFields = {
  name: z.string().trim().min(1, "Name is required").max(120),
  kind: z.enum(["driver", "minder"]),
  phone: z.string().trim().refine((p) => normalizePhone(p) !== null, "Enter a valid phone number, like 0803 123 4567"),
  licenceNumber: z.string().trim().max(40).optional(),
  licenceExpiry: optionalDate,
  status: z.enum(["active", "inactive"]),
  notes: z.string().trim().max(300).optional(),
};
export const createStaffSchema = z.object({ ...staffFields, kind: staffFields.kind.default("driver"), status: staffFields.status.default("active") });
export const updateStaffSchema = z.object(Object.fromEntries(Object.entries(staffFields).map(([k, v]) => [k, v.optional()])));

const routeFields = {
  name: z.string().trim().min(1, "Name the route").max(80),
  description: z.string().trim().max(300).optional(),
  vehicle: objectId("vehicle").nullable(),
  driver: objectId("driver").nullable(),
  minder: objectId("minder").nullable(),
  stops: z.array(z.object({ id: objectId("stop").optional(), name: z.string().trim().min(1, "Name each stop").max(80), pickupTime: time, dropoffTime: time })).max(40),
  fee: z.coerce.number().min(0).max(100_000_000),
  active: z.boolean(),
};
export const createRouteSchema = z.object({ ...routeFields, vehicle: routeFields.vehicle.default(null), driver: routeFields.driver.default(null), minder: routeFields.minder.default(null), stops: routeFields.stops.default([]), fee: routeFields.fee.default(0), active: routeFields.active.default(true) });
export const updateRouteSchema = z.object(Object.fromEntries(Object.entries(routeFields).map(([k, v]) => [k, v.optional()])));

export const assignSchema = z.object({ studentId: objectId("student"), routeId: objectId("route"), stopId: objectId("stop"), direction: z.enum(["both", "morning", "afternoon"]).default("both") });
export const startTripSchema = z.object({ direction: z.enum(["morning", "afternoon"]), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });
export const markSchema = z.object({ studentId: objectId("student"), status: z.enum(["boarded", "absent", "dropped"]) });
export const completeSchema = z.object({ force: z.boolean().optional() });
export const noticeSchema = z.object({ message: z.string().trim().min(3, "Write the message").max(300) });
