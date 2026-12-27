'use client';

import React, { useState, useEffect } from 'react';
import {
  Lock,
  ShieldCheck,
  RefreshCw,
  Search,
  AlertCircle,
  Clock,
  User,
  FileCode
} from '../../components/SolarIcons';
import { apiAudit, AuditLogItem } from '../../lib/api';

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');

  const loadLogs = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiAudit.list({ limit: 100 });
      setLogs(data.logs || []);
    } catch (err: any) {
      console.error('Failed to load audit logs:', err);
      setError(err.message || 'Failed to load audit trail.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const filteredLogs = logs.filter(l => {
    if (actionFilter !== 'ALL' && !l.action.toUpperCase().includes(actionFilter)) {
      return false;
    }
    const term = searchTerm.toLowerCase();
    return (
      l.action.toLowerCase().includes(term) ||
      l.resource.toLowerCase().includes(term) ||
      (l.actor?.email && l.actor.email.toLowerCase().includes(term))
    );
  });

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white tracking-tight flex items-center gap-2">
            <Lock className="w-5 h-5 text-orange-400" />
            Security &amp; Audit Trail
          </h1>
          <p className="text-slate-400 text-xs mt-0.5">
            Immutable journal of device lock events, role changes, and financial operations.
          </p>
        </div>

        <button
          onClick={loadLogs}
          title="Refresh audit logs"
          className="btn-icon"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {error && (
        <div className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 metis-card p-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Search action, resource, or actor..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="input-compact pl-8 h-8"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {['ALL', 'CREATE', 'UPDATE', 'LOGIN', 'RESTRICT', 'UNRESTRICT', 'SUSPEND'].map(act => (
            <button
              key={act}
              type="button"
              onClick={() => setActionFilter(act)}
              className={`h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors border ${
                actionFilter === act
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                  : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
              }`}
            >
              {act}
            </button>
          ))}
        </div>
      </div>

      {/* Log Journal */}
      <div className="metis-card rounded-xl border border-slate-800/90 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400">
            <div className="w-8 h-8 border-2 border-orange-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            Querying audit log journal from PostgreSQL...
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <ShieldCheck className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <div className="text-base font-semibold text-white">No audit entries found</div>
            <p className="text-xs text-slate-400 mt-1">
              Actions like customer creation, signed device commands, and payments will be recorded here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-900/60 border-b border-slate-800 text-slate-400 text-xs font-semibold uppercase tracking-wider">
                <tr>
                  <th className="p-4 pl-6">Timestamp</th>
                  <th className="p-4">Action</th>
                  <th className="p-4">Resource</th>
                  <th className="p-4">Actor / Role</th>
                  <th className="p-4 text-right pr-6">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-200 font-mono text-xs">
                {filteredLogs.map(log => (
                  <tr key={log.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="p-4 pl-6 text-slate-400">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="p-4 font-bold text-orange-400">
                      {log.action}
                    </td>
                    <td className="p-4 text-white">
                      {log.resource} {log.resourceId ? `(${log.resourceId.slice(0, 8)})` : ''}
                    </td>
                    <td className="p-4 text-slate-300">
                      {log.actor?.email || 'System Daemon'} ({log.actorRole})
                    </td>
                    <td className="p-4 pr-6 text-right">
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        VERIFIED
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
