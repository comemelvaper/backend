export interface BudgetItem {
  id?: string;
  productId?: string;
  productName?: string;
  name?: string;
  quantity: number;
  unitPrice?: number;
  pvp?: number;
  pvpUnidadBase?: number;
  pvpFolios?: number;
  pvpTintas?: number;
  pvpMaquinas?: number;
  pvpMaterials?: Record<string, number>;
}

export interface BudgetDetails {
  items: BudgetItem[];
  discountPercent?: number;
  pvpDiseno?: number;
  pvpManoObra?: number;
  pvpBruto?: number;
  pvpConDescuento?: number;
}
