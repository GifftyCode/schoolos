import { useEffect, useState } from "react";
import { admissionsApi } from "../../api/admissionsApi";
import { DataTable } from "../../components/ui/DataTable";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { Button } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { formatDay } from "@/lib/format";

export default function DocumentsPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloadingKey, setDownloadingKey] = useState(null);

  useEffect(() => {
    admissionsApi.myDocuments().then(({ data }) => setRows(data.documents)).finally(() => setLoading(false));
  }, []);

  const onDownload = async (row) => {
    const key = `${row.applicationId}-${row.documentName}`;
    setError("");
    setDownloadingKey(key);
    try {
      await admissionsApi.downloadDocument(row.applicationId, row.documentName, row.fileName);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setDownloadingKey(null);
    }
  };

  return (
    <div>
      <h1 className="font-display text-3xl font-medium tracking-tight text-fg">Documents</h1>
      <p className="mt-1 text-sm text-fg-muted">
        Documents you've uploaded for admissions applications. School-wide policy
        and form documents will appear here too once that module is built.
      </p>

      {error && <div className="mt-4"><Alert type="error">{error}</Alert></div>}

      <div className="mt-6">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No documents uploaded yet — upload them from an application under Admissions."
          columns={[
            { key: "document", header: "Document", render: (r) => r.documentName },
            { key: "student", header: "For", render: (r) => r.studentName },
            { key: "file", header: "File", render: (r) => r.fileName },
            { key: "uploaded", header: "Uploaded", render: (r) => formatDay(r.uploadedAt) },
            { key: "verified", header: "Verified", render: (r) => (
              <StatusBadge status={r.verifiedByStaff ? "verified" : "pending_verification"} />
            ) },
            { key: "action", header: "", render: (r) => (
              <Button
                variant="ghost"
                onClick={() => onDownload(r)}
                loading={downloadingKey === `${r.applicationId}-${r.documentName}`}
              >
                Download
              </Button>
            ) },
          ]}
        />
      </div>
    </div>
  );
}
