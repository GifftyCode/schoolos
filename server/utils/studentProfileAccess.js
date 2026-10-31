import { ROLES } from "./roles.js";

const LEADERS = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];

/**
 * What each role may see and do on a student's profile. This is the single
 * place the privacy rules live; the UI only renders what this returns.
 *
 *   health      medical details (teachers need them for safety; students see their own)
 *   behaviour   merits/concerns/sanctions (families never see staff-only notes)
 *   documents   birth certificates, immunisation records… (staff office only; families see only what is shared)
 *   fees        money owed (families and leadership; never teachers)
 *
 * Whether a particular student is visible at all is decided separately by
 * assertCanViewStudent (teachers: own classes; parents: own children…).
 */
export function profileAccess(role) {
  const leader = LEADERS.includes(role);
  const none = {
    health: false, behaviour: false, documents: false, fees: false, family: false,
    canEditHealth: false, canRecordBehaviour: false, canManageDocuments: false, familyView: false,
  };
  if (leader) {
    return { ...none, health: true, behaviour: true, documents: true, fees: true, family: true, canEditHealth: true, canRecordBehaviour: true, canManageDocuments: true };
  }
  switch (role) {
    case ROLES.ADMISSIONS_OFFICER:
      return { ...none, health: true, documents: true, family: true, canEditHealth: true, canManageDocuments: true };
    case ROLES.TEACHER:
    case ROLES.FORM_TUTOR:
      return { ...none, health: true, behaviour: true, family: true, canRecordBehaviour: true };
    case ROLES.PARENT:
      return { ...none, health: true, behaviour: true, documents: true, fees: true, family: true, canEditHealth: true, familyView: true };
    case ROLES.STUDENT:
      return { ...none, health: true, behaviour: true, familyView: true };
    default:
      return none;
  }
}

export const isLeader = (user) => LEADERS.includes(user.role);
