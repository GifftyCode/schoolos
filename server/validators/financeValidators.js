import { z } from "zod";

const feeItemSchema = z.object({
  name: z.string().trim().min(1),
  category: z.enum(["tuition", "boarding", "transport", "meals", "activity", "examination", "registration", "other"]).optional(),
  amount: z.coerce.number().min(0),
});

export const createFeeStructureSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  academicYearId: z.string().trim().min(1, "Select an academic year"),
  termId: z.string().trim().min(1, "Select a term"),
  yearGroup: z.string().trim().min(1, "Year group is required"),
  boardingStatus: z.enum(["day", "boarding", "both"]).optional(),
  items: z.array(feeItemSchema).min(1, "At least one fee item is required"),
});

export const updateFeeStructureSchema = z.object({
  name: z.string().trim().min(1).optional(),
  yearGroup: z.string().trim().min(1).optional(),
  boardingStatus: z.enum(["day", "boarding", "both"]).optional(),
  items: z.array(feeItemSchema).min(1).optional(),
});

export const createInvoiceSchema = z.object({
  studentId: z.string().trim().min(1, "Select a student"),
  feeStructureId: z.string().trim().min(1).optional(),
  academicYearId: z.string().trim().min(1).optional(),
  termId: z.string().trim().min(1).optional(),
  items: z.array(feeItemSchema).min(1).optional(),
  discountAmount: z.coerce.number().min(0).optional(),
  discountReason: z.string().trim().optional(),
  dueDate: z.coerce.date(),
}).refine((d) => d.feeStructureId || (d.items && d.items.length > 0), {
  message: "Provide either a fee structure or explicit items",
  path: ["items"],
}).refine((d) => d.feeStructureId || (d.academicYearId && d.termId), {
  message: "Provide an academic year and term when not using a fee structure",
  path: ["academicYearId"],
});

export const generateBulkInvoicesSchema = z.object({
  feeStructureId: z.string().trim().min(1, "Select a fee structure"),
  studentIds: z.array(z.string().trim().min(1)).min(1, "Select at least one student"),
  dueDate: z.coerce.date(),
  discountAmount: z.coerce.number().min(0).optional(),
  discountReason: z.string().trim().optional(),
});

export const recordPaymentSchema = z.object({
  amount: z.coerce.number().positive("Amount must be greater than zero"),
  method: z.enum(["cash", "bank_transfer", "card", "cheque", "other"]).optional(),
  reference: z.string().trim().optional(),
  notes: z.string().trim().optional(),
  paidAt: z.coerce.date().optional(),
});

export const payOnlineSchema = z.object({
  /** Leave out to pay the whole balance. */
  amount: z.coerce.number().positive("Enter an amount").max(100_000_000).optional(),
});

export const discountSchema = z.object({
  amount: z.coerce.number().positive("Enter the amount to take off").max(100_000_000),
  reason: z.string().trim().min(3, "Say why, so there's a record").max(300),
  kind: z.enum(["discount", "scholarship", "waiver"]).default("discount"),
});

export const refundSchema = z.object({
  amount: z.coerce.number().positive("Enter the amount to refund").max(100_000_000),
  reason: z.string().trim().min(3, "Say why, so there's a record").max(300),
  /** "paystack" returns it to the payer's card/bank; "manual" records money returned some other way. */
  method: z.enum(["paystack", "manual"]),
});

export const refundHeldSchema = z.object({
  reason: z.string().trim().min(3, "Say why, so there's a record").max(300),
});

export const planSchema = z.object({
  installments: z
    .array(
      z.object({
        label: z.string().trim().max(60).optional(),
        amount: z.coerce.number().positive("Each instalment needs an amount"),
        dueDate: z.coerce.date({ message: "Each instalment needs a due date" }),
      })
    )
    .min(2, "A payment plan needs at least two instalments")
    .max(12, "A payment plan can have at most 12 instalments"),
});
