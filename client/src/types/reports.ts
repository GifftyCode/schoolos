export interface ReportFilter { key: string; label: string; type: "date" | "select" | "text"; default?: string; placeholder?: string; options?: [string, string][] }
export interface ReportInfo { id: string; title: string; description: string; filters: ReportFilter[] }
