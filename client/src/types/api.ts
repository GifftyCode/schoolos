// Shapes returned by the Express API (see server/utils and controllers).
export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

export interface FieldIssue {
  field: string;
  message: string;
}

export interface ApiErrorBody {
  success: false;
  message: string;
  details?: FieldIssue[];
}

export interface Paginated<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
