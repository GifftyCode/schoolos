import { api } from "@/api/axios";
import type { ApiResponse } from "@/types/api";

export interface ProfileAccess {
  health: boolean;
  behaviour: boolean;
  documents: boolean;
  fees: boolean;
  family: boolean;
  canEditHealth: boolean;
  canRecordBehaviour: boolean;
  canManageDocuments: boolean;
  familyView: boolean;
}

export interface HealthInfo {
  bloodGroup: string;
  genotype: string;
  allergies: string;
  conditions: string;
  medications: string;
  dietaryNotes: string;
  doctorName: string;
  doctorPhone: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  authorisedPickup: { name: string; relationship?: string; phone?: string }[];
  updatedAt: string | null;
}

export type BehaviourKind = "merit" | "concern" | "sanction";
export type BehaviourCategory = "academic" | "conduct" | "punctuality" | "uniform" | "leadership" | "kindness" | "safety" | "other";

export interface BehaviourRecord {
  _id: string;
  kind: BehaviourKind;
  category: BehaviourCategory;
  /** Signed: merits are positive, concerns and sanctions negative. */
  points: number;
  description: string;
  date: string;
  staffOnly: boolean;
  recordedBy: string;
  canEdit: boolean;
}

export interface StudentProfile {
  student: {
    _id: string;
    studentId: string;
    name: string;
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
    loginEmail?: string;
    gender: "male" | "female";
    dateOfBirth: string;
    age: number;
    nationality: string;
    yearGroup: string;
    boardingStatus: "day" | "boarding";
    status: string;
    admissionDate: string | null;
    class: { _id: string; name: string; teacher: string | null } | null;
  };
  access: ProfileAccess;
  alerts: { kind: "allergy" | "condition" | "medication"; text: string }[];
  health: HealthInfo | null;
  guardians: { _id: string; name: string; relationship: string; isPrimary: boolean; email: string; phone: string }[];
  siblings: { _id: string; studentId: string; name: string; className: string | null; status: string }[];
  overview: {
    attendance: { total: number; present: number; late: number; absent: number; excused: number; rate: number | null };
    term: null | {
      label: string;
      overallAverage: number | null;
      overallGrade: { grade: string; remark: string | null } | null;
      position: number | null;
      classSize: number;
      rankedStudents: number;
      subjects: { name: string; average: number | null; grade: { grade: string; remark: string | null } | null }[];
    };
    behaviour: null | {
      merits: number;
      concerns: number;
      net: number;
      recent: Omit<BehaviourRecord, "staffOnly" | "canEdit">[];
    };
    fees: null | { currency: string; outstanding: number };
    documentsCount: number | null;
  };
}

export interface StudentDocument {
  _id: string;
  title: string;
  category: string;
  fileName: string;
  mimeType?: string;
  size?: number;
  sharedWithFamily: boolean;
  uploadedAt: string;
  canDelete: boolean;
}

export interface BehaviourInput {
  kind: BehaviourKind;
  category: BehaviourCategory;
  points: number;
  description: string;
  date?: string;
  staffOnly: boolean;
}

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);

export const studentProfileApi = {
  profile: (id: string) => unwrap<StudentProfile>(api.get(`/students/${id}/profile`)),
  myProfile: () => unwrap<StudentProfile>(api.get("/students/me/profile")),
  updateHealth: (id: string, body: Partial<Omit<HealthInfo, "updatedAt">>) => unwrap<{ health: HealthInfo }>(api.patch(`/students/${id}/health`, body)),

  behaviour: (id: string) => unwrap<{ records: BehaviourRecord[]; canRecord: boolean }>(api.get(`/students/${id}/behaviour`)),
  addBehaviour: (id: string, body: BehaviourInput) => unwrap<{ record: BehaviourRecord }>(api.post(`/students/${id}/behaviour`, body)),
  updateBehaviour: (id: string, recordId: string, body: Partial<BehaviourInput>) =>
    unwrap<{ record: BehaviourRecord }>(api.patch(`/students/${id}/behaviour/${recordId}`, body)),
  deleteBehaviour: (id: string, recordId: string) => api.delete(`/students/${id}/behaviour/${recordId}`),

  documents: (id: string) => unwrap<{ documents: StudentDocument[]; canUpload: boolean }>(api.get(`/students/${id}/documents`)),
  uploadDocument: (id: string, form: FormData) => unwrap<{ document: StudentDocument }>(api.post(`/students/${id}/documents`, form)),
  deleteDocument: (id: string, docId: string) => api.delete(`/students/${id}/documents/${docId}`),

  myChildren: () =>
    unwrap<{ students: { _id: string; studentId: string; status: string; yearGroup?: string; user: { firstName: string; lastName: string } }[] }>(
      api.get("/students/me/children")
    ).then((d) => d.students),
};
