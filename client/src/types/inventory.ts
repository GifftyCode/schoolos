export interface StockItem { id: string; sku: string; name: string; category: string; unit: string; location: string; quantity: number; reorderLevel: number; unitCost: number; value: number; low: boolean; supplier: { id: string; name: string } | null; notes: string; active: boolean }
export interface Movement { id: string; type: "received" | "issued" | "returned" | "adjusted"; delta: number; balanceAfter: number; reason: string; reference: string; to: string; unitCost: number | null; supplier: string; by: string; at: string }
export type AssetStatus = "in_use" | "in_store" | "under_repair" | "lost" | "disposed";
export interface AssetItem {
  id: string; tag: string; name: string; category: string; serialNumber: string; status: AssetStatus; condition: "new" | "good" | "fair" | "poor"; location: string;
  assignedTo: { id: string; name: string } | null; purchaseDate: string | null; purchasePrice: number; supplier: { id: string; name: string } | null; warrantyExpiry: string | null; notes: string;
  history?: { kind: string; note: string; cost: number | null; at: string }[];
}
export interface Supplier { id: string; name: string; contactName: string; phone: string; email: string; address: string; notes: string; active: boolean }
export interface RequisitionItem { id: string; requester?: string; purpose: string; status: "pending" | "issued" | "rejected" | "cancelled"; note: string; createdAt: string; decidedAt: string | null; decidedBy: string | null; items: { itemId: string; name: string; unit: string; quantity: number; issued: number }[] }
export interface CatalogueItem { id: string; name: string; category: string; unit: string; availability: "in_stock" | "low" | "out" }
export interface InventoryOverview {
  items: number; stockValue: number; lowStock: { id: string; name: string; quantity: number; unit: string; reorderLevel: number }[];
  assets: { total: number; byStatus: Record<string, number>; value: number }; warrantyExpiring: { id: string; tag: string; name: string; date: string; daysLeft: number }[]; pendingRequests: number;
  recent: { id: string; item: string; unit: string; type: string; delta: number; balanceAfter: number; by: string; at: string; to: string; reason: string }[];
}
