import type { Db } from "mongodb";
import type {
  AttachmentDoc,
  AuditDoc,
  ContainerTypeDoc,
  CounterDoc,
  CustomerDoc,
  CycleCountDoc,
  GenealogyDoc,
  HoldDoc,
  InboundShipmentDoc,
  InspectionDoc,
  InventoryTxnDoc,
  ItemDoc,
  LocationDoc,
  LotDoc,
  LpnDoc,
  MigrationDoc,
  PrintJobDoc,
  ProductionOrderDoc,
  PurchaseOrderDoc,
  QcSpecDoc,
  ReasonCodeDoc,
  ReceiptDoc,
  RecipeDoc,
  SalesOrderDoc,
  SampleDoc,
  SessionDoc,
  SettingsDoc,
  ShipmentDoc,
  SiteDoc,
  SupplierDoc,
  TaskDoc,
  ThrottleDoc,
  UserDoc,
} from "./types";

/** Typed accessors for every collection. Use these instead of db.collection("...") directly. */
export const col = (db: Db) => ({
  // master data
  sites: db.collection<SiteDoc>("sites"),
  locations: db.collection<LocationDoc>("locations"),
  items: db.collection<ItemDoc>("items"),
  qcSpecs: db.collection<QcSpecDoc>("qc_specs"),
  suppliers: db.collection<SupplierDoc>("suppliers"),
  customers: db.collection<CustomerDoc>("customers"),
  containerTypes: db.collection<ContainerTypeDoc>("container_types"),
  recipes: db.collection<RecipeDoc>("recipes"),
  reasonCodes: db.collection<ReasonCodeDoc>("reason_codes"),
  settings: db.collection<SettingsDoc>("settings"),
  // inbound
  purchaseOrders: db.collection<PurchaseOrderDoc>("purchase_orders"),
  inboundShipments: db.collection<InboundShipmentDoc>("inbound_shipments"),
  receipts: db.collection<ReceiptDoc>("receipts"),
  // inventory
  lots: db.collection<LotDoc>("lots"),
  lpns: db.collection<LpnDoc>("lpns"),
  txns: db.collection<InventoryTxnDoc>("inventory_transactions"),
  holds: db.collection<HoldDoc>("holds"),
  tasks: db.collection<TaskDoc>("tasks"),
  cycleCounts: db.collection<CycleCountDoc>("cycle_counts"),
  // quality
  inspections: db.collection<InspectionDoc>("qc_inspections"),
  samples: db.collection<SampleDoc>("qc_samples"),
  attachments: db.collection<AttachmentDoc>("attachments"),
  // production
  productionOrders: db.collection<ProductionOrderDoc>("production_orders"),
  genealogy: db.collection<GenealogyDoc>("genealogy"),
  // outbound
  salesOrders: db.collection<SalesOrderDoc>("sales_orders"),
  shipments: db.collection<ShipmentDoc>("shipments"),
  // system
  users: db.collection<UserDoc>("users"),
  sessions: db.collection<SessionDoc>("sessions"),
  throttle: db.collection<ThrottleDoc>("throttle"),
  audit: db.collection<AuditDoc>("audit_logs"),
  counters: db.collection<CounterDoc>("counters"),
  migrations: db.collection<MigrationDoc>("migrations"),
  printJobs: db.collection<PrintJobDoc>("print_jobs"),
});

export type Collections = ReturnType<typeof col>;
