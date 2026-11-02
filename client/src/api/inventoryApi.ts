import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { AssetItem, CatalogueItem, InventoryOverview, Movement, RequisitionItem, StockItem, Supplier } from "@/types/inventory";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);
interface Page<T> { items: T[]; total: number; page: number; totalPages?: number }
type Body = Record<string, unknown>;

export const inventoryApi = {
  overview: () => unwrap<InventoryOverview>(api.get("/inventory/overview")),
  items: (params: { q?: string; category?: string; low?: boolean; page?: number }) => unwrap<Page<StockItem> & { categories: string[] }>(api.get("/inventory/items", { params: { ...params, low: params.low ? "true" : undefined, limit: 20 } })),
  item: (id: string) => unwrap<{ item: StockItem; movements: Movement[] }>(api.get(`/inventory/items/${id}`)),
  saveItem: (id: string | null, body: Body) => unwrap<{ item: StockItem }>(id ? api.patch(`/inventory/items/${id}`, body) : api.post("/inventory/items", body)),
  move: (id: string, action: "receive" | "issue" | "return" | "adjust", body: Body) => unwrap<{ item: StockItem; balanceAfter: number }>(api.post(`/inventory/items/${id}/${action}`, body)),

  assets: (params: { q?: string; status?: string; category?: string; page?: number }) => unwrap<Page<AssetItem> & { categories: string[] }>(api.get("/inventory/assets", { params: { ...params, limit: 20 } })),
  asset: (id: string) => unwrap<{ asset: AssetItem }>(api.get(`/inventory/assets/${id}`)),
  saveAsset: (id: string | null, body: Body) => unwrap<{ asset: AssetItem }>(id ? api.patch(`/inventory/assets/${id}`, body) : api.post("/inventory/assets", body)),
  assignAsset: (id: string, body: Body) => unwrap<{ asset: AssetItem }>(api.post(`/inventory/assets/${id}/assign`, body)),
  assetStatus: (id: string, body: Body) => unwrap<{ asset: AssetItem }>(api.post(`/inventory/assets/${id}/status`, body)),
  maintenance: (id: string, body: Body) => unwrap<{ asset: AssetItem }>(api.post(`/inventory/assets/${id}/maintenance`, body)),
  people: (q: string) => unwrap<{ people: { id: string; name: string; role: string }[] }>(api.get("/inventory/people", { params: { q } })).then((d) => d.people),

  suppliers: () => unwrap<{ suppliers: Supplier[] }>(api.get("/inventory/suppliers")).then((d) => d.suppliers),
  saveSupplier: (id: string | null, body: Body) => unwrap<{ supplier: Supplier }>(id ? api.patch(`/inventory/suppliers/${id}`, body) : api.post("/inventory/suppliers", body)),

  catalogue: (q: string) => unwrap<{ items: CatalogueItem[] }>(api.get("/inventory/catalogue", { params: { q: q || undefined } })).then((d) => d.items),
  request: (body: { items: { itemId: string; quantity: number }[]; purpose?: string }) => unwrap<{ requisition: RequisitionItem }>(api.post("/inventory/requisitions", body)),
  requisitions: (params: { scope: "mine" | "all"; status?: string }) => unwrap<Page<RequisitionItem>>(api.get("/inventory/requisitions", { params })),
  cancelRequest: (id: string) => api.post(`/inventory/requisitions/${id}/cancel`),
  decide: (id: string, body: { decision: "issue" | "reject"; quantities?: Record<string, number>; note?: string }) => unwrap<{ requisition: RequisitionItem }>(api.post(`/inventory/requisitions/${id}/decision`, body)),
};
