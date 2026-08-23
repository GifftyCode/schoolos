import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { admissionsApi } from "../../api/admissionsApi";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { TextField } from "../ui/TextField";
import { SelectField } from "../ui/SelectField";
import { Alert } from "../ui/Alert";
import { StatusBadge } from "../ui/StatusBadge";
import { getErrorMessage } from "../../utils/getErrorMessage";

const STAFF_ROLES = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL, ROLES.ADMISSIONS_OFFICER];

export function ApplicationDetailModal({ applicationId, onClose, onEdit }) {
  const { user } = useAuth();
  const isStaff = STAFF_ROLES.includes(user?.role);
  const isOwner = user?.role === ROLES.PARENT;

  const [app, setApp] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [enrollResult, setEnrollResult] = useState(null); // one-time credentials after offer acceptance

  const [loadError, setLoadError] = useState("");
  const load = () =>
    admissionsApi.get(applicationId)
      .then(({ data }) => { setApp(data.application); setLoadError(""); })
      .catch((err) => setLoadError(getErrorMessage(err)));
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [applicationId]);

  const run = async (fn) => {
    setError("");
    setBusy(true);
    try {
      await fn();
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (!app) {
    return (
      <Modal open onClose={onClose} title={loadError ? "Couldn't load application" : "Loading…"}>
        {loadError ? <Alert type="error">{loadError}</Alert> : (
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-navy-300 border-t-navy-900" />
        )}
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title={`${app.studentFirstName} ${app.studentLastName}`} maxWidth="max-w-2xl">
      <div className="flex items-center gap-2">
        <StatusBadge status={app.status} />
        <span className="text-sm text-navy-500">
          Applying for {app.yearGroupApplyingFor} · {app.boardingPreference === "boarding" ? "Boarding" : "Day"}
        </span>
      </div>

      {error && <div className="mt-3"><Alert type="error">{error}</Alert></div>}

      {/* Owner actions */}
      {isOwner && app.status === "draft" && (
        <div className="mt-4 flex gap-2">
          <Button variant="outline" onClick={onEdit}>Edit</Button>
          <Button onClick={() => run(() => admissionsApi.submit(app._id))} loading={busy}>Submit application</Button>
        </div>
      )}
      {isOwner && !["draft", "enrolled", "withdrawn"].includes(app.status) && app.status !== "accepted" && (
        <div className="mt-4">
          <Button variant="outline" onClick={() => run(() => admissionsApi.withdraw(app._id))} loading={busy}>Withdraw application</Button>
        </div>
      )}
      {isOwner && app.status === "accepted" && app.offerResponse?.accepted === null && (
        <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-medium text-emerald-800">An offer has been made — congratulations!</p>
          <div className="mt-3 flex gap-2">
            <Button
              onClick={async () => {
                setError(""); setBusy(true);
                try {
                  const { data } = await admissionsApi.respondToOffer(app._id, true);
                  setEnrollResult(data);
                  await load();
                } catch (err) {
                  setError(getErrorMessage(err));
                } finally { setBusy(false); }
              }}
              loading={busy}
            >
              Accept offer
            </Button>
            <Button variant="outline" onClick={() => run(() => admissionsApi.respondToOffer(app._id, false))} loading={busy}>
              Decline
            </Button>
          </div>
        </div>
      )}
      {app.status === "enrolled" && (
        <p className="mt-4 text-sm text-emerald-700">
          Enrolled — Student ID {app.enrolledStudent?.studentId}.
        </p>
      )}

      {/* Application details */}
      <Section title="Student">
        <Field label="Date of birth" value={new Date(app.dateOfBirth).toLocaleDateString()} />
        <Field label="Gender" value={app.gender} />
        <Field label="Nationality" value={app.nationality || "—"} />
      </Section>

      {(app.previousSchool?.name || app.previousSchool?.lastYearGroup) && (
        <Section title="Previous school">
          <Field label="School" value={app.previousSchool.name || "—"} />
          <Field label="Last year group" value={app.previousSchool.lastYearGroup || "—"} />
        </Section>
      )}

      <Section title="Documents">
        <DocumentsChecklist app={app} isStaff={isStaff} isOwner={isOwner} onChanged={load} setError={setError} />
      </Section>

      <Section title="Application fee">
        <FeeStatus app={app} isStaff={isStaff} onChanged={load} setError={setError} />
      </Section>

      {isStaff && (
        <>
          <Section title="Review">
            {["submitted", "documents_required"].includes(app.status) && (
              <Button variant="outline" onClick={() => run(() => admissionsApi.startReview(app._id, ""))} loading={busy}>
                Start review
              </Button>
            )}
            {!["submitted", "documents_required"].includes(app.status) && app.status !== "draft" && (
              <p className="text-sm text-navy-500">Reviewed.</p>
            )}
          </Section>

          <InterviewForm app={app} onChanged={load} setError={setError} />
          <AssessmentForm app={app} onChanged={load} setError={setError} />
          <DecisionForm app={app} onChanged={load} setError={setError} />
        </>
      )}

      {!isStaff && app.interview?.scheduledAt && (
        <Section title="Interview">
          <Field label="Scheduled for" value={new Date(app.interview.scheduledAt).toLocaleString()} />
          {app.interview.location && <Field label="Location" value={app.interview.location} />}
          <Field label="Status" value={app.interview.completed ? "Completed" : "Upcoming"} />
        </Section>
      )}

      {!isStaff && app.assessment?.scheduledAt && (
        <Section title="Entrance assessment">
          {app.assessment.scheduledAt && <Field label="Scheduled for" value={new Date(app.assessment.scheduledAt).toLocaleString()} />}
          <Field label="Status" value={app.assessment.completed ? "Completed" : "Upcoming"} />
        </Section>
      )}

      <Section title="Timeline">
        <ul className="space-y-2">
          {app.timeline.slice().reverse().map((t, i) => (
            <li key={i} className="text-sm">
              <span className="font-medium text-navy-900 capitalize">{t.status.replace(/_/g, " ")}</span>
              {t.note && <span className="text-navy-500"> — {t.note}</span>}
              <span className="ml-2 text-xs text-navy-400">{new Date(t.changedAt).toLocaleString()}</span>
            </li>
          ))}
        </ul>
      </Section>

      {enrollResult && (
        <EnrollCredentialsModal result={enrollResult} onClose={() => setEnrollResult(null)} />
      )}
    </Modal>
  );
}

function Section({ title, children }) {
  return (
    <section className="mt-6 border-t border-navy-100 pt-4">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-navy-500">{title}</h3>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Field({ label, value }) {
  return (
    <p className="text-sm"><span className="text-navy-500">{label}:</span> <span className="text-charcoal">{value}</span></p>
  );
}

function DocumentsChecklist({ app, isStaff, isOwner, onChanged, setError }) {
  const [checklist, setChecklist] = useState(app.documentsChecklist);
  const [savingStaff, setSavingStaff] = useState(false);
  const [uploadingName, setUploadingName] = useState(null);
  const [downloadingName, setDownloadingName] = useState(null);
  const fileInputRefs = {};

  useEffect(() => setChecklist(app.documentsChecklist), [app.documentsChecklist]);

  const toggleStaff = (name) =>
    setChecklist((c) => c.map((d) => (d.name === name ? { ...d, verifiedByStaff: !d.verifiedByStaff } : d)));

  const saveStaffVerification = async () => {
    setError("");
    setSavingStaff(true);
    try {
      await admissionsApi.updateDocuments(app._id, checklist.map((d) => ({ name: d.name, verifiedByStaff: d.verifiedByStaff })));
      onChanged();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingStaff(false);
    }
  };

  const onPickFile = (docName, e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file later
    if (!file) return;
    uploadFile(docName, file);
  };

  const uploadFile = async (docName, file) => {
    setError("");
    setUploadingName(docName);
    try {
      if (isStaff) {
        await admissionsApi.uploadDocumentAsStaff(app._id, docName, file);
      } else {
        await admissionsApi.uploadDocument(app._id, docName, file);
      }
      onChanged();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setUploadingName(null);
    }
  };

  const onDownload = async (docName, fileName) => {
    setError("");
    setDownloadingName(docName);
    try {
      await admissionsApi.downloadDocument(app._id, docName, fileName);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setDownloadingName(null);
    }
  };

  return (
    <div>
      <ul className="divide-y divide-navy-100 rounded-md border border-navy-100">
        {checklist.map((d) => (
          <li key={d.name} className="p-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-navy-900">{d.name}</p>
                {d.fileName ? (
                  <p className="text-xs text-navy-500">
                    {d.fileName} · uploaded {new Date(d.uploadedAt).toLocaleDateString()}
                  </p>
                ) : (
                  <p className="text-xs text-navy-400">No file uploaded yet</p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {d.fileName && (
                  <Button
                    variant="ghost"
                    onClick={() => onDownload(d.name, d.fileName)}
                    loading={downloadingName === d.name}
                  >
                    Download
                  </Button>
                )}
                {(isOwner || isStaff) && (
                  <>
                    <input
                      ref={(el) => (fileInputRefs[d.name] = el)}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                      className="hidden"
                      onChange={(e) => onPickFile(d.name, e)}
                    />
                    <Button
                      variant="outline"
                      onClick={() => fileInputRefs[d.name]?.click()}
                      loading={uploadingName === d.name}
                    >
                      {d.fileName ? "Replace" : isStaff && !isOwner ? "Upload for applicant" : "Upload"}
                    </Button>
                  </>
                )}
              </div>
            </div>

            <label className="mt-2 flex items-center gap-2 text-xs text-navy-500">
              <input type="checkbox" checked={d.verifiedByStaff} disabled={!isStaff} onChange={() => toggleStaff(d.name)} />
              Verified as received by the school office
            </label>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-navy-400">
        A parent uploading a file marks it provided automatically, but still needs school
        verification before an offer can be made. Staff can upload on an applicant's behalf too
        (for documents received in person, by email, or scanned in) — that upload counts as
        verification immediately, since staff have seen the document directly.
      </p>
      {isStaff && (
        <Button variant="outline" onClick={saveStaffVerification} loading={savingStaff} className="mt-2">
          Save verification
        </Button>
      )}
    </div>
  );
}

function FeeStatus({ app, isStaff, onChanged, setError }) {
  const [saving, setSaving] = useState(false);

  const setStatus = async (status) => {
    setError("");
    setSaving(true);
    try {
      await admissionsApi.updateFee(app._id, status);
      onChanged();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex items-center gap-3">
      <p className="text-sm">{app.applicationFee.currency} {app.applicationFee.amount}</p>
      <StatusBadge status={app.applicationFee.status} />
      {isStaff && (
        <SelectField label="" value={app.applicationFee.status} onChange={(e) => setStatus(e.target.value)} disabled={saving} className="w-36">
          <option value="unpaid">Unpaid</option>
          <option value="paid">Mark paid</option>
          <option value="waived">Waive</option>
        </SelectField>
      )}
    </div>
  );
}

function InterviewForm({ app, onChanged, setError }) {
  const [form, setForm] = useState({
    scheduledAt: app.interview?.scheduledAt ? app.interview.scheduledAt.slice(0, 16) : "",
    location: app.interview?.location || "",
    notes: app.interview?.notes || "",
    completed: app.interview?.completed || false,
    outcome: app.interview?.outcome || "",
  });
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!form.scheduledAt) return;
    setError("");
    setSaving(true);
    try {
      await admissionsApi.scheduleInterview(app._id, form);
      onChanged();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section title="Interview">
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Date & time" type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm((f) => ({ ...f, scheduledAt: e.target.value }))} />
          <TextField label="Location" value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))} />
        </div>
        <TextField label="Notes" value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
        <label className="flex items-center gap-2 text-sm text-navy-700">
          <input type="checkbox" checked={form.completed} onChange={(e) => setForm((f) => ({ ...f, completed: e.target.checked }))} />
          The interview has taken place
        </label>
        {form.completed && (
          <TextField label="Outcome / notes from the interview" value={form.outcome} onChange={(e) => setForm((f) => ({ ...f, outcome: e.target.value }))} />
        )}
        <Button variant="outline" onClick={save} loading={saving}>
          {app.interview?.scheduledAt ? "Save interview" : "Schedule interview"}
        </Button>
      </div>
    </Section>
  );
}

function AssessmentForm({ app, onChanged, setError }) {
  const [form, setForm] = useState({
    scheduledAt: app.assessment?.scheduledAt ? app.assessment.scheduledAt.slice(0, 16) : "",
    notes: app.assessment?.notes || "",
    score: app.assessment?.score ?? "",
    passMark: app.assessment?.passMark ?? "",
    completed: app.assessment?.completed || false,
  });
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setError("");
    setSaving(true);
    try {
      await admissionsApi.scheduleAssessment(app._id, {
        scheduledAt: form.scheduledAt || undefined,
        notes: form.notes || undefined,
        score: form.score !== "" ? Number(form.score) : undefined,
        passMark: form.passMark !== "" ? Number(form.passMark) : undefined,
        completed: form.completed,
      });
      onChanged();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const hasResult = app.assessment?.score !== null && app.assessment?.score !== undefined
    && app.assessment?.passMark !== null && app.assessment?.passMark !== undefined;
  const passed = hasResult && app.assessment.score >= app.assessment.passMark;

  return (
    <Section title="Entrance assessment">
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-3">
          <TextField label="Date & time" type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm((f) => ({ ...f, scheduledAt: e.target.value }))} />
          <TextField label="Pass mark" type="number" value={form.passMark} onChange={(e) => setForm((f) => ({ ...f, passMark: e.target.value }))} />
          <TextField label="Score" type="number" value={form.score} onChange={(e) => setForm((f) => ({ ...f, score: e.target.value }))} />
        </div>
        <TextField label="Notes" value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
        <label className="flex items-center gap-2 text-sm text-navy-700">
          <input type="checkbox" checked={form.completed} onChange={(e) => setForm((f) => ({ ...f, completed: e.target.checked }))} />
          The assessment has taken place
        </label>
        {hasResult && (
          <p className="text-sm">
            Result: <span className={`font-medium ${passed ? "text-emerald-700" : "text-red-600"}`}>
              {app.assessment.score}/{app.assessment.passMark} pass mark — {passed ? "Passed" : "Did not meet pass mark"}
            </span>
          </p>
        )}
        <Button variant="outline" onClick={save} loading={saving}>Save assessment</Button>
      </div>
    </Section>
  );
}

function DecisionForm({ app, onChanged, setError }) {
  const [outcome, setOutcome] = useState(app.decision?.outcome || "accepted");
  const [notes, setNotes] = useState(app.decision?.notes || "");
  const [blockedReason, setBlockedReason] = useState("");
  const [saving, setSaving] = useState(false);

  const canDecide = !["accepted", "waitlisted", "rejected", "enrolled", "withdrawn"].includes(app.status);

  const documentsVerified = app.documentsChecklist.every((d) => d.verifiedByStaff);
  const interviewDone = !app.interview?.scheduledAt || app.interview.completed;
  const assessmentDone = !app.assessment?.scheduledAt || app.assessment.completed;
  const readyToAccept = documentsVerified && interviewDone && assessmentDone;

  const save = async (override = false) => {
    setError("");
    setBlockedReason("");
    setSaving(true);
    try {
      await admissionsApi.recordDecision(app._id, { outcome, notes, override });
      onChanged();
    } catch (err) {
      if (outcome === "accepted" && !override) {
        setBlockedReason(getErrorMessage(err));
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setSaving(false);
    }
  };

  if (!canDecide) {
    return (
      <Section title="Decision">
        <p className="text-sm text-navy-500">
          Decision recorded: <span className="font-medium capitalize">{app.decision?.outcome}</span>
          {app.decision?.notes && ` — ${app.decision.notes}`}
        </p>
      </Section>
    );
  }

  return (
    <Section title="Decision">
      <div className="space-y-3">
        {outcome === "accepted" && (
          <ul className="space-y-1 rounded-md border border-navy-100 bg-navy-50/40 p-3 text-sm">
            <ReadinessRow ok={documentsVerified} label="All documents verified by staff" />
            <ReadinessRow ok={interviewDone} label={app.interview?.scheduledAt ? "Interview completed" : "No interview scheduled"} />
            <ReadinessRow ok={assessmentDone} label={app.assessment?.scheduledAt ? "Assessment completed" : "No assessment scheduled"} />
          </ul>
        )}

        {blockedReason && (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <p>{blockedReason}</p>
            <Button variant="outline" className="mt-2" onClick={() => save(true)} loading={saving}>
              Override and accept anyway
            </Button>
          </div>
        )}

        <SelectField label="Outcome" value={outcome} onChange={(e) => { setOutcome(e.target.value); setBlockedReason(""); }}>
          <option value="accepted">Accept</option>
          <option value="waitlisted">Waitlist</option>
          <option value="rejected">Reject</option>
        </SelectField>
        <TextField label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <Button onClick={() => save(false)} loading={saving} disabled={outcome === "accepted" && !readyToAccept && blockedReason === ""}>
          Record decision
        </Button>
        {outcome === "accepted" && !readyToAccept && (
          <p className="text-xs text-navy-400">
            Not all readiness checks are met — you'll be offered an override if you proceed.
          </p>
        )}
      </div>
    </Section>
  );
}

function ReadinessRow({ ok, label }) {
  return (
    <li className={`flex items-center gap-2 ${ok ? "text-emerald-700" : "text-navy-500"}`}>
      <span className={`inline-block h-1.5 w-1.5 rounded-full ${ok ? "bg-emerald-500" : "bg-navy-300"}`} />
      {label}
    </li>
  );
}

function EnrollCredentialsModal({ result, onClose }) {
  const [copied, setCopied] = useState(false);
  const text = `Email: ${result.credentials.email}\nTemporary password: ${result.credentials.tempPassword}`;

  const copy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Modal open onClose={onClose} title="Enrolled!">
      <p className="text-sm text-navy-600">
        Your child's student account is ready — Student ID {result.student.studentId}. Save
        these sign-in details, they're shown only once.
      </p>
      <div className="mt-4 space-y-2 rounded-md border border-navy-100 bg-navy-50/50 p-4 text-sm">
        <div><span className="text-navy-500">Email:</span> <span className="font-medium">{result.credentials.email}</span></div>
        <div><span className="text-navy-500">Temporary password:</span> <span className="font-mono font-medium">{result.credentials.tempPassword}</span></div>
      </div>
      <Button variant="outline" className="mt-4 w-full" onClick={copy}>
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        {copied ? "Copied" : "Copy to clipboard"}
      </Button>
    </Modal>
  );
}
