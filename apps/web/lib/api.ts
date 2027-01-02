import {
  AdminAlert,
  AdminAlertsResponse,
  AdminAnalyticsRange,
  AdminDashboardResponse,
  AdminRealtimeConfig,
  AdminListParams,
  AdminOrdersResponse,
  AdminProductPayload,
  AdminProductsResponse,
  AdminTaxonomiesResponse,
  AdminUser,
  CanonicalOrderStatus,
  CapsuleGroup,
  CartValidationResponse,
  CheckoutConfig,
  CreateOrderPayload,
  CreateOrderResponse,
  CustomerOrdersResponse,
  CustomerProfilePayload,
  CustomerRegisterPayload,
  KhqrVerifyResponse,
  Order,
  Product,
  ProductQueryFilters,
  User,
} from "@/types";

export class ApiError extends Error {
  status: number;
  field?: string;

  constructor(message: string, status: number, field?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.field = field;
  }
}

export function getServerApiBase(): string {
  return (process.env.API_INTERNAL_URL || "http://127.0.0.1:5000").replace(
    /\/+$/,
    ""
  );
}

function normalizeProduct(raw: Product): Product {
  return {
    ...raw,
    title: raw.title || raw.name || "",
    thumbnail: raw.thumbnail || raw.image_url || "",
    image_url: raw.image_url || raw.thumbnail || "",
    category: raw.category || "",
    sizes: raw.sizes || [],
  };
}

function buildQueryString(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value && value.trim() !== "") {
      search.set(key, value.trim());
    }
  }
  const encoded = search.toString();
  return encoded ? `?${encoded}` : "";
}

async function parseApiResponse<T>(response: Response): Promise<T> {
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const errObj =
      data && typeof data === "object"
        ? (data as { error?: string; field?: string })
        : {};
    throw new ApiError(
      errObj.error || `Request failed (${response.status})`,
      response.status,
      errObj.field
    );
  }

  return data as T;
}

async function clientFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: "include",
    cache: "no-store",
  });
  return parseApiResponse<T>(response);
}

export async function serverGetProducts(
  filters: ProductQueryFilters = {}
): Promise<Product[]> {
  const query = buildQueryString({
    q: filters.q,
    audience: filters.audience,
    dept: filters.dept || filters.department,
    subcategory: filters.subcategory,
    capsule: filters.capsule,
    sort: filters.sort && filters.sort !== "featured" ? filters.sort : undefined,
  });

  const response = await fetch(`${getServerApiBase()}/api/products${query}`, {
    cache: "no-store",
  });
  const data = await parseApiResponse<{ products: Product[]; total: number }>(
    response
  );
  return (data.products || []).map(normalizeProduct);
}

export async function getProducts(
  filters: ProductQueryFilters = {}
): Promise<Product[]> {
  const query = buildQueryString({
    q: filters.q,
    audience: filters.audience,
    dept: filters.dept || filters.department,
    subcategory: filters.subcategory,
    capsule: filters.capsule,
    sort: filters.sort && filters.sort !== "featured" ? filters.sort : undefined,
  });

  const data = await clientFetch<{ products: Product[]; total: number }>(
    `/api/products${query}`
  );
  return (data.products || []).map(normalizeProduct);
}

export async function serverGetProductById(
  id: number
): Promise<Product | null> {
  const response = await fetch(`${getServerApiBase()}/api/products/${id}`, {
    cache: "no-store",
  });
  if (response.status === 404) {
    return null;
  }
  const data = await parseApiResponse<{ product: Product }>(response);
  return normalizeProduct(data.product);
}

export async function serverGetCapsules(): Promise<CapsuleGroup[]> {
  const response = await fetch(`${getServerApiBase()}/api/capsules`, {
    cache: "no-store",
  });
  const data = await parseApiResponse<{ capsules: CapsuleGroup[] }>(response);
  return (data.capsules || []).map((group) => ({
    capsule: group.capsule,
    products: (group.products || []).map(normalizeProduct),
  }));
}

export type ServerOrderLookupResult =
  | { status: "ok"; data: CreateOrderResponse }
  | { status: "not_found" | "forbidden" };

function buildReceiptTokenQuery(token?: string): string {
  if (!token || !token.trim()) return "";
  return `?token=${encodeURIComponent(token.trim())}`;
}

export async function serverGetOrderByCode(
  orderCode: string,
  token?: string,
  cookieHeader?: string
): Promise<ServerOrderLookupResult> {
  const headers = new Headers();
  if (cookieHeader) {
    headers.set("Cookie", cookieHeader);
  }
  const response = await fetch(
    `${getServerApiBase()}/api/orders/${encodeURIComponent(orderCode)}${buildReceiptTokenQuery(token)}`,
    { cache: "no-store", headers }
  );
  if (response.status === 404) {
    return { status: "not_found" };
  }
  if (response.status === 403 || response.status === 401) {
    return { status: "forbidden" };
  }
  const data = await parseApiResponse<CreateOrderResponse>(response);
  return { status: "ok", data };
}

export async function validateCart(
  items: { productId: number; quantity: number; size?: string }[]
): Promise<CartValidationResponse> {
  return clientFetch<CartValidationResponse>("/api/cart/validate", {
    method: "POST",
    body: JSON.stringify({ items }),
  });
}

export async function getCheckoutConfig(): Promise<CheckoutConfig> {
  return clientFetch<CheckoutConfig>("/api/checkout/config");
}

export async function createOrder(
  payload: CreateOrderPayload,
  idempotencyKey?: string
): Promise<CreateOrderResponse> {
  const headers: Record<string, string> = {};
  if (idempotencyKey && idempotencyKey.trim()) {
    headers["Idempotency-Key"] = idempotencyKey.trim();
  }
  return clientFetch<CreateOrderResponse>("/api/orders", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
}

export async function cancelOrder(
  orderCode: string,
  token?: string
): Promise<{ cancelled: boolean; order: Order }> {
  return clientFetch<{ cancelled: boolean; order: Order }>(
    `/api/orders/${encodeURIComponent(orderCode)}/cancel${buildReceiptTokenQuery(token)}`,
    { method: "POST" }
  );
}

export async function getOrderByCode(
  orderCode: string,
  token?: string
): Promise<CreateOrderResponse> {
  return clientFetch<CreateOrderResponse>(
    `/api/orders/${encodeURIComponent(orderCode)}${buildReceiptTokenQuery(token)}`
  );
}

export async function lookupOrder(
  orderCode: string,
  contact: string
): Promise<CreateOrderResponse> {
  return clientFetch<CreateOrderResponse>("/api/orders/lookup", {
    method: "POST",
    body: JSON.stringify({ orderCode, contact }),
  });
}

export async function verifyKhqr(
  orderCode: string,
  token?: string
): Promise<KhqrVerifyResponse> {
  return clientFetch<KhqrVerifyResponse>(
    `/api/orders/${encodeURIComponent(orderCode)}/khqr/verify${buildReceiptTokenQuery(token)}`,
    { method: "POST" }
  );
}

export async function confirmDemoKhqr(
  orderCode: string,
  token?: string
): Promise<{ confirmed: boolean; order: Order }> {
  return clientFetch<{ confirmed: boolean; order: Order }>(
    `/api/orders/${encodeURIComponent(orderCode)}/khqr/confirm-demo${buildReceiptTokenQuery(token)}`,
    { method: "POST" }
  );
}

export async function customerRegister(
  payload: CustomerRegisterPayload
): Promise<User> {
  const data = await clientFetch<{ user: User }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return data.user;
}

export async function customerLogin(
  email: string,
  password: string
): Promise<User> {
  const data = await clientFetch<{ user: User }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  return data.user;
}

export async function customerLogout(): Promise<void> {
  await clientFetch<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
}

export async function customerMe(): Promise<User | null> {
  try {
    const data = await clientFetch<{ user: User }>("/api/auth/me");
    return data.user;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      return null;
    }
    throw err;
  }
}

export async function customerUpdateProfile(
  payload: CustomerProfilePayload
): Promise<User> {
  const data = await clientFetch<{ user: User }>("/api/auth/profile", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  return data.user;
}

export async function customerChangePassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  await clientFetch<{ ok: boolean }>("/api/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function subscribeToNewsletter(
  email: string
): Promise<{ alreadySubscribed: boolean }> {
  return clientFetch<{ alreadySubscribed: boolean }>("/api/newsletter", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function customerGetOrders(params?: {
  status?: string;
  page?: number;
  perPage?: number;
}): Promise<CustomerOrdersResponse> {
  const query = buildQueryString({
    status: params?.status && params.status !== "all" ? params.status : undefined,
    page: params?.page ? String(params.page) : undefined,
    per_page: params?.perPage ? String(params.perPage) : undefined,
  });
  return clientFetch<CustomerOrdersResponse>(`/api/auth/orders${query}`);
}

export async function adminLogin(
  email: string,
  password: string
): Promise<AdminUser> {
  const data = await clientFetch<{ admin: AdminUser }>("/api/admin/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  return data.admin;
}

export async function adminLogout(): Promise<void> {
  await clientFetch<{ ok: boolean }>("/api/admin/logout", { method: "POST" });
}

export async function adminMe(): Promise<AdminUser | null> {
  try {
    const data = await clientFetch<{ admin: AdminUser }>("/api/admin/me");
    return data.admin;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      return null;
    }
    throw err;
  }
}

export async function adminGetTaxonomies(): Promise<AdminTaxonomiesResponse> {
  return clientFetch<AdminTaxonomiesResponse>("/api/admin/taxonomies");
}

function buildAdminListQuery(params: AdminListParams): string {
  return buildQueryString({
    q: params.q,
    status: params.status,
    payment_method: params.paymentMethod,
    date_from: params.dateFrom,
    date_to: params.dateTo,
    page: params.page ? String(params.page) : undefined,
    per_page: params.perPage ? String(params.perPage) : undefined,
  });
}

export async function adminGetDashboard(params?: {
  range?: AdminAnalyticsRange;
  lowStockThreshold?: number;
}): Promise<AdminDashboardResponse> {
  const query = buildQueryString({
    range: params?.range,
    low_stock_threshold: params?.lowStockThreshold
      ? String(params.lowStockThreshold)
      : undefined,
  });
  return clientFetch<AdminDashboardResponse>(
    `/api/admin/analytics/dashboard${query}`
  );
}

export async function adminGetProducts(
  params: AdminListParams = {}
): Promise<AdminProductsResponse> {
  const data = await clientFetch<AdminProductsResponse>(
    `/api/admin/products${buildAdminListQuery(params)}`
  );
  return { ...data, products: data.products.map(normalizeProduct) };
}

export async function adminGetProduct(id: number): Promise<Product> {
  const data = await clientFetch<{ product: Product }>(
    `/api/admin/products/${id}`
  );
  return normalizeProduct(data.product);
}

export async function adminCreateProduct(
  payload: AdminProductPayload
): Promise<Product> {
  const data = await clientFetch<{ product: Product }>("/api/admin/products", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return normalizeProduct(data.product);
}

export async function adminUpdateProduct(
  id: number,
  payload: Partial<AdminProductPayload>
): Promise<Product> {
  const data = await clientFetch<{ product: Product }>(
    `/api/admin/products/${id}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
  return normalizeProduct(data.product);
}

export async function adminDeleteProduct(id: number): Promise<void> {
  await clientFetch<{ deleted: boolean; id: number }>(
    `/api/admin/products/${id}`,
    { method: "DELETE" }
  );
}

export async function adminGetOrders(
  params: AdminListParams = {}
): Promise<AdminOrdersResponse> {
  return clientFetch<AdminOrdersResponse>(
    `/api/admin/orders${buildAdminListQuery(params)}`
  );
}

export async function adminGetOrder(orderCode: string): Promise<Order> {
  const data = await clientFetch<{ order: Order }>(
    `/api/admin/orders/${encodeURIComponent(orderCode)}`
  );
  return data.order;
}

export async function adminUpdateOrderStatus(
  orderCode: string,
  status: CanonicalOrderStatus
): Promise<Order> {
  const data = await clientFetch<{ order: Order }>(
    `/api/admin/orders/${encodeURIComponent(orderCode)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }
  );
  return data.order;
}

export async function adminGetAlerts(params?: {
  limit?: number;
  unreadOnly?: boolean;
}): Promise<AdminAlertsResponse> {
  const query = buildQueryString({
    limit: params?.limit ? String(params.limit) : undefined,
    unread_only: params?.unreadOnly ? "true" : undefined,
  });
  return clientFetch<AdminAlertsResponse>(`/api/admin/alerts${query}`);
}

export async function adminGetRealtimeConfig(): Promise<AdminRealtimeConfig> {
  return clientFetch<AdminRealtimeConfig>("/api/admin/alerts/realtime-config");
}

export async function adminMarkAlertRead(
  alertId: number
): Promise<{ alert: AdminAlert; unreadCount: number }> {
  return clientFetch<{ alert: AdminAlert; unreadCount: number }>(
    `/api/admin/alerts/${alertId}/read`,
    { method: "PATCH" }
  );
}

export async function adminMarkAllAlertsRead(): Promise<{
  updated: number;
  unreadCount: number;
}> {
  return clientFetch<{ updated: number; unreadCount: number }>(
    "/api/admin/alerts/read-all",
    { method: "POST" }
  );
}

export async function adminSendTestTelegramAlert(): Promise<{ ok: boolean }> {
  return clientFetch<{ ok: boolean }>("/api/admin/alerts/test-telegram", {
    method: "POST",
  });
}
