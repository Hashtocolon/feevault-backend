import {
  LayoutGrid, Radar, ArrowLeftRight, Building2, Truck,
  Siren, FileWarning, IndianRupee, Receipt, CreditCard, CalendarRange,
} from 'lucide-react';

export const NAV = [
  {
    group: 'Overview',
    items: [
      { id: 'dashboard', label: 'Operations dashboard', icon: LayoutGrid },
      { id: 'live', label: 'Live trip monitor', icon: Radar },
      { id: 'dispatch', label: 'Dispatch & allocation', icon: ArrowLeftRight },
    ],
  },
  {
    group: 'Accounts & fleet',
    items: [
      { id: 'customers', label: 'Customers', icon: Building2 },
      { id: 'partners', label: 'Partners & fleet', icon: Truck },
      { id: 'dedicated', label: 'Dedicated contracts', icon: CalendarRange },
    ],
  },
  {
    group: 'Safety & quality',
    items: [
      { id: 'alerts', label: 'Alerts & SOS', icon: Siren },
      { id: 'claims', label: 'Claims & disputes', icon: FileWarning },
    ],
  },
  {
    group: 'Finance',
    items: [
      { id: 'customer-payments', label: 'Customer payments', icon: CreditCard },
      { id: 'finance', label: 'Finance & settlements', icon: IndianRupee },
      { id: 'expenses', label: 'Expense approvals', icon: Receipt },
    ],
  },
];

export const ALL_PAGES = NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group })));
export const pageById = (id) => ALL_PAGES.find((p) => p.id === id);
