import { Loader2, Inbox } from "lucide-react";

// columns: [{ key, header, render?: (row) => node }]
export function DataTable({ columns, rows, loading, emptyMessage = "Nothing here yet." }) {
  return (
    <div className="overflow-hidden rounded-lg border border-navy-100 bg-white">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-navy-100 text-sm">
          <thead className="bg-navy-50/60">
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-navy-500"
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-navy-100">
            {loading ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-12 text-center">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin text-navy-400" />
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-12 text-center text-navy-500">
                  <Inbox className="mx-auto mb-2 h-6 w-6 text-navy-300" />
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              rows.map((row, i) => (
                <tr key={row._id || i} className="hover:bg-navy-50/40">
                  {columns.map((c) => (
                    <td key={c.key} className="whitespace-nowrap px-4 py-3 text-charcoal">
                      {c.render ? c.render(row) : row[c.key]}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
