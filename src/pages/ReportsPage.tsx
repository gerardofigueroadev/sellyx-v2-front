import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import PedidosYaPrintReceipt from '../components/PedidosYaPrintReceipt';
import { applyPrinterAndPrint } from '../hooks/usePrinterStore';
import { useIsMobile } from '../hooks/useIsMobile';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Cell, PieChart, Pie, Legend,
} from 'recharts';

import API_URL from '../config';
const API = `${API_URL}/api`;
const apiFetch = (token: string, path: string) =>
  fetch(`${API}${path}`, {
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  });

// ─── Types ────────────────────────────────────────────────────────────────────
interface Branch { id: number; name: string; }

interface Summary {
  totalSales: number; totalOrders: number; avgTicket: number;
  cashSales: number; cardSales: number; qrSales: number;
  voidedCount: number; voidedTotal: number;
}
interface HourRow  { hour: string; total: number; orders: number; }
interface DayRow   { day: string;  total: number; orders: number; }
interface Product  { name: string; qty: number; total: number; }
interface ShiftRow {
  id: number; openedAt: string; closedAt: string | null;
  branch: string; cashier: string; openingAmount: number;
  closingAmount: number | null; sales: number; cashSales: number; orders: number;
  difference: number | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const bs = (n: number, cur: string) => `${cur} ${n.toFixed(2)}`;
const fmtDay = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
const fmtDt  = (d: string) => new Date(d).toLocaleString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

function localDateStr(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function today() { return localDateStr(new Date()); }
function daysAgo(n: number) {
  const d = new Date(); d.setDate(d.getDate() - n);
  return localDateStr(d);
}

const PRESETS = [
  { label: 'Hoy',         from: () => today(),      to: () => today() },
  { label: 'Ayer',        from: () => daysAgo(1),   to: () => daysAgo(1) },
  { label: 'Últimos 7d',  from: () => daysAgo(6),   to: () => today() },
  { label: 'Últimos 30d', from: () => daysAgo(29),  to: () => today() },
];

// Celular (web): celdas compactas en las tablas de reportes.
const M_TABLE = 'm:[&_td]:px-2 m:[&_th]:px-2 m:[&_th]:tracking-normal';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#f97316'];

// ─── UI helpers ───────────────────────────────────────────────────────────────
function StatCard({ label, value, sub, color = 'blue' }: {
  label: string; value: string; sub?: string; color?: string;
}) {
  const colors: Record<string, string> = {
    blue:   'bg-blue-500/10 border-blue-500/20 text-blue-400',
    green:  'bg-green-500/10 border-green-500/20 text-green-400',
    amber:  'bg-amber-500/10 border-amber-500/20 text-amber-400',
    purple: 'bg-purple-500/10 border-purple-500/20 text-purple-400',
    red:    'bg-red-500/10 border-red-500/20 text-red-400',
  };
  return (
    <div className={`rounded-2xl border p-4 m:p-3 m:min-w-0 ${colors[color]}`}>
      <p className="text-xs font-medium opacity-70 mb-1">{label}</p>
      <p className="text-2xl font-black text-white m:text-lg m:truncate">{value}</p>
      {sub && <p className="text-xs mt-1 opacity-60">{sub}</p>}
    </div>
  );
}

function ChartCard({ title, children, loading }: { title: string; children: React.ReactNode; loading: boolean }) {
  return (
    <div className="bg-slate-800 border border-slate-700/50 rounded-2xl p-5 m:p-3">
      <h3 className="text-white font-semibold text-sm mb-4 m:mb-3">{title}</h3>
      {loading
        ? <div className="h-52 rounded-xl bg-slate-700/40 animate-pulse" />
        : children}
    </div>
  );
}

const CustomTooltip = ({ active, payload, label }: any) => {
  const { currency } = useAuth();
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs shadow-xl">
      <p className="text-slate-400 mb-1">{label}</p>
      {payload.map((p: any) => (
        <p key={p.dataKey} style={{ color: p.color }} className="font-semibold">
          {p.name}: {p.dataKey === 'total' ? bs(p.value, currency) : p.value}
        </p>
      ))}
    </div>
  );
};

// ─── Tab: Ventas por hora ──────────────────────────────────────────────────────
function TabVentas({ token, params, loading }: {
  token: string; params: string; loading: boolean;
}) {
  const isMobile = useIsMobile();
  const yWidth = isMobile ? 44 : 60;
  const [hourData, setHourData] = useState<HourRow[]>([]);
  const [dayData,  setDayData]  = useState<DayRow[]>([]);
  const [loadingLocal, setLoadingLocal] = useState(true);

  useEffect(() => {
    if (!token) return;
    setLoadingLocal(true);
    Promise.all([
      apiFetch(token, `/reports/by-hour?${params}`).then(r => r.json()),
      apiFetch(token, `/reports/by-day?${params}`).then(r => r.json()),
    ]).then(([h, d]) => { setHourData(h); setDayData(d); })
      .finally(() => setLoadingLocal(false));
  }, [token, params]);

  const isLoading = loading || loadingLocal;

  return (
    <div className="space-y-5">
      <ChartCard title="Ventas por hora del día" loading={isLoading}>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={hourData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
            <XAxis dataKey="hour" tick={{ fill: '#94a3b8', fontSize: 10 }} interval={2} />
            <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} width={yWidth} />
            <Tooltip content={<CustomTooltip />} />
            <Line type="monotone" dataKey="total" name="Ventas" stroke="#3b82f6" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard title="Ventas por día" loading={isLoading}>
        {dayData.length === 0
          ? <p className="text-slate-500 text-sm text-center py-12">Sin datos para el período seleccionado</p>
          : <ResponsiveContainer width="100%" height={220}>
              <BarChart data={dayData.map(d => ({ ...d, day: fmtDay(d.day) }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                <XAxis dataKey="day" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} width={yWidth} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="total" name="Ventas" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
        }
      </ChartCard>
    </div>
  );
}

// ─── Tab: Productos ────────────────────────────────────────────────────────────
function TabProductos({ token, params, loading }: {
  token: string; params: string; loading: boolean;
}) {
  const { currency } = useAuth();
  const isMobile = useIsMobile();
  const [data, setData] = useState<Product[]>([]);
  const [loadingLocal, setLoadingLocal] = useState(true);

  useEffect(() => {
    if (!token) return;
    setLoadingLocal(true);
    apiFetch(token, `/reports/products?${params}`)
      .then(r => r.json()).then(setData)
      .finally(() => setLoadingLocal(false));
  }, [token, params]);

  const isLoading = loading || loadingLocal;
  const top10 = data.slice(0, 10);

  return (
    <div className="space-y-5">
      <ChartCard title="Top productos por cantidad vendida" loading={isLoading}>
        {data.length === 0
          ? <p className="text-slate-500 text-sm text-center py-12">Sin datos para el período</p>
          : <ResponsiveContainer width="100%" height={Math.max(200, top10.length * 36)}>
              <BarChart data={top10} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <YAxis type="category" dataKey="name" tick={{ fill: '#94a3b8', fontSize: isMobile ? 10 : 11 }} width={isMobile ? 96 : 120} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="qty" name="Cantidad" radius={[0, 4, 4, 0]}>
                  {top10.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
        }
      </ChartCard>

      {/* Tabla detalle */}
      {!isLoading && data.length > 0 && (
        <div className="bg-slate-800 border border-slate-700/50 rounded-2xl overflow-hidden m:overflow-x-auto">
          <table className={`w-full text-left text-sm ${M_TABLE}`}>
            <thead>
              <tr className="border-b border-slate-700 bg-slate-900/50">
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400">#</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Producto</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400 text-right">Cant.</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50">
              {data.map((p, i) => (
                <tr key={i} className="bg-slate-800 hover:bg-slate-700/40 transition-colors">
                  <td className="px-4 py-2.5 text-slate-500 text-xs">{i + 1}</td>
                  <td className="px-4 py-2.5 text-white font-medium">{p.name}</td>
                  <td className="px-4 py-2.5 text-slate-300 text-right">{p.qty}</td>
                  <td className="px-4 py-2.5 text-white font-semibold text-right">{bs(p.total, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Tab: Turnos ───────────────────────────────────────────────────────────────
function TabTurnos({ token, params, loading }: {
  token: string; params: string; loading: boolean;
}) {
  const { currency } = useAuth();
  const isMobile = useIsMobile();
  const [data, setData] = useState<ShiftRow[]>([]);
  const [loadingLocal, setLoadingLocal] = useState(true);

  useEffect(() => {
    if (!token) return;
    setLoadingLocal(true);
    apiFetch(token, `/reports/shifts?${params}`)
      .then(r => r.json()).then(setData)
      .finally(() => setLoadingLocal(false));
  }, [token, params]);

  const isLoading = loading || loadingLocal;

  if (isLoading) return (
    <div className="space-y-3">
      {[1,2,3].map(i => <div key={i} className="h-14 rounded-xl bg-slate-800 border border-slate-700/50 animate-pulse" />)}
    </div>
  );

  if (data.length === 0) return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <p className="text-4xl mb-3">🕐</p>
      <p className="text-slate-400 font-medium">Sin turnos en este período</p>
    </div>
  );

  const diffClass = (d: number) => d === 0 ? 'text-green-400' : d > 0 ? 'text-blue-400' : 'text-red-400';

  // Celular (web): una tarjeta por cierre de caja en vez de la tabla ancha.
  if (isMobile) return (
    <div className="space-y-3">
      {data.map(s => (
        <div key={s.id} className="bg-slate-800 border border-slate-700/50 rounded-2xl p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-white font-semibold truncate">{s.cashier}</p>
              <p className="text-slate-500 text-xs truncate">{s.branch}</p>
            </div>
            {s.closedAt
              ? <span className="shrink-0 bg-slate-700/60 text-slate-400 text-xs font-medium px-2 py-0.5 rounded-full">Cerrado</span>
              : <span className="shrink-0 bg-green-500/15 text-green-400 text-xs font-semibold px-2 py-0.5 rounded-full">Abierto</span>}
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="bg-slate-700/40 rounded-lg px-3 py-2">
              <p className="text-slate-500">Apertura</p>
              <p className="text-slate-300 font-medium">{fmtDt(s.openedAt)}</p>
            </div>
            <div className="bg-slate-700/40 rounded-lg px-3 py-2">
              <p className="text-slate-500">Cierre</p>
              <p className="text-slate-300 font-medium">{s.closedAt ? fmtDt(s.closedAt) : '—'}</p>
            </div>
          </div>
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between"><span className="text-slate-400">Órdenes</span><span className="text-slate-300">{s.orders}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Ventas</span><span className="text-white font-semibold">{bs(s.sales, currency)}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Esperado caja</span><span className="text-slate-300">{bs(s.openingAmount + (s.cashSales ?? 0), currency)}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Contado</span><span className="text-slate-300">{s.closingAmount === null ? '—' : bs(s.closingAmount, currency)}</span></div>
          </div>
          {s.difference !== null && (
            <div className={`flex justify-between rounded-lg px-3 py-2 text-sm font-semibold bg-slate-900/50 ${diffClass(s.difference)}`}>
              <span>Diferencia</span>
              <span>{s.difference >= 0 ? '+' : ''}{bs(s.difference, currency)}</span>
            </div>
          )}
        </div>
      ))}
    </div>
  );

  return (
    <div className="bg-slate-800 border border-slate-700/50 rounded-2xl overflow-hidden">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-700 bg-slate-900/50">
            {['Cajero','Sucursal','Apertura','Cierre','Órdenes','Ventas','Esperado caja','Contado','Dif. caja'].map(h => (
              <th key={h} className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400 whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-700/50">
          {data.map(s => (
            <tr key={s.id} className="bg-slate-800 hover:bg-slate-700/40 transition-colors">
              <td className="px-4 py-3 text-white font-medium">{s.cashier}</td>
              <td className="px-4 py-3 text-slate-300">{s.branch}</td>
              <td className="px-4 py-3 text-slate-300 text-xs">{fmtDt(s.openedAt)}</td>
              <td className="px-4 py-3 text-slate-300 text-xs">{s.closedAt ? fmtDt(s.closedAt) : <span className="text-green-400">Abierto</span>}</td>
              <td className="px-4 py-3 text-slate-300">{s.orders}</td>
              <td className="px-4 py-3 text-white font-semibold">{bs(s.sales, currency)}</td>
              {/* Efectivo que debería haber: apertura + ventas en efectivo (igual que el backend) */}
              <td className="px-4 py-3 text-slate-300">{bs(s.openingAmount + (s.cashSales ?? 0), currency)}</td>
              <td className="px-4 py-3 text-slate-300">{s.closingAmount === null ? <span className="text-slate-500">—</span> : bs(s.closingAmount, currency)}</td>
              <td className="px-4 py-3">
                {s.difference === null ? <span className="text-slate-500">—</span> : (
                  <span className={`font-semibold text-xs ${s.difference === 0 ? 'text-green-400' : s.difference > 0 ? 'text-blue-400' : 'text-red-400'}`}>
                    {s.difference >= 0 ? '+' : ''}{bs(s.difference, currency)}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Tab: Pagos ────────────────────────────────────────────────────────────────
function TabPagos({ summary, loading }: { summary: Summary | null; loading: boolean }) {
  const { currency } = useAuth();
  const isMobile = useIsMobile();
  if (loading || !summary) return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      {[1,2].map(i => <div key={i} className="h-64 rounded-2xl bg-slate-800 border border-slate-700/50 animate-pulse" />)}
    </div>
  );

  const pieData = [
    { name: 'Efectivo',       value: summary.cashSales,     color: '#10b981' },
    { name: 'Tarjeta',        value: summary.cardSales,     color: '#3b82f6' },
    { name: 'QR',             value: summary.qrSales,       color: '#f59e0b' },
  ].filter(d => d.value > 0);

  if (pieData.length === 0) return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <p className="text-4xl mb-3">💳</p>
      <p className="text-slate-400 font-medium">Sin ventas en este período</p>
    </div>
  );

  const total = pieData.reduce((a, d) => a + d.value, 0);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      <ChartCard title="Distribución por método de pago" loading={false}>
        <ResponsiveContainer width="100%" height={220}>
          <PieChart>
            <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={isMobile ? 64 : 80} label={({ name, percent }: { name?: string; percent?: number }) => `${name ?? ''} ${((percent ?? 0) * 100).toFixed(0)}%`} labelLine={false}>
              {pieData.map((d, i) => <Cell key={i} fill={d.color} />)}
            </Pie>
            <Legend formatter={(v) => <span className="text-slate-300 text-xs">{v}</span>} />
            <Tooltip formatter={(v) => bs(Number(v), currency)} />
          </PieChart>
        </ResponsiveContainer>
      </ChartCard>

      <div className="bg-slate-800 border border-slate-700/50 rounded-2xl p-5 space-y-4 m:p-4">
        <h3 className="text-white font-semibold text-sm">Detalle</h3>
        {pieData.map(d => (
          <div key={d.name} className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full" style={{ backgroundColor: d.color }} />
              <span className="text-slate-300 text-sm">{d.name}</span>
            </div>
            <div className="text-right">
              <p className="text-white font-semibold text-sm">{bs(d.value, currency)}</p>
              <p className="text-slate-500 text-xs">{((d.value / total) * 100).toFixed(1)}%</p>
            </div>
          </div>
        ))}
        <div className="border-t border-slate-700/50 pt-3 flex justify-between">
          <span className="text-slate-400 text-sm font-medium">Total</span>
          <span className="text-white font-bold">{bs(total, currency)}</span>
        </div>
      </div>
    </div>
  );
}

// ─── Tab: PedidosYa ────────────────────────────────────────────────────────────
// PedidosYa liquida por semana: de jueves a miércoles (el miércoles a la noche
// se revisa la semana cerrada). Esta pestaña usa su propio selector de semana.
const WEEK_START_DAY = 4; // jueves

interface PlatformReport {
  count: number; total: number;
  products: Product[];
  orders: {
    id: number; createdAt: string; externalCode: string | null; total: number;
    branch: string; cashier: string | null; items: { name: string; qty: number }[];
  }[];
}

function settlementWeek(offset: number) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() - WEEK_START_DAY + 7) % 7) + offset * 7);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  return { from: localDateStr(start), to: localDateStr(end) };
}

const fmtWeekDay = (d: string) =>
  new Date(d + 'T00:00:00').toLocaleDateString('es-ES', { weekday: 'short', day: '2-digit', month: 'short' });

function TabPedidosYa({ token, branchId }: { token: string; branchId: string }) {
  const { currency, hasPermission, user } = useAuth();
  const isMobile = useIsMobile();
  const toast = useToast();
  const canVoid = hasPermission('orders:void');
  const orgName = (user as any)?.organization?.name ?? 'Mi Negocio';
  const [printing, setPrinting] = useState(false);

  // Igual que el cierre de caja: el voucher se monta y recién ahí se imprime.
  useEffect(() => {
    if (!printing) return;
    const cleanup = () => setPrinting(false);
    window.addEventListener('afterprint', cleanup, { once: true });
    applyPrinterAndPrint(() => window.print());
    return () => window.removeEventListener('afterprint', cleanup);
  }, [printing]);
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<PlatformReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  const { from, to } = settlementWeek(offset);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    const qs = new URLSearchParams({ from, to, platform: 'pedidosya' });
    if (branchId !== 'all') qs.set('branchId', branchId);
    apiFetch(token, `/platform-orders/report?${qs}`)
      .then(r => (r.ok ? r.json() : null)).then(setData)
      .finally(() => setLoading(false));
  }, [token, from, to, branchId, reloadKey]);

  const totalQty = data?.products.reduce((s, p) => s + p.qty, 0) ?? 0;

  const copySummary = async () => {
    if (!data) return;
    const lines = [
      `PedidosYa — ${fmtWeekDay(from)} al ${fmtWeekDay(to)}`,
      `Pedidos: ${data.count}`,
      `Total: ${bs(data.total, currency)}`,
      '',
      ...data.products.map(p => `${p.qty} × ${p.name} — ${bs(p.total, currency)}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast.success('Resumen copiado');
    } catch {
      toast.error('No se pudo copiar');
    }
  };

  const voidOrder = async (id: number) => {
    if (!window.confirm('¿Anular este pedido PedidosYa? Dejará de contar en el reporte.')) return;
    const res = await fetch(`${API}/platform-orders/${id}/void`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    });
    if (res.ok) { toast.success('Pedido anulado'); setReloadKey(k => k + 1); }
    else toast.error('No se pudo anular');
  };

  return (
    <div className="space-y-5">
      {/* Selector de semana */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 bg-slate-800 border border-slate-700/50 rounded-xl p-1">
          <button onClick={() => setOffset(o => o - 1)} className="px-3 py-1 rounded-lg text-sm text-slate-300 hover:text-white hover:bg-slate-700">‹</button>
          <span className="px-2 text-sm font-semibold text-white whitespace-nowrap">
            {fmtWeekDay(from)} — {fmtWeekDay(to)}
          </span>
          <button onClick={() => setOffset(o => Math.min(0, o + 1))} disabled={offset === 0}
            className="px-3 py-1 rounded-lg text-sm text-slate-300 hover:text-white hover:bg-slate-700 disabled:opacity-30 disabled:hover:bg-transparent">›</button>
        </div>
        {offset === 0
          ? <span className="text-xs text-amber-400">Semana en curso (cierra el miércoles)</span>
          : <button onClick={() => setOffset(0)} className="text-xs text-blue-400 hover:text-blue-300">Ir a la semana actual</button>}
        <div className="ml-auto flex gap-2 m:ml-0 m:w-full">
          <button onClick={copySummary} disabled={!data || data.count === 0}
            className="bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-40 text-slate-200 text-sm px-3 py-1.5 rounded-xl m:flex-1 m:py-2">
            📋 Copiar resumen
          </button>
          <button onClick={() => setPrinting(true)} disabled={!data || data.count === 0 || printing}
            className="bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-40 text-slate-200 text-sm px-3 py-1.5 rounded-xl m:flex-1 m:py-2">
            🖨️ Imprimir
          </button>
        </div>
      </div>

      {printing && data && (
        <PedidosYaPrintReceipt data={{ ...data, from, to }} orgName={orgName} currency={currency} />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 m:grid-cols-2 m:gap-2 m:[&>*:last-child]:col-span-2">
        {loading ? [1, 2, 3].map(i => <div key={i} className="h-24 rounded-2xl bg-slate-800 border border-slate-700/50 animate-pulse" />) : (
          <>
            <StatCard label="Pedidos"   value={String(data?.count ?? 0)}         sub="en la semana"          color="red" />
            <StatCard label="Total"     value={bs(data?.total ?? 0, currency)}   sub="a precio de menú"      color="amber" />
            <StatCard label="Productos" value={String(totalQty)}                 sub="unidades despachadas"  color="blue" />
          </>
        )}
      </div>

      {!loading && (!data || data.count === 0) && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <p className="text-4xl mb-3">🛵</p>
          <p className="text-slate-400 font-medium">Sin pedidos PedidosYa esta semana</p>
        </div>
      )}

      {!loading && data && data.count > 0 && (
        <>
          <div className="bg-slate-800 border border-slate-700/50 rounded-2xl overflow-hidden">
            <h3 className="text-white font-semibold text-sm px-4 pt-4 pb-2">Qué se llevaron</h3>
            <table className={`w-full text-left text-sm ${M_TABLE}`}>
              <thead>
                <tr className="border-b border-slate-700 bg-slate-900/50">
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Producto</th>
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400 text-right">Cant.</th>
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {data.products.map(p => (
                  <tr key={p.name} className="hover:bg-slate-700/40 transition-colors">
                    <td className="px-4 py-2.5 text-white font-medium">{p.name}</td>
                    <td className="px-4 py-2.5 text-slate-300 text-right">{p.qty}</td>
                    <td className="px-4 py-2.5 text-white font-semibold text-right">{bs(p.total, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-slate-800 border border-slate-700/50 rounded-2xl overflow-hidden">
            <h3 className="text-white font-semibold text-sm px-4 pt-4 pb-2">Pedidos</h3>
            {isMobile ? (
              // Celular (web): lista de pedidos en vez de la tabla de 6 columnas.
              <div className="divide-y divide-slate-700/50">
                {data.orders.map(o => (
                  <div key={o.id} className="px-4 py-3 space-y-1">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-300 text-xs">{fmtDt(o.createdAt)}{o.externalCode ? ` · #${o.externalCode}` : ''}</span>
                      <span className="text-white font-semibold text-sm whitespace-nowrap">{bs(o.total, currency)}</span>
                    </div>
                    <p className="text-slate-400 text-xs">{o.items.map(i => `${i.qty}× ${i.name}`).join(', ')}</p>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-500 text-xs">{o.cashier ?? '—'}</span>
                      {canVoid && (
                        <button onClick={() => voidOrder(o.id)} className="text-xs text-slate-500 hover:text-red-400 py-1">Anular</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-700 bg-slate-900/50">
                  {['Fecha', 'N° PedidosYa', 'Detalle', 'Cajero', 'Total', ''].map(h => (
                    <th key={h} className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {data.orders.map(o => (
                  <tr key={o.id} className="hover:bg-slate-700/40 transition-colors">
                    <td className="px-4 py-2.5 text-slate-300 text-xs whitespace-nowrap">{fmtDt(o.createdAt)}</td>
                    <td className="px-4 py-2.5 text-slate-300">{o.externalCode ?? <span className="text-slate-600">—</span>}</td>
                    <td className="px-4 py-2.5 text-slate-300 text-xs">{o.items.map(i => `${i.qty}× ${i.name}`).join(', ')}</td>
                    <td className="px-4 py-2.5 text-slate-400 text-xs">{o.cashier ?? '—'}</td>
                    <td className="px-4 py-2.5 text-white font-semibold whitespace-nowrap">{bs(o.total, currency)}</td>
                    <td className="px-4 py-2.5 text-right">
                      {canVoid && (
                        <button onClick={() => voidOrder(o.id)} className="text-xs text-slate-500 hover:text-red-400">Anular</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────
type TabId = 'ventas' | 'productos' | 'turnos' | 'pagos' | 'pedidosya';
const TABS: { id: TabId; label: string }[] = [
  { id: 'ventas',    label: 'Ventas' },
  { id: 'productos', label: 'Productos' },
  { id: 'turnos',    label: 'Turnos' },
  { id: 'pagos',     label: 'Métodos de pago' },
];

export default function ReportsPage() {
  const { token, hasPermission, currency } = useAuth();
  const isAdmin = hasPermission('orders:view_all');

  const [from,      setFrom]      = useState(today());
  const [to,        setTo]        = useState(today());
  const [branchId,  setBranchId]  = useState<string>('all');
  const [branches,  setBranches]  = useState<Branch[]>([]);
  const [summary,   setSummary]   = useState<Summary | null>(null);
  const [loading,   setLoading]   = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('ventas');
  const [pedidosYaEnabled, setPedidosYaEnabled] = useState<boolean>(() => {
    try { return !!JSON.parse(localStorage.getItem('pos_org_settings') ?? '{}').pedidosYaEnabled; }
    catch { return false; }
  });
  const tabs = pedidosYaEnabled ? [...TABS, { id: 'pedidosya' as TabId, label: '🛵 PedidosYa' }] : TABS;
  const isPedidosYa = activeTab === 'pedidosya';

  useEffect(() => {
    if (!token) return;
    apiFetch(token, '/organizations/my/settings')
      .then(r => (r.ok ? r.json() : null))
      .then(s => { if (s) setPedidosYaEnabled(!!s.pedidosYaEnabled); })
      .catch(() => {});
  }, [token]);

  // Construye query string para los sub-tabs
  const params = new URLSearchParams({ from, to });
  if (branchId !== 'all') params.set('branchId', branchId);
  const paramsStr = params.toString();

  // Carga sucursales para el filtro admin
  useEffect(() => {
    if (!token || !isAdmin) return;
    apiFetch(token, '/branches').then(r => r.json()).then(setBranches);
  }, [token, isAdmin]);

  const loadSummary = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    const res = await apiFetch(token, `/reports/summary?${paramsStr}`);
    if (res.ok) setSummary(await res.json());
    setLoading(false);
  }, [token, paramsStr]);

  useEffect(() => { loadSummary(); }, [loadSummary]);

  const applyPreset = (p: typeof PRESETS[0]) => {
    setFrom(p.from()); setTo(p.to());
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-slate-900">
      {/* Header */}
      {/* En celular el título ya está en la barra superior */}
      <div className="shrink-0 border-b border-slate-700/50 px-6 py-5 m:hidden">
        <h1 className="text-xl font-bold text-white">Reportes</h1>
        <p className="text-slate-400 text-sm mt-0.5">Análisis de ventas, productos y turnos</p>
      </div>

      {/* Filtros */}
      <div className="shrink-0 border-b border-slate-700/50 px-6 py-4 flex flex-wrap items-center gap-3 m:px-3 m:py-3 m:gap-2">
        {/* Presets (PedidosYa tiene su propio selector de semana) */}
        {!isPedidosYa && <>
        <div className="flex gap-1 bg-slate-800 border border-slate-700/50 rounded-xl p-1 m:w-full">
          {PRESETS.map(p => {
            const active = p.from() === from && p.to() === to;
            return (
              <button key={p.label} onClick={() => applyPreset(p)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition m:flex-1 m:px-1 m:py-1.5 m:whitespace-nowrap ${active ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'}`}>
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Rango manual */}
        <div className="flex items-center gap-2 m:w-full">
          <input type="date" value={from} onChange={e => setFrom(e.target.value)}
            className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-sm text-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 m:flex-1 m:min-w-0 m:text-base m:px-2" />
          <span className="text-slate-500 text-sm">—</span>
          <input type="date" value={to} onChange={e => setTo(e.target.value)}
            className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-sm text-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 m:flex-1 m:min-w-0 m:text-base m:px-2" />
        </div>
        </>}

        {/* Selector de sucursal (solo admin) */}
        {isAdmin && (
          <select value={branchId} onChange={e => setBranchId(e.target.value)}
            className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-sm text-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 m:w-full m:text-base">
            <option value="all">Todas las sucursales</option>
            {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 m:px-3 m:py-4 m:space-y-4">
        {/* Tarjetas resumen (ventas de caja; no aplican a PedidosYa) */}
        <div className={`grid grid-cols-2 lg:grid-cols-5 gap-4 m:gap-2 m:[&>*:last-child]:col-span-2 ${isPedidosYa ? 'hidden' : ''}`}>
          {loading ? (
            [1,2,3,4,5].map(i => <div key={i} className="h-24 rounded-2xl bg-slate-800 border border-slate-700/50 animate-pulse" />)
          ) : summary ? (
            <>
              <StatCard label="Ventas totales"  value={bs(summary.totalSales, currency)}           sub={`${summary.totalOrders} órdenes`}  color="blue" />
              <StatCard label="Ticket promedio" value={bs(summary.avgTicket, currency)}            sub="por orden"                         color="green" />
              <StatCard label="Efectivo"        value={bs(summary.cashSales, currency)}            sub="método de pago"                    color="amber" />
              <StatCard label="QR / Digital"    value={bs(summary.cardSales + summary.qrSales, currency)} sub="tarjeta + QR" color="purple" />
              <StatCard label="Anulaciones"     value={bs(summary.voidedTotal, currency)}          sub={`${summary.voidedCount} venta(s) anulada(s)`} color="red" />
            </>
          ) : null}
        </div>

        {/* Pestañas */}
        <div className="flex gap-1 border-b border-slate-700/50 pb-0 m:overflow-x-auto m:-mx-3 m:px-3 m:[&::-webkit-scrollbar]:hidden m:[scrollbar-width:none]">
          {tabs.map(t => (
            <button key={t.id} onClick={() => setActiveTab(t.id)}
              className={`px-4 py-2 text-sm font-medium transition rounded-t-lg m:shrink-0 m:whitespace-nowrap m:px-3 ${
                activeTab === t.id ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-700/50'
              }`}>
              {t.label}
            </button>
          ))}
        </div>

        {/* Contenido pestaña */}
        {activeTab === 'ventas'    && <TabVentas    token={token!} params={paramsStr} loading={loading} />}
        {activeTab === 'productos' && <TabProductos token={token!} params={paramsStr} loading={loading} />}
        {activeTab === 'turnos'    && <TabTurnos    token={token!} params={paramsStr} loading={loading} />}
        {activeTab === 'pagos'     && <TabPagos     summary={summary} loading={loading} />}
        {isPedidosYa               && <TabPedidosYa token={token!} branchId={branchId} />}
      </div>
    </div>
  );
}
