'use client';

import React, { useState, useEffect } from 'react';
import {
  Building,
  Plus,
  RefreshCw,
  X,
  CheckCircle2,
  AlertCircle,
  MapPin,
  Phone,
  Laptop,
  Users,
  Edit2,
  Trash2,
  Save
} from '../../components/SolarIcons';
import { apiBranches, Branch } from '../../lib/api';
import { usePermissions } from '../../lib/permissions';

export default function BranchesPage() {
  const { hasPermission } = usePermissions();
  const canManageBranches = hasPermission('branches:manage');
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modal State (Add / Edit)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    address: '',
    phone: '',
    isActive: true
  });

  const loadBranches = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiBranches.list();
      setBranches(data.branches || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load branch locations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBranches();
  }, []);

  const showToast = (msg: string) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(null), 4000);
  };

  const openAddModal = () => {
    setEditingBranch(null);
    setFormData({ name: '', address: '', phone: '', isActive: true });
    setIsModalOpen(true);
  };

  const openEditModal = (branch: Branch) => {
    setEditingBranch(branch);
    setFormData({
      name: branch.name || '',
      address: branch.address || '',
      phone: branch.phone || '',
      isActive: branch.isActive !== false
    });
    setIsModalOpen(true);
  };

  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      if (!formData.name.trim()) {
        throw new Error('Please enter a branch name.');
      }

      if (editingBranch) {
        await apiBranches.update(editingBranch.id, {
          name: formData.name.trim(),
          address: formData.address.trim() || null,
          phone: formData.phone.trim() || null,
          isActive: formData.isActive
        });
        showToast(`Updated branch "${formData.name.trim()}".`);
      } else {
        await apiBranches.create({
          name: formData.name.trim(),
          address: formData.address.trim() || undefined,
          phone: formData.phone.trim() || undefined,
          isActive: formData.isActive
        });
        showToast(`Created branch "${formData.name.trim()}".`);
      }
      setIsModalOpen(false);
      await loadBranches();
    } catch (err: any) {
      setError(err.message || 'Failed to save branch.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteBranch = async (branch: Branch) => {
    if (!confirm(`Delete branch "${branch.name}"? Assigned staff will be moved to All Branches.`)) {
      return;
    }
    setError(null);
    try {
      await apiBranches.delete(branch.id);
      showToast(`Deleted branch "${branch.name}".`);
      await loadBranches();
    } catch (err: any) {
      setError(err.message || 'Failed to delete branch.');
    }
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-10">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#101828] tracking-tight">
            Branch Offices &amp; Distribution Hubs
          </h1>
          <p className="text-[#667085] text-xs mt-0.5">
            Allocate devices, agents, and service desks across physical branch locations.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadBranches}
            title="Refresh branches"
            className="btn-icon"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {canManageBranches && (
            <button type="button" onClick={openAddModal} className="btn-primary">
              <Plus className="w-3.5 h-3.5" />
              Add Branch
            </button>
          )}
        </div>
      </div>

      {success && (
        <div className="px-3.5 py-2.5 rounded-lg bg-[#ECFDF3] border border-[#ABEFC6] text-[#027A48] text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div className="px-3.5 py-2.5 rounded-lg bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318] text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Branches Grid */}
      {loading ? (
        <div className="metis-card p-10 text-center text-xs text-[#667085]">
          <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-2.5" />
          Loading branch locations...
        </div>
      ) : branches.length === 0 ? (
        <div className="metis-card p-10 text-center text-[#667085]">
          <Building className="w-8 h-8 text-[#98A2B3] mx-auto mb-2" />
          <div className="text-sm font-medium text-[#101828]">No branches created yet</div>
          <p className="text-xs text-[#667085] mt-1">
            Add your regional offices or retail stores to organize inventory and field agents.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {branches.map((branch) => {
            const active = branch.isActive !== false;
            return (
              <div
                key={branch.id}
                className="metis-card p-4 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#101828] text-sm truncate">{branch.name}</div>
                      <span
                        className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                          active
                            ? 'bg-[#ECFDF3] text-[#059669] border-[#ABEFC6]'
                            : 'bg-[#F2F4F7] text-[#667085] border-[#D0D5DD]'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-emerald-500' : 'bg-slate-500'}`} />
                        {active ? 'Active' : 'Inactive'}
                      </span>
                    </div>

                    {canManageBranches && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditModal(branch)}
                          title="Edit branch"
                          className="p-1.5 rounded-md text-[#667085] hover:text-[#101828] hover:bg-[#F2F4F7] transition-colors"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBranch(branch)}
                          title="Delete branch"
                          className="p-1.5 rounded-md text-[#667085] hover:text-[#B42318] hover:bg-[#FEF3F2] transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 mt-3 text-xs text-[#344054]">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-[#667085] shrink-0" />
                      <span className="truncate">{branch.address || 'No address set'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-[#667085] shrink-0" />
                      <span className="font-mono text-[11px]">{branch.phone || 'No phone set'}</span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-between text-xs text-[#667085] tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <Laptop className="w-3.5 h-3.5 text-[#667085]" />
                    {branch._count?.devices || 0} Devices
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#667085]" />
                    {branch._count?.employees || 0} Staff
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Branch Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px]">
          <div className="modal-panel w-full max-w-md p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#EAECF0]">
              <div className="flex items-center gap-2">
                <Building className="w-4 h-4 text-[#059669]" />
                <h3 className="text-sm font-semibold text-[#101828]">
                  {editingBranch ? 'Edit Branch Location' : 'Add Branch Location'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-[#667085] hover:text-[#101828] p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBranch} className="space-y-3.5 mt-4 text-xs">
              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Branch Name *</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Arusha Central Hub"
                  className="input-compact"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Physical Address</label>
                <input
                  type="text"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="Clock Tower Roundabout, Arusha"
                  className="input-compact"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Contact Phone</label>
                <input
                  type="text"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="+255 27 250 0000"
                  className="input-compact font-mono"
                />
              </div>

              {editingBranch && (
                <label className="flex items-center gap-2 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={formData.isActive}
                    onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                    className="rounded border-[#D0D5DD] bg-[#F9FAFB] text-emerald-500 focus:ring-0"
                  />
                  <span className="text-xs text-[#344054]">Branch is active and accepting inventory</span>
                </label>
              )}

              <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn-primary">
                  <Save className="w-3.5 h-3.5" />
                  {submitting ? 'Saving...' : editingBranch ? 'Save Changes' : 'Create Branch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
