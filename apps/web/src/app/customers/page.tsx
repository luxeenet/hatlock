'use client';

import React, { useState, useEffect } from 'react';
import {
  Users,
  Search,
  Plus,
  Phone,
  Mail,
  MapPin,
  Laptop,
  CheckCircle2,
  AlertCircle,
  X,
  Trash2,
  RefreshCw,
  FileText,
  Repeat,
  CreditCard,
  Edit2,
  ChevronLeft,
  ChevronRight,
  Eye
} from '../../components/SolarIcons';
import { apiCustomers, apiFieldAgents, Customer, FieldAgent } from '../../lib/api';
import { usePermissions } from '../../lib/permissions';

export default function CustomersPage() {
  const { hasPermission } = usePermissions();
  const canCreateCustomer = hasPermission('customers:create');
  const canUpdateCustomer = hasPermission('customers:update');
  const canDeleteCustomer = hasPermission('customers:delete');
  const canReadAgents = hasPermission('agents:read');

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 6;

  // Add Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [agents, setAgents] = useState<FieldAgent[]>([]);
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    idNumber: '',
    address: '',
    city: 'Dar es Salaam',
    notes: '',
    fieldAgentId: ''
  });

  // Edit Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [editFormData, setEditFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    idNumber: '',
    address: '',
    city: '',
    notes: ''
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // Detailed Customer View Modal (with agreements & payments)
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [customerDetail, setCustomerDetail] = useState<any>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadCustomers = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiCustomers.list();
      setCustomers(data.customers || []);
      setCurrentPage(1);
    } catch (err: any) {
      console.error('Failed to load customers:', err);
      setError(err.message || 'Failed to load customers from backend.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCustomers();
    if (canReadAgents) {
      apiFieldAgents.list({ status: 'ACTIVE' }).then(r => setAgents(r.agents || [])).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canReadAgents]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      if (!formData.firstName || !formData.lastName || !formData.email || !formData.phone || !formData.idNumber) {
        throw new Error('Please fill in all required KYC fields.');
      }

      const res = await apiCustomers.create({
        ...formData,
        fieldAgentId: formData.fieldAgentId || null
      });
      setSuccess(`Customer ${res.customer.firstName} ${res.customer.lastName} registered.`);
      setIsAddModalOpen(false);
      setFormData({
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        idNumber: '',
        address: '',
        city: 'Dar es Salaam',
        notes: '',
        fieldAgentId: ''
      });
      await loadCustomers();
      setTimeout(() => setSuccess(null), 4000);
    } catch (err: any) {
      setError(err.message || 'Failed to register customer.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEdit = (customer: Customer, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setEditingCustomer(customer);
    setEditFormData({
      firstName: customer.firstName || '',
      lastName: customer.lastName || '',
      email: customer.email || '',
      phone: customer.phone || '',
      idNumber: customer.idNumber || '',
      address: customer.address || '',
      city: customer.city || '',
      notes: customer.notes || ''
    });
    setIsEditModalOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer) return;
    setSavingEdit(true);
    setError(null);

    try {
      await apiCustomers.update(editingCustomer.id, editFormData);
      setSuccess(`Customer profile for ${editFormData.firstName} ${editFormData.lastName} updated.`);
      setIsEditModalOpen(false);
      setEditingCustomer(null);
      await loadCustomers();
      setTimeout(() => setSuccess(null), 4000);
    } catch (err: any) {
      setError(err.message || 'Failed to update customer profile.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleOpenDetail = async (customerId: string) => {
    setSelectedCustomerId(customerId);
    setLoadingDetail(true);
    try {
      const data = await apiCustomers.get(customerId);
      setCustomerDetail(data.customer);
    } catch (err: any) {
      setError(err.message || 'Failed to load detailed customer record.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleDeleteCustomer = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to deactivate customer ${name}?`)) return;

    try {
      await apiCustomers.delete(id);
      setSuccess(`Customer ${name} deactivated successfully.`);
      setSelectedCustomerId(null);
      setCustomerDetail(null);
      await loadCustomers();
      setTimeout(() => setSuccess(null), 4000);
    } catch (err: any) {
      setError(err.message || 'Failed to deactivate customer.');
    }
  };

  const filtered = customers.filter(c => {
    const term = searchTerm.toLowerCase();
    const fullName = `${c.firstName} ${c.lastName}`.toLowerCase();
    return (
      fullName.includes(term) ||
      (c.idNumber && c.idNumber.toLowerCase().includes(term)) ||
      (c.phone && c.phone.includes(term)) ||
      (c.email && c.email.toLowerCase().includes(term))
    );
  });

  const totalPages = Math.ceil(filtered.length / itemsPerPage) || 1;
  const paginated = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#101828] tracking-[-0.02em]">
            Customers
          </h1>
          <p className="text-[#667085] text-[13px] mt-0.5">
            Verified borrower records, national IDs, and linked agreements.
          </p>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <button
            onClick={loadCustomers}
            title="Refresh customers"
            className="btn-icon"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {canCreateCustomer && (
            <button
              onClick={() => setIsAddModalOpen(true)}
              className="btn-primary"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Customer
            </button>
          )}
        </div>
      </div>

      {/* Notifications */}
      {success && (
        <div className="p-4 rounded-xl bg-[#ECFDF3] border border-[#ABEFC6] text-[#027A48] text-sm flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318] text-sm flex items-center gap-2">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Search Bar & Stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 metis-card p-4 rounded-xl border border-[#EAECF0]">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#667085] absolute left-3.5 top-3" />
          <input
            type="text"
            placeholder="Search by name, email, phone, or national ID..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-white border border-[#D0D5DD] rounded-lg text-sm text-[#101828] placeholder-[#98A2B3] focus:outline-none focus:ring-1 focus:ring-amber-500 focus:border-[#059669] transition-colors"
          />
        </div>
        <div className="text-xs text-[#667085] flex items-center gap-4">
          <span>Total Customers: <strong className="text-[#101828]">{customers.length}</strong></span>
          <span>Showing: <strong className="text-[#B54708] font-mono">{filtered.length}</strong></span>
        </div>
      </div>

      {/* Customers Grid */}
      {loading ? (
        <div className="metis-card p-12 text-center rounded-xl border border-[#EAECF0] text-[#667085]">
          <div className="w-8 h-8 border-2 border-amber-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <span>Loading customers…</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="metis-card p-12 text-center rounded-xl border border-[#EAECF0] text-[#667085]">
          <Users className="w-12 h-12 text-[#98A2B3] mx-auto mb-3" />
          <div className="text-base font-semibold text-[#101828]">No customers found</div>
          <p className="text-xs text-[#667085] mt-1">
            {searchTerm ? 'No results matched your search criteria.' : 'No customers registered yet. Click "Add Customer" to register your first borrower.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {paginated.map(customer => {
            const agreementCount = (customer._count?.financingAgreements || 0) + (customer._count?.rentalAgreements || 0);

            return (
              <div
                key={customer.id}
                onClick={() => handleOpenDetail(customer.id)}
                className="metis-card p-4 sm:p-5 rounded-xl border border-[#EAECF0] hover:border-[#D0D5DD] transition-colors cursor-pointer flex flex-col justify-between group"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-bold text-[#101828] text-base group-hover:text-[#B54708] transition-colors">
                        {customer.firstName} {customer.lastName}
                      </div>
                      <div className="text-xs font-mono text-[#B54708] mt-0.5">
                        ID: {customer.idNumber || 'KYC Pending'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {canUpdateCustomer && (
                        <button
                          onClick={e => handleOpenEdit(customer, e)}
                          title="Edit Customer"
                          className="p-1 rounded-lg bg-[#F2F4F7] hover:bg-[#EAECF0] text-[#344054] border border-[#D0D5DD] transition-colors"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#ECFDF3] text-[#059669] border border-[#ABEFC6]">
                        Verified
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs text-[#344054]">
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-[#667085] shrink-0" />
                      <span className="font-mono">{customer.phone}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-[#667085] shrink-0" />
                      <span className="truncate">{customer.email}</span>
                    </div>
                    {customer.address && (
                      <div className="flex items-center gap-2">
                        <MapPin className="w-3.5 h-3.5 text-[#667085] shrink-0" />
                        <span className="truncate">{customer.address}, {customer.city}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-[#EAECF0] flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 text-[#667085]">
                    <Laptop className="w-4 h-4 text-[#175CD3] shrink-0" />
                    <span>{agreementCount} Active Agreement(s)</span>
                  </div>
                  <span className="text-[#B54708] font-medium group-hover:underline flex items-center gap-1">
                    Profile &rarr;
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Controls */}
      {!loading && filtered.length > 0 && (
        <div className="glass-panel p-4 rounded-xl border border-[#EAECF0] flex items-center justify-between text-xs text-[#667085] bg-[#F9FAFB]">
          <div>
            Page <span className="font-semibold text-[#101828]">{currentPage}</span> of{' '}
            <span className="font-semibold text-[#101828]">{totalPages}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1.5 rounded-lg bg-[#F2F4F7] border border-[#D0D5DD] text-[#344054] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#EAECF0] transition-colors flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Previous
            </button>
            <button
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-1.5 rounded-lg bg-[#F2F4F7] border border-[#D0D5DD] text-[#344054] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#EAECF0] transition-colors flex items-center gap-1"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Add Customer Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px] animate-fade-in">
          <div className="bg-white border border-[#EAECF0] rounded-xl w-full max-w-lg p-5 shadow-modal relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAECF0]">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-[#B54708]" />
                <h2 className="text-lg font-bold text-[#101828]">Register New Customer (KYC)</h2>
              </div>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-[#667085] hover:text-[#101828] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCustomer} className="space-y-4 mt-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#344054] mb-1">First Name *</label>
                  <input
                    type="text"
                    name="firstName"
                    required
                    value={formData.firstName}
                    onChange={handleInputChange}
                    placeholder="e.g. Amina"
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#344054] mb-1">Last Name *</label>
                  <input
                    type="text"
                    name="lastName"
                    required
                    value={formData.lastName}
                    onChange={handleInputChange}
                    placeholder="e.g. Mwinyi"
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#344054] mb-1">Email Address *</label>
                  <input
                    type="email"
                    name="email"
                    required
                    value={formData.email}
                    onChange={handleInputChange}
                    placeholder="amina@example.com"
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#344054] mb-1">Phone Number (Mobile Money) *</label>
                  <input
                    type="tel"
                    name="phone"
                    required
                    value={formData.phone}
                    onChange={handleInputChange}
                    placeholder="+255 712 345 678"
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669] font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">National ID / NIDA Number *</label>
                <input
                  type="text"
                  name="idNumber"
                  required
                  value={formData.idNumber}
                  onChange={handleInputChange}
                  placeholder="e.g. 19901234-12345-00001-23"
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669] font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#344054] mb-1">Street Address</label>
                  <input
                    type="text"
                    name="address"
                    value={formData.address}
                    onChange={handleInputChange}
                    placeholder="Samora Avenue, Plot 14"
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#344054] mb-1">City</label>
                  <input
                    type="text"
                    name="city"
                    value={formData.city}
                    onChange={handleInputChange}
                    placeholder="Dar es Salaam"
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669]"
                  />
                </div>
              </div>

              {canReadAgents && (
              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">Attributed Agent (Optional)</label>
                <select
                  value={formData.fieldAgentId}
                  onChange={e => setFormData({ ...formData, fieldAgentId: e.target.value })}
                  className="input-compact"
                >
                  <option value="">None — Direct Walk-in</option>
                  {agents.map(a => (
                    <option key={a.id} value={a.id}>
                      {a.agentCode} · {a.firstName} {a.lastName}{a.territory ? ` (${a.territory})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">Notes / KYC Verification References</label>
                <textarea
                  name="notes"
                  rows={2}
                  value={formData.notes}
                  onChange={handleInputChange}
                  placeholder="Guarantor info, employer, or initial verification notes"
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669] resize-none"
                />
              </div>

              <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-primary"
                >
                  {submitting ? 'Saving to Database...' : 'Save Customer Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Customer Modal */}
      {isEditModalOpen && editingCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px] animate-fade-in">
          <div className="bg-white border border-[#EAECF0] rounded-xl w-full max-w-lg p-5 shadow-modal relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAECF0]">
              <div className="flex items-center gap-2">
                <Edit2 className="w-5 h-5 text-[#B54708]" />
                <h2 className="text-lg font-bold text-[#101828]">Edit Customer Profile</h2>
              </div>
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="text-[#667085] hover:text-[#101828] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4 mt-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#344054] mb-1">First Name</label>
                  <input
                    type="text"
                    required
                    value={editFormData.firstName}
                    onChange={e => setEditFormData({ ...editFormData, firstName: e.target.value })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] focus:outline-none focus:border-[#059669]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#344054] mb-1">Last Name</label>
                  <input
                    type="text"
                    required
                    value={editFormData.lastName}
                    onChange={e => setEditFormData({ ...editFormData, lastName: e.target.value })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] focus:outline-none focus:border-[#059669]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#344054] mb-1">Phone</label>
                  <input
                    type="tel"
                    required
                    value={editFormData.phone}
                    onChange={e => setEditFormData({ ...editFormData, phone: e.target.value })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] font-mono focus:outline-none focus:border-[#059669]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#344054] mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={editFormData.email}
                    onChange={e => setEditFormData({ ...editFormData, email: e.target.value })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] focus:outline-none focus:border-[#059669]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#344054] mb-1">Street Address</label>
                  <input
                    type="text"
                    value={editFormData.address}
                    onChange={e => setEditFormData({ ...editFormData, address: e.target.value })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] focus:outline-none focus:border-[#059669]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#344054] mb-1">City</label>
                  <input
                    type="text"
                    value={editFormData.city}
                    onChange={e => setEditFormData({ ...editFormData, city: e.target.value })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] focus:outline-none focus:border-[#059669]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#344054] mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={editFormData.notes}
                  onChange={e => setEditFormData({ ...editFormData, notes: e.target.value })}
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] focus:outline-none focus:border-[#059669]"
                />
              </div>

              <div className="pt-3 border-t border-[#EAECF0] flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="btn-primary"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer Details & Portfolio Drawer / Modal */}
      {selectedCustomerId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px] animate-fade-in">
          <div className="bg-white border border-[#EAECF0] rounded-xl w-full max-w-2xl p-5 shadow-modal relative max-h-[90vh] overflow-y-auto">
            {loadingDetail || !customerDetail ? (
              <div className="p-12 text-center text-[#667085]">
                <div className="w-8 h-8 border-2 border-amber-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                Loading customer profile…
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between pb-4 border-b border-[#EAECF0]">
                  <div>
                    <h2 className="text-lg font-bold text-[#101828]">
                      {customerDetail.firstName} {customerDetail.lastName}
                    </h2>
                    <div className="text-xs text-[#667085] font-mono mt-0.5">
                      National ID: {customerDetail.nationalId || customerDetail.idNumber || 'KYC Pending'}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setSelectedCustomerId(null);
                      setCustomerDetail(null);
                    }}
                    className="text-[#667085] hover:text-[#101828] p-1 rounded-lg"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-4 my-5 text-xs">
                  {/* Basic Profile Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
                    <div>
                      <span className="text-[#667085]">Phone Number</span>
                      <div className="font-medium text-[#101828] mt-0.5 font-mono">{customerDetail.phone}</div>
                    </div>
                    <div>
                      <span className="text-[#667085]">Email Address</span>
                      <div className="font-medium text-[#101828] mt-0.5 truncate">{customerDetail.email}</div>
                    </div>
                    <div>
                      <span className="text-[#667085]">Location</span>
                      <div className="font-medium text-[#101828] mt-0.5">{customerDetail.city || 'Tanzania'}</div>
                    </div>
                    <div>
                      <span className="text-[#667085]">Joined</span>
                      <div className="font-medium text-[#101828] mt-0.5">
                        {new Date(customerDetail.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                  </div>

                  {/* Active Financing Agreements */}
                  <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] space-y-2">
                    <div className="font-bold text-[#101828] flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#175CD3]" />
                      Hire Purchase Financing Contracts
                    </div>
                    {!customerDetail.financingAgreements || customerDetail.financingAgreements.length === 0 ? (
                      <div className="text-[#667085] italic">No hire purchase agreements recorded.</div>
                    ) : (
                      <div className="space-y-2">
                        {customerDetail.financingAgreements.map((hp: any) => (
                          <div key={hp.id} className="p-2.5 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] flex items-center justify-between">
                            <div>
                              <span className="font-mono font-bold text-[#175CD3]">{hp.agreementNumber}</span>
                              <div className="text-[11px] text-[#667085] mt-0.5">
                                Device: {hp.device?.manufacturer} {hp.device?.model} (S/N: {hp.device?.serialNumber})
                              </div>
                            </div>
                            <div className="text-right">
                              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#EFF8FF] text-[#175CD3] border border-[#B2DDFF]">
                                {hp.status}
                              </span>
                              <div className="font-mono text-[#059669] text-[11px] mt-0.5">
                                Total: TZS {hp.purchasePriceTZS?.toLocaleString() || hp.totalAmountTZS?.toLocaleString()}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Active Rentals */}
                  <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] space-y-2">
                    <div className="font-bold text-[#101828] flex items-center gap-2">
                      <Repeat className="w-4 h-4 text-[#6941C6]" />
                      Equipment Rental Agreements
                    </div>
                    {!customerDetail.rentalAgreements || customerDetail.rentalAgreements.length === 0 ? (
                      <div className="text-[#667085] italic">No rental agreements recorded.</div>
                    ) : (
                      <div className="space-y-2">
                        {customerDetail.rentalAgreements.map((rt: any) => (
                          <div key={rt.id} className="p-2.5 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] flex items-center justify-between">
                            <div>
                              <span className="font-mono font-bold text-[#6941C6]">{rt.agreementNumber}</span>
                              <div className="text-[11px] text-[#667085] mt-0.5">
                                Device: {rt.device?.manufacturer} {rt.device?.model}
                              </div>
                            </div>
                            <div className="text-right">
                              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#F4F3FF] text-[#6941C6] border border-[#D9D6FE]">
                                {rt.status}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Recent Payments */}
                  <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] space-y-2">
                    <div className="font-bold text-[#101828] flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-[#059669]" />
                      Payment Transaction History
                    </div>
                    {!customerDetail.paymentTransactions || customerDetail.paymentTransactions.length === 0 ? (
                      <div className="text-[#667085] italic">No payments recorded for this customer.</div>
                    ) : (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {customerDetail.paymentTransactions.map((p: any) => (
                          <div key={p.id} className="p-2 rounded bg-[#F9FAFB] flex items-center justify-between font-mono text-[11px]">
                            <div>
                              <span className="text-[#101828] font-bold">TZS {p.amountTZS?.toLocaleString()}</span>
                              <span className="text-[#667085] ml-2">({p.reference || p.method})</span>
                            </div>
                            <span className={p.status === 'COMPLETED' || p.status === 'SUCCESS' ? 'text-[#059669] font-bold' : 'text-[#B54708]'}>
                              {p.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-4 border-t border-[#EAECF0] flex items-center justify-between">
                  {canDeleteCustomer ? (
                    <button
                      onClick={() => handleDeleteCustomer(customerDetail.id, `${customerDetail.firstName} ${customerDetail.lastName}`)}
                      className="px-3 py-1.5 rounded-lg bg-[#FEF3F2] text-[#B42318] hover:bg-[#FEF3F2] text-xs font-semibold flex items-center gap-1.5 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Deactivate Customer
                    </button>
                  ) : <span />}

                  <button
                    onClick={() => {
                      setSelectedCustomerId(null);
                      setCustomerDetail(null);
                    }}
                    className="btn-secondary"
                  >
                    Close Profile
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
