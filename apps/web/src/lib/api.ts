// HatLock API Client
// Standardized client connecting Next.js frontend with Fastify backend

export const API_BASE = process.env.NEXT_PUBLIC_API_URL || (process.env.NODE_ENV === 'production' ? 'https://ido.luxeenet.com' : 'http://localhost:3000');

function getAuthHeader(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const token = localStorage.getItem('hatlock_token');
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    const storedUser = localStorage.getItem('hatlock_user');
    if (storedUser) {
      const parsed = JSON.parse(storedUser);
      if (parsed.businessId) {
        headers['x-business-id'] = parsed.businessId;
      }
    }
  } catch {}

  return headers;
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE}/api/v1${endpoint}`;
  const headers = {
    'Content-Type': 'application/json',
    ...getAuthHeader(),
    ...(options.headers || {})
  };

  const response = await fetch(url, { ...options, headers });
  
  if (!response.ok) {
    if (response.status === 401 && typeof window !== 'undefined' && window.location.pathname !== '/login') {
      localStorage.removeItem('hatlock_token');
      localStorage.removeItem('hatlock_refresh_token');
      localStorage.removeItem('hatlock_user');
      window.location.href = '/login?expired=1';
    }

    let errorMsg = `Request failed: ${response.status} ${response.statusText}`;
    try {
      const errorJson = await response.json();
      errorMsg = errorJson.message || errorJson.error || errorMsg;
    } catch (_) {}
    throw new Error(errorMsg);
  }

  // Check if response is empty or binary (PDF)
  const contentType = response.headers.get('content-type');
  if (contentType && contentType.includes('application/pdf')) {
    const blob = await response.blob();
    return blob as unknown as T;
  }

  if (response.status === 204) {
    return {} as T;
  }

  return response.json();
}

// ----------------------------------------------------------------------------
// Customers
// ----------------------------------------------------------------------------
export interface Customer {
  id: string;
  businessId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  idNumber: string;
  address?: string;
  city?: string;
  country: string;
  notes?: string;
  createdAt: string;
  _count?: {
    financingAgreements: number;
    rentalAgreements: number;
  };
}

export const apiCustomers = {
  list: () => request<{ customers: Customer[] }>('/customers'),
  get: (id: string) => request<{ customer: Customer & any }>(`/customers/${id}`),
  create: (data: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    idNumber: string;
    address?: string;
    city?: string;
    country?: string;
    notes?: string;
    fieldAgentId?: string | null;
  }) => request<{ customer: Customer }>('/customers', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  update: (id: string, data: Partial<{
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    idNumber: string;
    address: string;
    city: string;
    notes: string;
  }>) => request<{ customer: Customer }>(`/customers/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  }),
  delete: (id: string) => request<{ message: string }>(`/customers/${id}`, {
    method: 'DELETE'
  })
};

// ----------------------------------------------------------------------------
// Devices
// ----------------------------------------------------------------------------
export interface Device {
  id: string;
  businessId: string;
  serialNumber: string;
  manufacturer: string;
  model: string;
  deviceType?: 'LAPTOP' | 'DESKTOP' | 'SMARTPHONE' | 'TABLET' | 'OTHER';
  currentOS: 'WINDOWS' | 'LINUX' | 'ANDROID' | 'IOS' | 'MACOS' | 'IPADOS' | 'UNKNOWN';
  platform?: string;
  complianceStatus?: string;
  confidenceScore?: number;
  enrollmentType?: string;
  status: 'AVAILABLE' | 'ACTIVE' | 'RESTRICTED' | 'GRACE_PERIOD' | 'CUSTOMER_OWNED' | 'MAINTENANCE' | 'PAYMENT_DUE' | 'RETURN_PENDING' | 'RETIRED';
  condition: string;
  purchasePrice?: number;
  notes?: string;
  createdAt: string;
  branch?: { id: string; name: string };
  identity?: {
    tpmPresent?: boolean;
    secureBoot?: boolean;
    imei1?: string;
    imei2?: string;
    playIntegrityVerdict?: string;
    encryptionStatus?: string;
  };
  agentInfo?: {
    agentVersion?: string;
    lastSeenAt?: string;
    isOnline?: boolean;
  };
  restrictions?: Array<{ id: string; isActive: boolean; reason: string }>;
  financingAgreements?: Array<{
    id?: string;
    agreementNumber: string;
    remainingBalanceTZS?: number;
    customer: { id: string; firstName: string; lastName: string; phone?: string };
  }>;
  rentalAgreements?: Array<{
    id?: string;
    agreementNumber: string;
    customer: { id: string; firstName: string; lastName: string; phone?: string };
  }>;
}

export const apiDevices = {
  list: (params?: {
    status?: string;
    search?: string;
    manufacturer?: string;
    platform?: string;
    os?: string;
    complianceStatus?: string;
    deviceType?: string;
  }) => {
    const query = new URLSearchParams();
    if (params?.status && params.status !== 'ALL') query.set('status', params.status);
    if (params?.search) query.set('search', params.search);
    if (params?.manufacturer && params.manufacturer !== 'ALL') query.set('manufacturer', params.manufacturer);
    if (params?.platform && params.platform !== 'ALL') query.set('platform', params.platform);
    if (params?.os && params.os !== 'ALL') query.set('os', params.os);
    if (params?.complianceStatus && params.complianceStatus !== 'ALL') query.set('complianceStatus', params.complianceStatus);
    if (params?.deviceType && params.deviceType !== 'ALL') query.set('deviceType', params.deviceType);
    return request<{ devices: Device[] }>(`/devices?${query.toString()}`);
  },
  get: (id: string) => request<{ device: Device }>(`/devices/${id}`),
  create: (data: {
    serialNumber: string;
    manufacturer: string;
    model: string;
    purchasePrice?: number;
    condition?: string;
    deviceType?: string;
    operatingSystem?: string;
    notes?: string;
  }) => request<{ device: Device }>('/devices', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  sendCommand: (deviceId: string, data: { action: 'RESTRICT' | 'RESTORE'; reason: string; lockScreenMessage?: string }) =>
    request<{ commandId?: string; command?: { id: string }; status: string }>(`/devices/${deviceId}/command`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  update: (id: string, data: Partial<{
    notes: string;
    condition: string;
    purchasePrice: number;
    model: string;
    branchId: string;
    status: string;
  }>) => request<{ device: Device }>(`/devices/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  }),
  delete: (id: string) => request<{ message: string }>(`/devices/${id}`, {
    method: 'DELETE'
  })
};

// ----------------------------------------------------------------------------
// Dashboard Analytics
// ----------------------------------------------------------------------------
export interface DashboardKPIs {
  totalDevices: number;
  availableDevices: number;
  activeFinancingCount: number;
  activeRentalCount: number;
  restrictedDevices: number;
  gracePeriodDevices: number;
  customerOwnedDevices: number;
  totalCustomers: number;
  totalRevenueTZS: number;
  pendingCommandsCount: number;
  osDistribution: {
    windows: number;
    linux: number;
    other: number;
  };
  hardwareSecurity: {
    tpmSecured: number;
    standard: number;
  };
}

export const apiDashboard = {
  getMetrics: () => request<{ kpis: DashboardKPIs }>('/dashboard/metrics')
};

// ----------------------------------------------------------------------------
// Financing (Hire Purchase)
// ----------------------------------------------------------------------------
export interface FinancingAgreement {
  id: string;
  agreementNumber: string;
  businessId: string;
  customerId: string;
  deviceId: string;
  totalAmountTZS: number;
  downPaymentTZS: number;
  remainingBalanceTZS: number;
  paymentFrequency: string;
  instalmentCount: number;
  paidInstalmentCount: number;
  status: 'DRAFT' | 'ACTIVE' | 'OVERDUE' | 'GRACE_PERIOD' | 'RESTRICTED' | 'OWNERSHIP_TRANSFERRED' | 'COMPLETED';
  startDate: string;
  customer?: { id: string; firstName: string; lastName: string; email: string; phone: string };
  device?: { id: string; serialNumber: string; manufacturer: string; model: string; status: string };
  _count?: { instalments: number; transactions: number };
}

export const apiFinancing = {
  list: (params?: { status?: string; customerId?: string }) => {
    const query = new URLSearchParams();
    if (params?.status) query.set('status', params.status);
    if (params?.customerId) query.set('customerId', params.customerId);
    return request<{ agreements: FinancingAgreement[] }>(`/financing?${query.toString()}`);
  },
  get: (id: string) => request<{ agreement: any }>(`/financing/${id}`),
  create: (data: {
    customerId: string;
    deviceId: string;
    totalAmountTZS: number;
    downPaymentTZS?: number;
    paymentFrequency: string;
    instalmentCount: number;
    startDate: string;
    gracePeriodDays?: number;
    fieldAgentId?: string | null;
  }) => request<{ agreement: FinancingAgreement }>('/financing', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  getCertificate: (id: string) => request<Blob>(`/financing/${id}/certificate`)
};

// ----------------------------------------------------------------------------
// Rentals
// ----------------------------------------------------------------------------
export interface RentalAgreement {
  id: string;
  agreementNumber: string;
  businessId: string;
  customerId: string;
  deviceId: string;
  rentalPriceTZS?: number | string;
  rentalRatePerPeriodTZS?: number;
  paymentFrequency: string;
  durationPeriods?: number;
  totalExpectedTZS?: number | string;
  securityDepositTZS?: number | string;
  securityDepositRefunded?: boolean;
  status: 'DRAFT' | 'ACTIVE' | 'RETURN_PENDING' | 'OVERDUE' | 'RESTRICTED' | 'COMPLETED';
  startDate: string;
  endDate?: string;
  customer?: { id: string; firstName: string; lastName: string; email: string; phone: string };
  device?: { id: string; serialNumber: string; manufacturer: string; model: string; status: string };
  _count?: { rentalCharges: number; transactions: number };
}

export const apiRentals = {
  list: (params?: { status?: string }) => {
    const query = new URLSearchParams();
    if (params?.status) query.set('status', params.status);
    return request<{ rentals: RentalAgreement[] }>(`/rentals?${query.toString()}`);
  },
  get: (id: string) => request<{ rental: any }>(`/rentals/${id}`),
  create: (data: {
    customerId: string;
    deviceId: string;
    rentalRatePerPeriodTZS: number;
    paymentFrequency: string;
    durationPeriods: number;
    startDate: string;
    securityDepositTZS?: number;
    notes?: string;
    fieldAgentId?: string | null;
  }) => request<{ rental: RentalAgreement }>('/rentals', {
    method: 'POST',
    body: JSON.stringify(data)
  })
};

// ----------------------------------------------------------------------------
// Payments (SonicPesa Gateway API v1 — Per-Tenant)
// ----------------------------------------------------------------------------
export interface PaymentProviderInfo {
  provider: 'SONICPESA';
  name: string;
  isEnabled: boolean;
  isTestMode: boolean;
  configured: boolean;
  maskedApiKey?: string | null;
  sonicpesaBusinessId?: string;
  hasWebhookSecret?: boolean;
  maskedWebhookSecret?: string | null;
  baseUrl?: string;
  language?: 'en' | 'sw';
  enabledMethods?: string[];
  webhookUrl?: string;
  lastTestedAt?: string | null;
  lastTestStatus?: string | null;
}

export interface PayoutRecordItem {
  id: string;
  businessId: string;
  provider: string;
  amountTZS: number;
  recipientPhone: string;
  recipientName?: string | null;
  status: 'PENDING' | 'COMPLETED' | 'FAILED' | string;
  providerReference?: string | null;
  idempotencyKey: string;
  notes?: string | null;
  createdAt: string;
}

export interface PaymentTransaction {
  id: string;
  businessId: string;
  customerId: string;
  financingAgreementId?: string;
  rentalAgreementId?: string;
  amountTZS: number;
  currency: string;
  paymentProvider?: string;
  paymentMethod?: string;
  method: string;
  reference: string;
  externalTransactionId?: string | null;
  failReason?: string | null;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'SUCCESS' | 'FAILED' | 'REFUNDED' | 'CANCELLED' | string;
  createdAt: string;
  financingAgreement?: { id: string; agreementNumber: string };
  rentalAgreement?: { id: string; agreementNumber: string };
}

export const apiPayments = {
  list: (params?: { customerId?: string; status?: string; provider?: string }) => {
    const query = new URLSearchParams();
    if (params?.customerId) query.set('customerId', params.customerId);
    if (params?.status) query.set('status', params.status);
    if (params?.provider) query.set('provider', params.provider);
    return request<{ payments: PaymentTransaction[] }>(`/payments?${query.toString()}`);
  },
  initiate: (data: {
    agreementType: 'HIRE_PURCHASE' | 'RENTAL';
    agreementId: string;
    amount: number;
    phoneNumber?: string;
    provider?: 'SONICPESA';
    method?: 'mobile_money' | 'card';
    email?: string;
    returnUrl?: string;
    description?: string;
  }) =>
    request<{
      status: string;
      provider: string;
      method: 'mobile_money' | 'card';
      reference: string;
      order_id?: string;
      gatewayStatus?: string;
      nextUrl?: string | null;
      payment?: PaymentTransaction;
      gateway?: any;
    }>('/payments/initiate', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  checkStatus: (reference: string) =>
    request<{
      reference: string;
      gatewayStatus: string;
      settled: boolean;
      payment?: PaymentTransaction | null;
      gateway?: any;
    }>(`/payments/check/${encodeURIComponent(reference)}`, {
      method: 'POST'
    }),
  refund: (paymentId: string, data: { amount?: number; description?: string }) =>
    request<{ status: string; refundReference: string; gateway?: any }>(`/payments/${encodeURIComponent(paymentId)}/refund`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  listPayouts: () => request<{ payouts: PayoutRecordItem[] }>('/payments/payouts'),
  createPayout: (data: { amount: number; recipientPhone: string; recipientName: string; remarks?: string }) =>
    request<{ status: string; payoutId: string; reference: string; gateway?: any }>('/payments/payouts/create', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  getProviders: () => request<{ providers: PaymentProviderInfo[] }>('/payments/providers'),
  configureProvider: (
    provider: string,
    data: {
      isEnabled?: boolean;
      apiKey?: string;
      sonicpesaBusinessId?: string;
      webhookSecret?: string;
      baseUrl?: string;
      language?: 'en' | 'sw';
    }
  ) =>
    request<{ message: string; provider: string; isEnabled: boolean }>(`/payments/providers/${provider}/configure`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  testProvider: (provider: string) =>
    request<{ connected: boolean; methods?: string[]; message: string }>(`/payments/providers/${provider}/test`, {
      method: 'POST'
    })
};

// ----------------------------------------------------------------------------
// Device Returns & Inspection
// ----------------------------------------------------------------------------
export interface DeviceReturn {
  id: string;
  businessId: string;
  deviceId: string;
  customerId: string;
  rentalAgreementId?: string;
  status: 'REQUESTED' | 'RECEIVED' | 'INSPECTING' | 'COMPLETED' | 'CANCELLED';
  requestedAt: string;
  completedAt?: string;
  device?: Device;
  customer?: Customer;
  inspection?: {
    result: string;
    conditionRating: string;
    repairCostEstimateTZS: number;
    refundSecurityDepositTZS: number;
  };
}

export const apiReturns = {
  list: () => request<{ returns: DeviceReturn[] }>('/returns'),
  create: (data: {
    agreementId: string;
    deviceId: string;
    reason?: string;
    conditionNotes?: string;
  }) => request<{ returnRequest: DeviceReturn }>('/returns', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  inspect: (returnId: string, data: {
    result: string;
    conditionRating: string;
    damageNotes?: string;
    repairCostEstimateTZS: number;
    refundSecurityDepositTZS: number;
  }) => request<{ inspection: any; returnRequest: DeviceReturn }>(`/returns/${returnId}/inspect`, {
    method: 'POST',
    body: JSON.stringify(data)
  })
};

// ----------------------------------------------------------------------------
// Super Admin Console
// ----------------------------------------------------------------------------
export interface TenantBusiness {
  id: string;
  name: string;
  email: string;
  phone: string;
  country: string;
  city?: string | null;
  address?: string | null;
  registrationNumber?: string | null;
  taxNumber?: string | null;
  status: 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED' | 'TERMINATED';
  createdAt: string;
  owner?: {
    name: string;
    email: string;
    role: string;
  } | null;
  subscription?: {
    status: string;
    plan?: {
      name: string;
      plan?: 'STARTER' | 'BUSINESS' | 'ENTERPRISE' | string;
      maxDevices: number;
      maxBranches?: number;
      maxEmployees?: number;
    };
  } | null;
  _count?: {
    devices: number;
    employees: number;
    customers: number;
    branches?: number;
  };
}

export interface CreateTenantPayload {
  businessName: string;
  businessEmail: string;
  businessPhone: string;
  country?: string;
  city?: string;
  address?: string;
  registrationNumber?: string;
  taxNumber?: string;
  branchName?: string;
  planTier: 'STARTER' | 'BUSINESS' | 'ENTERPRISE';
  customDeviceLimit?: number | null;
  status: 'ACTIVE' | 'PENDING_VERIFICATION';
  ownerFirstName: string;
  ownerLastName: string;
  ownerEmail: string;
  ownerPhone?: string;
  ownerPassword?: string;
}

export interface CreateTenantResponse {
  business: TenantBusiness;
  owner: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    role: string;
  };
  credentials: {
    email: string;
    password: string;
    autoGenerated: boolean;
  };
}

export const apiSuperAdmin = {
  overview: () => request<{
    platform: {
      totalBusinesses: number;
      activeBusinesses: number;
      totalDevicesGlobal: number;
      totalAgreementsGlobal: number;
      globalGrossVolumeTZS: number;
    };
  }>('/super-admin/overview'),
  listBusinesses: () => request<{ businesses: TenantBusiness[] }>('/super-admin/businesses'),
  createBusiness: (data: CreateTenantPayload) =>
    request<CreateTenantResponse>('/super-admin/businesses', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateStatus: (businessId: string, status: 'ACTIVE' | 'SUSPENDED' | 'TERMINATED') =>
    request<{ business: TenantBusiness }>(`/super-admin/businesses/${businessId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    }),
  updateQuota: (businessId: string, deviceLimit: number, planTier?: 'STARTER' | 'BUSINESS' | 'ENTERPRISE') =>
    request<{ status: string; deviceLimit: number; planTier?: string; planName?: string }>(`/super-admin/businesses/${businessId}/quota`, {
      method: 'PATCH',
      body: JSON.stringify({ deviceLimit, ...(planTier ? { planTier } : {}) })
    })
};

// ----------------------------------------------------------------------------
// Employees, Agents, Custom Roles & Branches
// ----------------------------------------------------------------------------
export interface CustomRoleRef {
  id: string;
  name: string;
  description?: string;
}

export interface PermissionItem {
  key: string;
  resource: string;
  action: string;
  group: string;
  label: string;
  description: string;
}

export interface PermissionGroup {
  id: string;
  label: string;
  description: string;
  permissions: PermissionItem[];
}

export interface CustomRole {
  id: string;
  name: string;
  description: string;
  isSystem: boolean;
  permissions: string[];
  employeeCount: number;
  createdAt: string;
}

export interface Employee {
  id: string;
  userId?: string;
  firstName: string;
  lastName: string;
  position: string;
  email: string;
  role: 'SUPER_ADMIN' | 'BUSINESS_OWNER' | 'BUSINESS_ADMIN' | 'BUSINESS_EMPLOYEE' | string;
  phone?: string;
  isActive: boolean;
  createdAt?: string;
  lastLoginAt?: string | null;
  branch?: { id: string; name: string } | null;
  customRoles?: CustomRoleRef[];
  effectivePermissions?: string[];
  isWildcardAccess?: boolean;
  user?: { id?: string; email: string; role: string; isActive: boolean };
}

export const apiEmployees = {
  list: () => request<{ employees: Employee[] }>('/employees'),
  create: (data: {
    email: string;
    firstName: string;
    lastName: string;
    position?: string;
    phone?: string;
    password: string;
    branchId?: string | null;
    role: 'BUSINESS_ADMIN' | 'BUSINESS_EMPLOYEE';
    customRoleIds?: string[];
  }) => request<{ employee: Employee }>('/employees', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  update: (employeeId: string, data: {
    firstName?: string;
    lastName?: string;
    position?: string | null;
    phone?: string | null;
    branchId?: string | null;
    role?: 'BUSINESS_ADMIN' | 'BUSINESS_EMPLOYEE';
    isActive?: boolean;
    customRoleIds?: string[];
    newPassword?: string;
  }) => request<{ employee: Employee }>(`/employees/${employeeId}`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  }),
  deactivate: (employeeId: string) =>
    request<{ status: string; id: string }>(`/employees/${employeeId}`, {
      method: 'DELETE'
    })
};

export const apiRoles = {
  getPermissions: () => request<{ catalog: PermissionItem[]; groups: PermissionGroup[] }>('/roles/permissions'),
  list: () => request<{ roles: CustomRole[] }>('/roles'),
  create: (data: { name: string; description?: string; permissions: string[] }) =>
    request<{ role: CustomRole }>('/roles', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  update: (roleId: string, data: { name?: string; description?: string; permissions?: string[] }) =>
    request<{ role: CustomRole }>(`/roles/${roleId}`, {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),
  delete: (roleId: string) =>
    request<{ status: string; id: string }>(`/roles/${roleId}`, {
      method: 'DELETE'
    })
};

export interface BusinessProfile {
  id: string;
  name: string;
  registrationNumber?: string | null;
  taxNumber?: string | null;
  email: string;
  phone: string;
  address?: string | null;
  city?: string | null;
  country: string;
  logoUrl?: string | null;
  status: string;
  createdAt?: string;
  branches?: Branch[];
  subscription?: {
    status: string;
    currentPeriodEnd?: string;
    trialEndsAt?: string | null;
    plan?: {
      name: string;
      plan?: string;
      maxDevices: number;
      maxBranches: number;
      maxEmployees: number;
    };
  } | null;
  _count?: {
    devices: number;
    employees: number;
    customers: number;
    branches: number;
  };
}

export const apiBusiness = {
  get: () => request<{ business: BusinessProfile }>('/businesses/me'),
  update: (data: {
    name?: string;
    email?: string;
    phone?: string;
    address?: string | null;
    city?: string | null;
    country?: string;
    registrationNumber?: string | null;
    taxNumber?: string | null;
    logoUrl?: string | null;
  }) => request<{ business: BusinessProfile }>('/businesses/me', {
    method: 'PATCH',
    body: JSON.stringify(data)
  })
};

export interface Branch {
  id: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  isActive?: boolean;
  createdAt: string;
  _count?: { devices: number; employees: number };
}

export const apiBranches = {
  list: () => request<{ branches: Branch[] }>('/branches'),
  create: (data: { name: string; address?: string; phone?: string; isActive?: boolean }) =>
    request<{ branch: Branch }>('/branches', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  update: (branchId: string, data: { name?: string; address?: string | null; phone?: string | null; isActive?: boolean }) =>
    request<{ branch: Branch }>(`/branches/${branchId}`, {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),
  delete: (branchId: string) =>
    request<{ status: string; id: string }>(`/branches/${branchId}`, {
      method: 'DELETE'
    })
};

// ----------------------------------------------------------------------------
// Organization & Field Agents (Watu-style network & commissions)
// ----------------------------------------------------------------------------
export type FieldAgentType = 'FIELD_OFFICER' | 'DEALER_SHOP' | 'SALES_REP' | 'RECOVERY_AGENT';
export type FieldAgentStatus = 'ACTIVE' | 'PENDING_KYC' | 'SUSPENDED' | 'TERMINATED';
export type CommissionType = 'FIXED' | 'PERCENTAGE';
export type CommissionStatus = 'PENDING' | 'APPROVED' | 'PAID' | 'CLAWBACK';

export interface FieldAgent {
  id: string;
  agentCode: string;
  agentType: FieldAgentType;
  status: FieldAgentStatus;
  firstName: string;
  lastName: string;
  phone: string;
  email?: string;
  nationalId?: string;
  shopName?: string;
  territory?: string;
  commissionType: CommissionType;
  commissionRate: number;
  monthlyTargetUnits: number;
  payoutPhone?: string;
  notes?: string;
  createdAt: string;
  branch?: { id: string; name: string } | null;
  hasLoginAccount?: boolean;
  loginEmail?: string | null;
  customerCount: number;
  totalDeals: number;
  thisMonthDeals: number;
  targetProgressPercent: number;
  totalFinancedVolumeTZS: number;
  portfolioHealth: {
    totalDeals: number;
    healthyCount: number;
    atRiskCount: number;
    healthPercent: number;
    defaultRatePercent: number;
  };
  pendingCommissionTZS: number;
  approvedCommissionTZS: number;
  payableCommissionTZS: number;
  paidCommissionTZS: number;
}

export interface FieldAgentSummary {
  totalAgents: number;
  activeAgents: number;
  dealerShops: number;
  monthlyDeals: number;
  overallHealthPercent: number;
  overallAtRiskDeals: number;
  totalPayableCommissionTZS: number;
  totalPaidCommissionTZS: number;
}

export interface AgentCommissionItem {
  id: string;
  fieldAgentId: string;
  agent?: {
    id: string;
    agentCode: string;
    firstName: string;
    lastName: string;
    agentType: FieldAgentType;
    payoutPhone?: string;
    phone: string;
  };
  entryType: string;
  dealAmountTZS: number;
  commissionAmountTZS: number;
  status: CommissionStatus;
  paymentReference?: string | null;
  financingAgreementId?: string | null;
  rentalAgreementId?: string | null;
  deviceId?: string | null;
  notes?: string;
  approvedAt?: string | null;
  paidAt?: string | null;
  createdAt: string;
}

export const apiFieldAgents = {
  list: (params?: { type?: string; status?: string; branchId?: string; search?: string }) => {
    const q = new URLSearchParams();
    if (params?.type && params.type !== 'ALL') q.set('type', params.type);
    if (params?.status && params.status !== 'ALL') q.set('status', params.status);
    if (params?.branchId && params.branchId !== 'ALL') q.set('branchId', params.branchId);
    if (params?.search) q.set('search', params.search);
    return request<{ agents: FieldAgent[]; summary: FieldAgentSummary }>(`/field-agents?${q.toString()}`);
  },
  get: (agentId: string) => request<{ agent: any }>(`/field-agents/${agentId}`),
  create: (data: {
    agentCode?: string;
    agentType: FieldAgentType;
    status?: FieldAgentStatus;
    firstName: string;
    lastName: string;
    phone: string;
    email?: string | null;
    nationalId?: string | null;
    shopName?: string | null;
    territory?: string | null;
    branchId?: string | null;
    commissionType: CommissionType;
    commissionRate: number;
    monthlyTargetUnits: number;
    payoutPhone?: string | null;
    notes?: string | null;
    createLoginAccount?: boolean;
    password?: string;
  }) => request<{ agent: FieldAgent }>('/field-agents', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  update: (agentId: string, data: Partial<{
    agentCode: string;
    agentType: FieldAgentType;
    status: FieldAgentStatus;
    firstName: string;
    lastName: string;
    phone: string;
    email: string | null;
    nationalId: string | null;
    shopName: string | null;
    territory: string | null;
    branchId: string | null;
    commissionType: CommissionType;
    commissionRate: number;
    monthlyTargetUnits: number;
    payoutPhone: string | null;
    notes: string | null;
  }>) => request<{ agent: FieldAgent }>(`/field-agents/${agentId}`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  }),
  deactivate: (agentId: string) =>
    request<{ status: string; id: string }>(`/field-agents/${agentId}`, {
      method: 'DELETE'
    }),
  listCommissions: (params?: { fieldAgentId?: string; status?: string }) => {
    const q = new URLSearchParams();
    if (params?.fieldAgentId && params.fieldAgentId !== 'ALL') q.set('fieldAgentId', params.fieldAgentId);
    if (params?.status && params.status !== 'ALL') q.set('status', params.status);
    return request<{
      commissions: AgentCommissionItem[];
      totals: { pendingTZS: number; approvedTZS: number; paidTZS: number };
    }>(`/field-agents/commissions/ledger?${q.toString()}`);
  },
  addCommission: (agentId: string, data: { entryType: 'BONUS' | 'CLAWBACK' | 'ADJUSTMENT'; amountTZS: number; notes?: string }) =>
    request<{ commission: AgentCommissionItem }>(`/field-agents/${agentId}/commissions`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateCommissionStatus: (
    commissionId: string,
    data: { status: 'APPROVED' | 'PAID' | 'CLAWBACK'; paymentReference?: string | null; notes?: string | null }
  ) => request<{ commission: AgentCommissionItem }>(`/field-agents/commissions/${commissionId}/status`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  }),
  quickOnboard: (
    agentId: string,
    data: {
      customerId?: string | null;
      newCustomer?: {
        firstName: string;
        lastName: string;
        phone: string;
        email?: string;
        idNumber: string;
        address?: string;
        city?: string;
      };
      deviceId: string;
      totalAmountTZS: number;
      downPaymentTZS: number;
      paymentFrequency: string;
      instalmentCount: number;
      startDate?: string;
      gracePeriodDays?: number;
    }
  ) => request<{ customer: any; agreement: any; commission: AgentCommissionItem | null }>(
    `/field-agents/${agentId}/quick-onboard`,
    {
      method: 'POST',
      body: JSON.stringify(data)
    }
  )
};

// ----------------------------------------------------------------------------
// Audit Logs & Reports
// ----------------------------------------------------------------------------
export interface AuditLogItem {
  id: string;
  action: string;
  resource: string;
  resourceId?: string;
  actorRole: string;
  createdAt: string;
  actor?: { email: string };
}

export const apiAudit = {
  list: (params?: { limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.limit) query.set('limit', String(params.limit));
    return request<{ logs: AuditLogItem[] }>(`/audit?${query.toString()}`);
  }
};

export const apiReports = {
  getSummary: () => request<{ report: any }>('/reports/summary')
};

// ----------------------------------------------------------------------------
// MDM & Provisioning
// ----------------------------------------------------------------------------
export interface AndroidProvisioningProfile {
  deviceId: string;
  format: string;
  qrJson: Record<string, any>;
  qrDataUrl?: string;
  qrImageUrl?: string;
  cameraEnrollUrl?: string;
  cameraQrDataUrl?: string;
  cameraQrImageUrl?: string;
  packageDownloadUrl?: string;
}

export const apiMdm = {
  getAndroidProvisioningProfile: (deviceId: string) =>
    request<AndroidProvisioningProfile>(`/mdm/android/provisioning-profile/${deviceId}`),
  enrollAndroidDevice: (data: { deviceId: string; serialNumber: string; manufacturer: string; model: string }) =>
    request<{ status: string; deviceId: string; protectionLevel?: string }>(`/mdm/android/enroll`, {
      method: 'POST',
      body: JSON.stringify({
        ...data,
        osVersion: '15.0',
        agentVersion: '2.0.0',
        hardwareKeystoreSupported: true,
        screenLockActive: true,
        clientType: 'WEB_PORTAL'
      })
    }),
  generateAndroidOfflineUnlockCode: (deviceId: string, duration: '24H' | '3D' | '7D' | '30D' | 'PERMANENT') =>
    request<{ deviceId: string; code: string; duration: string; durationHours: number; counter: number; issuedAt: string }>(
      `/mdm/android/offline-unlock-code/${deviceId}`,
      {
        method: 'POST',
        body: JSON.stringify({ duration })
      }
    ),
  releaseAndroidDevice: (deviceId: string) =>
    request<{ status: string; deviceId: string; message: string }>(
      `/mdm/android/release/${deviceId}`,
      { method: 'POST' }
    )
};

// ----------------------------------------------------------------------------
// Laptop 4-Layer Hardware Security Vault & Autopilot Export
// ----------------------------------------------------------------------------
export interface LaptopSecurityCheck {
  key: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface LaptopSecurityScorecard {
  deviceId: string;
  serialNumber: string;
  readiness: {
    score: number;
    level: 'FORTRESS' | 'HARDENED' | 'STANDARD' | 'BASIC';
    checks: LaptopSecurityCheck[];
  };
  bitlockerStatus: string;
  winreDisabled: boolean;
  hasBitlockerKey: boolean;
  hasBiosPassword: boolean;
  hasLocalAdminPassword?: boolean;
  biosUsbBootBlocked: boolean;
  biosNotes: string;
  hasAutopilotHash: boolean;
  storageSerials: string[];
  ramCapacityGB: number | null;
  recentEvents: Array<{
    id: string;
    eventType: string;
    details: Record<string, any>;
    createdAt: string;
  }>;
}

export const apiLaptopSecurity = {
  getScorecard: (deviceId: string) =>
    request<LaptopSecurityScorecard>(`/devices/${encodeURIComponent(deviceId)}/laptop-security`),
  saveBiosVault: (
    deviceId: string,
    data: { supervisorPassword?: string; biosUsbBootBlocked: boolean; notes?: string }
  ) =>
    request<{ status: string; hasBiosPassword: boolean; biosUsbBootBlocked: boolean }>(
      `/devices/${encodeURIComponent(deviceId)}/laptop-security/bios-vault`,
      {
        method: 'POST',
        body: JSON.stringify(data)
      }
    ),
  revealSecrets: (deviceId: string) =>
    request<{
      bitlockerRecoveryKey: string | null;
      biosSupervisorPassword: string | null;
      biosNotes: string;
      localAdminUsername: string | null;
      localAdminPassword: string | null;
    }>(`/devices/${encodeURIComponent(deviceId)}/laptop-security/reveal-secrets`, {
      method: 'POST'
    }),
  downloadAutopilotCsv: (deviceId: string) =>
    request<Blob>(`/devices/${encodeURIComponent(deviceId)}/laptop-security/autopilot-csv`),
  releaseDevice: (deviceId: string) =>
    request<{ status: string; deviceId: string; message: string }>(
      `/devices/${encodeURIComponent(deviceId)}/release`,
      { method: 'POST' }
    )
};

// ----------------------------------------------------------------------------
// Auth & Profile
// ----------------------------------------------------------------------------
export interface UserProfile {
  id: string;
  email: string;
  phone?: string;
  role: string;
  businessId?: string;
  mfaEnabled: boolean;
  createdAt: string;
  lastLoginAt?: string;
  permissions?: string[];
  isWildcardAccess?: boolean;
  customRoles?: CustomRoleRef[];
  employee?: {
    businessId: string;
    branchId?: string;
    firstName: string;
    lastName: string;
    position?: string;
    business?: { id: string; name: string; status: string };
  };
}

export const apiAuth = {
  getProfile: () => request<UserProfile>('/auth/me'),
  updateProfile: (data: { phone?: string; firstName?: string; lastName?: string; position?: string }) =>
    request<{ message: string }>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),
  changePassword: (data: { currentPassword: string; newPassword: string }) =>
    request<{ message: string }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  setupMfa: () =>
    request<{ secret: string; otpauthUri: string; instructions: string }>('/auth/mfa/setup'),
  enableMfa: (code: string) =>
    request<{ message: string }>('/auth/mfa/enable', {
      method: 'POST',
      body: JSON.stringify({ code })
    }),
  disableMfa: (password: string, mfaCode: string) =>
    request<{ message: string }>('/auth/mfa/disable', {
      method: 'POST',
      body: JSON.stringify({ password, mfaCode })
    })
};
