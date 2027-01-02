export type Audience = "all" | "men" | "women" | "kids" | "unisex";
export type Department = "all" | "clothes" | "shoes" | "accessories";
export type Subcategory =
  | "all"
  | "tshirt"
  | "sweater"
  | "hoodies"
  | "running"
  | "basketball"
  | "lifestyle"
  | "hat"
  | "jewelry"
  | "socks";

export type ProductStatus = "active" | "inactive";

export type PaymentStatus = "pending" | "paid" | "failed" | "expired" | "refunded";

export type CanonicalOrderStatus =
  | "pending_payment"
  | "paid"
  | "processing"
  | "shipped"
  | "delivered"
  | "cancelled";

export type OrderStatus = CanonicalOrderStatus | "confirmed" | "out_for_delivery";

export type Product = {
  id: number;
  slug?: string;
  title: string;
  name?: string;
  description: string;
  price: number;
  stock: number;
  thumbnail: string;
  image_url?: string;
  status?: ProductStatus;
  categoryId?: number | null;
  category: string;

  audience?: Audience;
  department?: Department;
  subcategory?: Subcategory;

  fabric?: string | null;
  sizes?: string[];
  sizeStock?: Record<string, number>;
  imageWidth?: number;
  imageHeight?: number;
  capsuleId?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type CartItem = {
  productId: number;
  title: string;
  price: number;
  thumbnail: string;
  size?: string;
  quantity: number;
  selected?: boolean;
  maxStock?: number;
  lineTotal?: number;
};

export type CartValidationReason =
  | "missing"
  | "inactive"
  | "invalid_size"
  | "insufficient_stock"
  | "invalid_quantity"
  | null;

export type CartValidationItem = {
  productId: number | null;
  size: string | null;
  available: boolean;
  reason: CartValidationReason;
  livePrice: number | null;
  availableStock: number;
  title: string | null;
};

export type CartValidationResponse = {
  items: CartValidationItem[];
  hasIssues: boolean;
};

export type ShippingMethod =
  | "phnom_penh_express"
  | "phnom_penh_standard"
  | "provincial";

export type PaymentMethod = "khqr" | "cod" | "card";

export type Customer = {
  name: string;
  email: string;
  phone: string;
  telegram?: string;
  address: string;

  cityProvince: string;
  khanDistrict?: string;
  sangkatCommune?: string;
  streetAddress: string;
  landmark?: string;

  street?: string;
  apartment?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  country?: string;

  shippingMethod?: ShippingMethod;
  shippingCost?: number;
  paymentMethod?: PaymentMethod;
  cardNumberLast4?: string;
  orderNotes?: string;
};

export type PaymentRecord = {
  id: number;
  orderId: number;
  method: PaymentMethod;
  provider: string;
  status: PaymentStatus;
  amountUsd: number;
  amountKhr: number;
  currency: "USD" | "KHR";
  khqrMd5?: string | null;
  externalRef?: string | null;
  expiresAt?: string | null;
  paidAt?: string | null;
  createdAt?: string | null;
};

export type Order = {
  id: string;
  receiptToken?: string;
  dbId?: number;
  customerId?: number;
  createdAt: string;
  paidAt?: string | null;
  customer: Customer;
  items: CartItem[];
  subtotal: number;
  shippingCost: number;
  tax: number;
  total: number;
  totalKhr?: number;
  trackingNumber?: string;
  status?: OrderStatus;
  paymentStatus?: PaymentStatus;
  payment?: PaymentRecord | null;
};

export type KhqrPayload = {
  qr_string: string;
  md5: string;
  amount: number;
  currency: "USD" | "KHR";
  merchant_name: string;
  merchant_city: string;
  bakong_account_id: string;
  bill_number: string;
  mode: "demo" | "live";
  allowDemoConfirm: boolean;
};

export type KhqrVerification = {
  configured: boolean;
  paid: boolean;
  status: string;
  message?: string;
  error?: string;
  httpStatus?: number;
  errorCode?: number;
};

export type CapsuleMeta = {
  id: string;
  receiptToken?: string;
  dbId?: number;
  slug: string;
  name: string;
  subtitle: string;
  badge: string;
  sortOrder?: number;
  productIds: number[];
};

export type CapsuleGroup = {
  capsule: CapsuleMeta;
  products: Product[];
};

export type AdminUser = {
  id: number;
  email: string;
  name: string;
};

export type AdminCategoryOption = {
  id: number;
  parentId: number | null;
  parentSlug: string | null;
  name: string;
  slug: string;
};

export type AdminCapsuleOption = {
  id: number;
  slug: string;
  name: string;
  subtitle?: string | null;
  badge?: string | null;
  sortOrder: number;
};

export type AdminTaxonomiesResponse = {
  categories: AdminCategoryOption[];
  capsules: AdminCapsuleOption[];
};

export type CatalogInitialFilters = {
  audience: Audience;
  department: Department;
  subcategory: Subcategory;
  capsule: string;
  q: string;
  sort: "featured" | "price-asc" | "price-desc";
};

export type ProductQueryFilters = {
  q?: string;
  audience?: string;
  dept?: string;
  department?: string;
  subcategory?: string;
  capsule?: string;
  sort?: "featured" | "price-asc" | "price-desc";
};

export type CreateOrderPayload = {
  customer: Partial<Customer> & {
    name: string;
    email: string;
    phone: string;
    cityProvince: string;
    shippingMethod: ShippingMethod;
    paymentMethod: PaymentMethod;
  };
  items: { productId: number; quantity: number; size?: string }[];
  currency?: "USD" | "KHR";
};

export type CreateOrderResponse = {
  order: Order;
  receiptToken?: string;
  khqr?: KhqrPayload;
};

export type KhqrVerifyResponse = {
  paid: boolean;
  verification: KhqrVerification;
  order: Order;
};

export type CheckoutConfig = {
  allowDemoCard: boolean;
  allowDemoAutofill: boolean;
  khqrMode: "demo" | "live";
  allowDemoConfirm: boolean;
  supportedKhqrCurrencies: Array<"USD" | "KHR">;
};

export type AdminListParams = {
  q?: string;
  status?: string;
  paymentMethod?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  perPage?: number;
};

type AdminPageMeta = {
  total: number;
  page: number;
  perPage: number;
  pages: number;
};

export type AdminProductsResponse = AdminPageMeta & {
  products: Product[];
  summary: { active: number; inactive: number; lowStock: number };
};

export type AdminOrderStatusCounts = Record<
  "all" | CanonicalOrderStatus,
  number
>;

export type AdminOrdersResponse = AdminPageMeta & {
  orders: Order[];
  summary: {
    pendingPayment: number;
    paidRevenue: number;
    unpaidCodTotal: number;
    unpaidCodCount: number;
  };
  statusCounts?: AdminOrderStatusCounts;
};

export type AdminAnalyticsRange = "7d" | "30d" | "90d";

export type AdminDashboardSummary = {
  paidRevenue: number;
  paidOrders: number;
  totalOrders: number;
  pendingPaymentOrders: number;
  processingOrders: number;
  shippedOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  unpaidCodTotal: number;
  unpaidCodCount: number;
  refundedAmount: number;
  activeProducts: number;
  inactiveProducts: number;
  lowStockProducts: number;
  lowStockSizes: number;
  outOfStockProducts: number;
  lowStockThreshold: number;
};

export type AdminDailySalesPoint = {
  date: string;
  revenue: number;
  orders: number;
};

export type AdminSalesAnalytics = {
  range: AdminAnalyticsRange;
  from: string;
  to: string;
  timezone: string;
  grossRevenue: number;
  paidOrders: number;
  averageOrderValue: number;
  dailySales: AdminDailySalesPoint[];
};

export type AdminTopProduct = {
  productId: number | null;
  title: string;
  thumbnail: string;
  unitsSold: number;
  orderCount: number;
  grossRevenue: number;
  currentStock: number | null;
};

export type AdminLowStockItem = {
  id: number;
  title: string;
  thumbnail: string;
  stock: number;
  category: string | null;
  lowSizes: Array<{ sizeLabel: string; stock: number }>;
};

export type AdminDashboardResponse = {
  summary: AdminDashboardSummary;
  sales: AdminSalesAnalytics;
  recentOrders: Order[];
  topProducts: AdminTopProduct[];
  lowStockItems: AdminLowStockItem[];
};

export type AdminProductPayload = {
  name?: string;
  title?: string;
  slug?: string;
  description: string;
  price: number;
  stock: number;
  image_url: string;
  status: ProductStatus;
  category?: string;
  categoryId?: number | null;
  audience?: Audience;
  department?: string;
  subcategory?: string;
  fabric?: string | null;
  sizes?: string[];
  sizeStock?: Record<string, number>;
  capsuleId?: string | null;
};

export type UserAddress = {
  cityProvince: string;
  khanDistrict?: string;
  sangkatCommune?: string;
  streetAddress: string;
  landmark?: string;
  street?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  country?: string;
};

export type User = {
  id: number | string;
  name: string;
  email: string;
  phone?: string;
  telegram?: string | null;
  registeredAt?: string | null;
  address?: UserAddress | null;
};

export type CustomerRegisterPayload = {
  name: string;
  email: string;
  phone: string;
  password: string;
  telegram?: string;
  address?: Partial<UserAddress> | null;
};

export type CustomerProfilePayload = {
  name?: string;
  phone?: string;
  telegram?: string;
  address?: Partial<UserAddress> | null;
};

export type CustomerOrdersSummary = {
  total: number;
  pendingPayment: number;
  active: number;
  delivered: number;
};

export type CustomerOrdersResponse = {
  orders: Order[];
  summary: CustomerOrdersSummary;
  total: number;
  page: number;
  perPage: number;
  pages: number;
};

export type AdminAlertEventType = "order_created" | "payment_confirmed";

export type AdminAlert = {
  id: number;
  orderId: number;
  eventType: AdminAlertEventType;
  title: string;
  message: string;
  orderCode: string;
  orderStatus: CanonicalOrderStatus;
  paymentMethod?: PaymentMethod | null;
  amountUsd: number;
  amountKhr: number;
  customerName: string;
  isRead: boolean;
  readAt?: string | null;
  telegramSentAt?: string | null;
  telegramError?: string | null;
  createdAt?: string | null;
};

export type AdminAlertsResponse = {
  alerts: AdminAlert[];
  total: number;
  unreadCount: number;
  telegramConfigured: boolean;
  realtimeEnabled: boolean;
};

export type AdminRealtimeConfig = {
  enabled: boolean;
  supabaseUrl: string | null;
  supabaseKey: string | null;
  channelTopic: string | null;
  eventName: string;
};

export type AdminRealtimeStatus =
  | "connecting"
  | "live"
  | "polling"
  | "error";

export type AdminBroadcastSignal = {
  alertId: number | null;
  eventType: AdminAlertEventType | "order_status_updated";
  orderCode: string;
  status: CanonicalOrderStatus;
  createdAt?: string | null;
};
