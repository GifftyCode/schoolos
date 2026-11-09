import type { IdType, Purpose } from "@/types/visitors";

export const PURPOSE_LABEL: Record<Purpose, string> = {
  meeting: "Meeting", collect_student: "Collecting a student", delivery: "Delivery", contractor: "Contractor or maintenance", interview: "Interview", official: "Official visit", other: "Other",
};
export const ID_LABEL: Record<IdType, string> = { none: "Not checked", national_id: "National ID", passport: "Passport", drivers_licence: "Driver's licence", staff_card: "Staff or company card", other: "Other" };
export const PURPOSES = Object.keys(PURPOSE_LABEL) as Purpose[];
