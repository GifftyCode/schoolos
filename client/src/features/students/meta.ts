import { Award, Gavel, TriangleAlert, type LucideIcon } from "lucide-react";
import type { BehaviourCategory, BehaviourKind } from "./api";

export const KIND_META: Record<BehaviourKind, { label: string; Icon: LucideIcon; chip: string }> = {
  merit: { label: "Merit", Icon: Award, chip: "bg-success-soft text-success" },
  concern: { label: "Concern", Icon: TriangleAlert, chip: "bg-warning-soft text-warning" },
  sanction: { label: "Sanction", Icon: Gavel, chip: "bg-danger-soft text-danger" },
};

export const CATEGORY_LABEL: Record<BehaviourCategory, string> = {
  academic: "Academic", conduct: "Conduct", punctuality: "Punctuality", uniform: "Uniform",
  leadership: "Leadership", kindness: "Kindness", safety: "Safety", other: "Other",
};

export const DOCUMENT_CATEGORIES: Record<string, string> = {
  birth_certificate: "Birth certificate",
  immunisation: "Immunisation record",
  medical: "Medical report",
  previous_school: "Previous school record",
  identification: "Identification",
  letter: "Letter",
  other: "Other",
};

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export const GENOTYPES = ["AA", "AS", "AC", "SS", "SC"] as const;
