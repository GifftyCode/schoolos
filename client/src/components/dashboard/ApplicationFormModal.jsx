import { useState } from "react";
import { admissionsApi } from "../../api/admissionsApi";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { TextField } from "../ui/TextField";
import { SelectField } from "../ui/SelectField";
import { Alert } from "../ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { parseFieldErrors } from "../../utils/parseFieldErrors";

const emptyForm = {
  studentFirstName: "", studentLastName: "", dateOfBirth: "", gender: "male", nationality: "",
  yearGroupApplyingFor: "", boardingPreference: "day",
  previousSchoolName: "", previousSchoolYearGroup: "", previousSchoolAddress: "",
  allergies: "", conditions: "", emergencyContactName: "", emergencyContactPhone: "",
};

function toFormState(app) {
  return {
    studentFirstName: app.studentFirstName || "",
    studentLastName: app.studentLastName || "",
    dateOfBirth: app.dateOfBirth ? app.dateOfBirth.slice(0, 10) : "",
    gender: app.gender || "male",
    nationality: app.nationality || "",
    yearGroupApplyingFor: app.yearGroupApplyingFor || "",
    boardingPreference: app.boardingPreference || "day",
    previousSchoolName: app.previousSchool?.name || "",
    previousSchoolYearGroup: app.previousSchool?.lastYearGroup || "",
    previousSchoolAddress: app.previousSchool?.address || "",
    allergies: app.medicalInfo?.allergies || "",
    conditions: app.medicalInfo?.conditions || "",
    emergencyContactName: app.medicalInfo?.emergencyContactName || "",
    emergencyContactPhone: app.medicalInfo?.emergencyContactPhone || "",
  };
}

function toPayload(form) {
  return {
    studentFirstName: form.studentFirstName,
    studentLastName: form.studentLastName,
    dateOfBirth: form.dateOfBirth,
    gender: form.gender,
    nationality: form.nationality || undefined,
    yearGroupApplyingFor: form.yearGroupApplyingFor,
    boardingPreference: form.boardingPreference,
    previousSchool: {
      name: form.previousSchoolName || undefined,
      lastYearGroup: form.previousSchoolYearGroup || undefined,
      address: form.previousSchoolAddress || undefined,
    },
    medicalInfo: {
      allergies: form.allergies || undefined,
      conditions: form.conditions || undefined,
      emergencyContactName: form.emergencyContactName || undefined,
      emergencyContactPhone: form.emergencyContactPhone || undefined,
    },
  };
}

export function ApplicationFormModal({ existingApplication, onClose, onSaved }) {
  const [form, setForm] = useState(existingApplication ? toFormState(existingApplication) : emptyForm);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const onChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const onSave = async (e) => {
    e.preventDefault();
    setError("");
    setFieldErrors({});
    setSaving(true);
    try {
      if (existingApplication) {
        const { data } = await admissionsApi.update(existingApplication._id, toPayload(form));
        onSaved(data.application);
      } else {
        const { data } = await admissionsApi.create(toPayload(form));
        onSaved(data.application);
      }
    } catch (err) {
      const fields = parseFieldErrors(err);
      if (Object.keys(fields).length > 0) {
        setFieldErrors(fields);
        setError("Please fix the highlighted field(s) below.");
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={existingApplication ? "Edit application" : "New application"} maxWidth="max-w-xl">
      <form onSubmit={onSave} className="space-y-5" noValidate>
        <Alert type="error">{error}</Alert>

        <fieldset className="space-y-4">
          <legend className="text-xs font-semibold uppercase tracking-wide text-navy-500">Student</legend>
          <div className="grid grid-cols-2 gap-3">
            <TextField label="First name" name="studentFirstName" required value={form.studentFirstName} onChange={onChange} error={fieldErrors.studentFirstName} />
            <TextField label="Last name" name="studentLastName" required value={form.studentLastName} onChange={onChange} error={fieldErrors.studentLastName} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Date of birth" name="dateOfBirth" type="date" required value={form.dateOfBirth} onChange={onChange} error={fieldErrors.dateOfBirth} />
            <SelectField label="Gender" name="gender" value={form.gender} onChange={onChange} error={fieldErrors.gender}>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </SelectField>
          </div>
          <TextField label="Nationality" name="nationality" value={form.nationality} onChange={onChange} error={fieldErrors.nationality} />
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Year group applying for" name="yearGroupApplyingFor" placeholder="e.g. Year 9" required value={form.yearGroupApplyingFor} onChange={onChange} error={fieldErrors.yearGroupApplyingFor} />
            <SelectField label="Day or boarding" name="boardingPreference" value={form.boardingPreference} onChange={onChange}>
              <option value="day">Day</option>
              <option value="boarding">Boarding</option>
            </SelectField>
          </div>
        </fieldset>

        <fieldset className="space-y-4 border-t border-navy-100 pt-4">
          <legend className="text-xs font-semibold uppercase tracking-wide text-navy-500">Previous school (optional)</legend>
          <TextField label="School name" name="previousSchoolName" value={form.previousSchoolName} onChange={onChange} />
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Last year group completed" name="previousSchoolYearGroup" value={form.previousSchoolYearGroup} onChange={onChange} />
            <TextField label="Address" name="previousSchoolAddress" value={form.previousSchoolAddress} onChange={onChange} />
          </div>
        </fieldset>

        <fieldset className="space-y-4 border-t border-navy-100 pt-4">
          <legend className="text-xs font-semibold uppercase tracking-wide text-navy-500">Medical & emergency (optional)</legend>
          <TextField label="Allergies" name="allergies" value={form.allergies} onChange={onChange} />
          <TextField label="Medical conditions" name="conditions" value={form.conditions} onChange={onChange} />
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Emergency contact name" name="emergencyContactName" value={form.emergencyContactName} onChange={onChange} />
            <TextField label="Emergency contact phone" name="emergencyContactPhone" type="tel" value={form.emergencyContactPhone} onChange={onChange} />
          </div>
        </fieldset>

        <Button type="submit" loading={saving} className="w-full">
          {existingApplication ? "Save changes" : "Save as draft"}
        </Button>
      </form>
    </Modal>
  );
}
