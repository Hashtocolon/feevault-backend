import { useCallback, useEffect, useState } from 'react';
import { CalendarRange, CheckCircle2, FileSpreadsheet, Truck } from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';
import { Badge, Button, PageHeader, Stats } from '../components/ui.jsx';
import DataTable from '../components/DataTable.jsx';
import { adminApi } from '../lib/api.js';
import { useAutoRefresh } from '../lib/useAutoRefresh.js';

export function Dedicated() {
  const { toast } = useApp();
  const [contracts, setContracts] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [misRows, setMisRows] = useState([]);
  const [assignModal, setAssignModal] = useState(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [cRes, mRes] = await Promise.all([
        adminApi.dedicatedContracts(),
        adminApi.dedicatedMis(),
      ]);
      const data = cRes?.data || {};
      setContracts(Array.isArray(data.contracts) ? data.contracts : []);
      setVehicles(Array.isArray(data.vehicles) ? data.vehicles : []);
      setDrivers(Array.isArray(data.drivers) ? data.drivers : []);
      setMisRows(Array.isArray(mRes?.data) ? mRes.data : []);
    } catch (e) {
      console.warn('Dedicated load error:', e?.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useAutoRefresh(load, 15000);

  const pendingCount = contracts.filter((c) => c.status === 'pending_assignment').length;
  const activeCount = contracts.filter((c) => c.status === 'active').length;

  const submitAssign = async () => {
    if (!assignModal || !selectedVehicleId) {
      toast('Please select a vehicle');
      return;
    }
    setBusy(true);
    try {
      await adminApi.assignDedicatedContract(assignModal.id, {
        assignedVehicleId: selectedVehicleId,
        assignedDriverId: selectedDriverId || undefined,
      });
      toast('Dedicated truck & driver assigned!');
      setAssignModal(null);
      await load();
    } catch (e) {
      toast(e?.message || 'Assignment failed');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateMis = async (contract) => {
    const billingMonth = new Date().toISOString().slice(0, 7);
    setBusy(true);
    try {
      await adminApi.generateDedicatedMis({
        contractId: contract.id,
        billingMonth,
        isMilkGta: false,
      });
      toast(`Generated ${billingMonth} MIS for ${contract.customer_name || 'client'}`);
      await load();
    } catch (e) {
      toast(e?.message || 'Could not generate MIS');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Accounts & fleet / Dedicated contracts"
        title="Dedicated monthly & annual contracts"
        description="Assign dedicated trucks and drivers to Business requests, track 3,000 km usage, and generate Monthly MIS bills."
      />

      <Stats
        items={[
          { label: 'Pending truck assignment', value: String(pendingCount), icon: CalendarRange },
          { label: 'Active dedicated contracts', value: String(activeCount), icon: Truck },
          { label: 'Monthly MIS generated', value: String(misRows.length), icon: FileSpreadsheet },
          {
            label: 'MIS approved by client',
            value: String(misRows.filter((m) => m.client_status === 'approved').length),
            icon: CheckCircle2,
          },
        ]}
      />

      <DataTable
        title="Dedicated contract requests & active fleet"
        rows={contracts}
        columns={[
          { key: 'customer_name', label: 'Client', render: (r) => r.customer_name || 'Business Client' },
          {
            key: 'contract_duration',
            label: 'Type',
            render: (r) => (r.contract_duration === 'monthly' ? 'Monthly' : 'Annual (1-Year)'),
          },
          {
            key: 'origin_address',
            label: 'Route',
            render: (r) => `${r.origin_address || 'Plant'} → ${r.destination_address || 'Hub'}`,
          },
          {
            key: 'monthly_min_rent',
            label: 'Min Rent',
            render: (r) => `₹${Number(r.monthly_min_rent || 0).toLocaleString('en-IN')}`,
          },
          {
            key: 'current_month_km',
            label: 'Month KM',
            render: (r) => `${r.current_month_km || 0} / ${r.included_km_per_month || 3000} km`,
          },
          {
            key: 'vehicle_number',
            label: 'Assigned Truck & Driver',
            render: (r) =>
              r.vehicle_number
                ? `${r.vehicle_number}${r.driver_name ? ` · ${r.driver_name}` : ''}`
                : 'Not assigned yet',
          },
          {
            key: 'status',
            label: 'Status',
            render: (r) => (
              <Badge tone={r.status === 'active' ? 'green' : 'amber'}>
                {r.status === 'pending_assignment' ? 'Pending Truck' : String(r.status).toUpperCase()}
              </Badge>
            ),
          },
          {
            label: 'Actions',
            noExport: true,
            render: (r) => (
              <div style={{ display: 'flex', gap: 6 }}>
                <Button
                  size="sm"
                  onClick={() => {
                    setAssignModal(r);
                    setSelectedVehicleId(r.assigned_vehicle_id || vehicles[0]?.id || '');
                    setSelectedDriverId(r.assigned_driver_id || drivers[0]?.id || '');
                  }}
                >
                  {r.vehicle_number ? 'Reassign' : 'Assign Truck'}
                </Button>
                {r.status === 'active' && (
                  <Button size="sm" variant="outline" onClick={() => handleGenerateMis(r)} disabled={busy}>
                    Generate MIS
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />

      <DataTable
        title="Monthly MIS invoices"
        rows={misRows}
        columns={[
          { key: 'billing_month', label: 'Month' },
          { key: 'customer_name', label: 'Client', render: (r) => r.customer_name || 'Client' },
          { key: 'vehicle_number', label: 'Truck', render: (r) => r.vehicle_number || '—' },
          { key: 'total_km_run', label: 'Total KM', render: (r) => `${r.total_km_run || 0} km` },
          {
            key: 'total_bill_amount',
            label: 'Total Bill',
            render: (r) => `₹${Number(r.total_bill_amount || 0).toLocaleString('en-IN')}`,
          },
          {
            key: 'client_status',
            label: 'Client Approval',
            render: (r) => (
              <Badge tone={r.client_status === 'approved' ? 'green' : r.client_status === 'disputed' ? 'red' : 'amber'}>
                {String(r.client_status || 'pending').toUpperCase()}
              </Badge>
            ),
          },
        ]}
      />

      {assignModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15,23,42,0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
        >
          <div style={{ background: '#fff', borderRadius: 14, padding: 20, width: 420, maxWidth: '92vw' }}>
            <h3 style={{ margin: '0 0 6px' }}>Assign Dedicated Truck & Driver</h3>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: '#64748B' }}>
              Client: <strong>{assignModal.customer_name || 'Business Client'}</strong>
            </p>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
              Select Truck
            </label>
            <select
              value={selectedVehicleId}
              onChange={(e) => setSelectedVehicleId(e.target.value)}
              style={{ width: '100%', padding: 9, borderRadius: 8, border: '1px solid #CBD5E1', marginBottom: 12 }}
            >
              <option value="">-- Choose Truck --</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.registration_number} ({v.vehicle_class})
                </option>
              ))}
            </select>

            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
              Select Driver
            </label>
            <select
              value={selectedDriverId}
              onChange={(e) => setSelectedDriverId(e.target.value)}
              style={{ width: '100%', padding: 9, borderRadius: 8, border: '1px solid #CBD5E1', marginBottom: 16 }}
            >
              <option value="">-- Optional Driver --</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.full_name} ({d.mobile_number})
                </option>
              ))}
            </select>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <Button variant="outline" onClick={() => setAssignModal(null)}>
                Cancel
              </Button>
              <Button onClick={submitAssign} disabled={busy}>
                {busy ? 'Assigning...' : 'Save & Activate'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
