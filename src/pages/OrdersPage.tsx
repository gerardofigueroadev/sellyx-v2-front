import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { useIsMobile } from '../hooks/useIsMobile';

import API_URL from '../config';
const API = `${API_URL}/api`;
const apiFetch = (token: string, path: string, opts?: RequestInit) =>
  fetch(`${API}${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(opts?.headers ?? {}) },
  });

// ─── Types ────────────────────────────────────────────────────────────────────
type OrderStatus = 'pending' | 'completed' | 'cancelled' | 'voided';
type OrderChannel = 'pos' | 'chatbot' | 'web';
type OrderType = 'dine_in' | 'takeaway' | 'delivery';

interface OrderItem {
  id: number;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  product: { id: number; name: string; emoji: string };
}

interface Order {
  id: number;
  orderNumber: string;
  ticketNumber: number;
  status: OrderStatus;
  paymentMethod: 'cash' | 'card' | 'qr';
  channel: OrderChannel;
  orderType: OrderType;
  total: number;
  notes: string | null;
  voidReason: string | null;
  voidedAt: string | null;
  voidedBy: { id: number; name: string } | null;
  createdAt: string;
  branch: { id: number; name: string } | null;
  user: { id: number; name: string } | null;
  shift: { id: number; type: 'pos' | 'system' } | null;
  items: OrderItem[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const STATUS_LABEL: Record<OrderStatus, string> = {
  pending:   'Pendiente',
  completed: 'Completado',
  cancelled: 'Cancelado',
  voided:    'Anulado',
};

const STATUS_STYLE: Record<OrderStatus, string> = {
  pending:   'bg-amber-500/15 text-amber-400 border-amber-500/20',
  completed: 'bg-green-500/15 text-green-400 border-green-500/20',
  cancelled: 'bg-red-500/15 text-red-400 border-red-500/20',
  voided:    'bg-orange-500/15 text-orange-400 border-orange-500/20',
};

const CHANNEL_LABEL: Record<OrderChannel, string> = {
  pos:     '🖥️ POS',
  chatbot: '🤖 Chatbot',
  web:     '🌐 Web',
};

const ORDER_TYPE_LABEL: Record<OrderType, string> = {
  dine_in:  '🍽️ Mesa',
  takeaway: '🥡 Llevar',
  delivery: '🛵 Delivery',
};

const PAYMENT_LABEL: Record<string, string> = {
  cash: '💵 Efectivo',
  card: '💳 Tarjeta',
  qr:   '📱 QR',
};

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1)  return 'Ahora';
  if (m < 60) return `Hace ${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `Hace ${h}h`;
  return new Date(dateStr).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
}

function formatTime(dateStr: string) {
  return new Date(dateStr).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

// ─── Detail Modal ─────────────────────────────────────────────────────────────
function OrderDetailModal({
  order, token, onClose, onUpdated, isAdmin, canVoid, currency,
}: {
  order: Order; token: string; onClose: () => void; onUpdated: (o: Order) => void; isAdmin: boolean; canVoid: boolean; currency: string;
}) {
  const [loading, setLoading] = useState(false);
  const [showVoidForm, setShowVoidForm] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [voidError, setVoidError] = useState('');

  const action = async (act: 'complete' | 'cancel') => {
    setLoading(true);
    const res = await apiFetch(token, `/orders/${order.id}/${act}`, { method: 'PATCH' });
    if (res.ok) onUpdated(await res.json());
    setLoading(false);
  };

  const handleVoid = async () => {
    if (!voidReason.trim()) { setVoidError('El motivo es obligatorio'); return; }
    setLoading(true); setVoidError('');
    const res = await apiFetch(token, `/orders/${order.id}/void`, {
      method: 'PATCH',
      body: JSON.stringify({ reason: voidReason.trim() }),
    });
    if (res.ok) {
      onUpdated(await res.json());
      setShowVoidForm(false);
    } else {
      const data = await res.json();
      setVoidError(data.message ?? 'Error al anular');
    }
    setLoading(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-slate-800 border border-slate-700 rounded-2xl shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-start justify-between px-6 py-4 border-b border-slate-700 shrink-0 m:px-4">
          <div>
            <p className="text-slate-400 text-xs mb-0.5">{CHANNEL_LABEL[order.channel]}</p>
            <div className="flex items-baseline gap-2">
              <h2 className="text-white font-black text-2xl">#{order.ticketNumber}</h2>
              <span className="text-slate-500 text-xs">{order.orderNumber}</span>
            </div>
            <p className="text-slate-500 text-xs mt-0.5">
              {new Date(order.createdAt).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })} · {formatTime(order.createdAt)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${STATUS_STYLE[order.status]}`}>
              {STATUS_LABEL[order.status]}
            </span>
            <button onClick={onClose} className="text-slate-500 hover:text-white text-xl ml-1">✕</button>
          </div>
        </div>

        {/* Items */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-2 m:px-4">
          {!order.items ? (
            <p className="text-slate-500 text-sm text-center py-4">Cargando detalle…</p>
          ) : order.items.map(item => (
            <div key={item.id} className="flex items-center gap-3 bg-slate-700/40 rounded-xl px-4 py-3">
              <span className="text-2xl shrink-0">{item.product.emoji || '🍽️'}</span>
              <div className="flex-1 min-w-0">
                <p className="text-white text-sm font-medium truncate">{item.product.name}</p>
                <p className="text-slate-400 text-xs">{currency} {Number(item.unitPrice).toFixed(2)} × {item.quantity}</p>
              </div>
              <p className="text-white text-sm font-semibold shrink-0">{currency} {Number(item.subtotal).toFixed(2)}</p>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-700 space-y-3 shrink-0 m:px-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-400">Tipo</span>
            <span className="text-slate-300">{ORDER_TYPE_LABEL[order.orderType] ?? '—'}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-400">Pago</span>
            <span className="text-slate-300">{PAYMENT_LABEL[order.paymentMethod]}</span>
          </div>
          {order.user && (
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-400">Cajero</span>
              <span className="text-slate-300">{order.user.name}</span>
            </div>
          )}
          {isAdmin && order.branch && (
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-400">Sucursal</span>
              <span className="text-slate-300">{order.branch.name}</span>
            </div>
          )}
          {order.notes && (
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-400">Nota</span>
              <span className="text-slate-300 text-right max-w-[60%]">{order.notes}</span>
            </div>
          )}

          {/* Void info */}
          {order.status === 'voided' && (
            <div className="bg-orange-500/10 border border-orange-500/20 rounded-xl px-4 py-3 space-y-1">
              <p className="text-orange-400 text-xs font-semibold uppercase tracking-wide">Venta anulada</p>
              <p className="text-slate-300 text-sm">Motivo: {order.voidReason}</p>
              {order.voidedBy && <p className="text-slate-500 text-xs">Por: {order.voidedBy.name}</p>}
              {order.voidedAt && <p className="text-slate-500 text-xs">{new Date(order.voidedAt).toLocaleString('es-ES')}</p>}
            </div>
          )}

          <div className="flex items-center justify-between pt-1 border-t border-slate-700/50">
            <span className="text-slate-300 font-medium">Total</span>
            <span className={`font-bold text-xl ${order.status === 'voided' ? 'text-slate-500 line-through' : 'text-white'}`}>
              {currency} {Number(order.total).toFixed(2)}
            </span>
          </div>

          {order.status === 'pending' && (
            <div className="flex gap-2 pt-1">
              <button onClick={() => action('cancel')} disabled={loading}
                className="flex-1 bg-slate-700 hover:bg-red-600/30 border border-slate-600 hover:border-red-500/40 text-slate-300 hover:text-red-400 py-2.5 rounded-xl text-sm font-medium transition disabled:opacity-50">
                Cancelar
              </button>
              <button onClick={() => action('complete')} disabled={loading}
                className="flex-1 bg-green-600 hover:bg-green-500 text-white py-2.5 rounded-xl text-sm font-bold transition disabled:opacity-50 flex items-center justify-center gap-2">
                {loading && <span className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full inline-block" />}
                Completar
              </button>
            </div>
          )}

          {/* Void form */}
          {order.status === 'completed' && canVoid && (
            <div className="pt-1">
              {!showVoidForm ? (
                <button onClick={() => setShowVoidForm(true)}
                  className="w-full bg-slate-700/60 hover:bg-orange-500/20 border border-slate-600 hover:border-orange-500/40 text-slate-400 hover:text-orange-400 py-2.5 rounded-xl text-sm font-medium transition">
                  Anular venta
                </button>
              ) : (
                <div className="space-y-2">
                  <p className="text-orange-400 text-xs font-semibold">Motivo de anulación *</p>
                  <textarea
                    value={voidReason}
                    onChange={e => { setVoidReason(e.target.value); setVoidError(''); }}
                    placeholder="Ej: Error en el cobro, cliente solicitó devolución..."
                    rows={2}
                    className="w-full bg-slate-700/60 border border-slate-600 focus:border-orange-500/60 rounded-xl px-3 py-2 text-white text-sm placeholder-slate-500 focus:outline-none resize-none m:text-base"
                  />
                  {voidError && <p className="text-red-400 text-xs">{voidError}</p>}
                  <div className="flex gap-2">
                    <button onClick={() => { setShowVoidForm(false); setVoidReason(''); setVoidError(''); }}
                      className="flex-1 bg-slate-700 text-slate-400 py-2 rounded-xl text-sm transition hover:bg-slate-600">
                      Cancelar
                    </button>
                    <button onClick={handleVoid} disabled={loading}
                      className="flex-1 bg-orange-600 hover:bg-orange-500 text-white py-2 rounded-xl text-sm font-bold transition disabled:opacity-50 flex items-center justify-center gap-2">
                      {loading && <span className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full inline-block" />}
                      Confirmar anulación
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────
function SkeletonRow() {
  return (
    <div className="flex items-center gap-4 px-5 py-4 border-b border-slate-700/40">
      <div className="h-4 w-32 bg-slate-700 rounded animate-pulse" />
      <div className="h-4 w-16 bg-slate-700 rounded animate-pulse" />
      <div className="flex-1 h-4 bg-slate-700/50 rounded animate-pulse" />
      <div className="h-4 w-20 bg-slate-700 rounded animate-pulse" />
      <div className="h-6 w-24 bg-slate-700 rounded-full animate-pulse" />
    </div>
  );
}

// ─── Date period filter ───────────────────────────────────────────────────────
type Period = 'day' | 'week' | 'month' | 'year';

const PERIOD_LABELS: { key: Period; label: string }[] = [
  { key: 'day',   label: 'Hoy' },
  { key: 'week',  label: 'Semana' },
  { key: 'month', label: 'Mes' },
  { key: 'year',  label: 'Año' },
];

/** Convierte un periodo en rango [from, to] (YYYY-MM-DD) para enviar al backend. */
function periodToRange(period: Period): { from: string; to: string } {
  const now = new Date();
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  if (period === 'day') return { from: fmt(now), to: fmt(now) };
  if (period === 'month') {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { from: fmt(first), to: fmt(last) };
  }
  if (period === 'year') {
    return { from: `${now.getFullYear()}-01-01`, to: `${now.getFullYear()}-12-31` };
  }
  // week: lunes a domingo de la semana actual
  const startOfWeek = new Date(now);
  startOfWeek.setHours(0, 0, 0, 0);
  startOfWeek.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setDate(startOfWeek.getDate() + 6);
  return { from: fmt(startOfWeek), to: fmt(endOfWeek) };
}

function PeriodFilter({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return (
    <div className="flex gap-1 bg-slate-800 border border-slate-700/50 rounded-xl p-1 m:w-full">
      {PERIOD_LABELS.map(({ key, label }) => (
        <button key={key} onClick={() => onChange(key)}
          className={`px-3 py-1 rounded-lg text-xs font-semibold transition m:flex-1 m:py-1.5 ${
            value === key ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
          }`}>
          {label}
        </button>
      ))}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
const STATUS_FILTERS: { key: 'all' | OrderStatus; label: string }[] = [
  { key: 'all',       label: 'Todos' },
  { key: 'pending',   label: 'Pendientes' },
  { key: 'completed', label: 'Completados' },
  { key: 'cancelled', label: 'Cancelados' },
  { key: 'voided',    label: 'Anulados' },
];

export default function OrdersPage() {
  const { token, hasPermission, activeBranchId, currency } = useAuth();
  const isAdmin = hasPermission('orders:view_all');
  const isMobile = useIsMobile();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | OrderStatus>('all');
  const [period, setPeriod] = useState<Period>('day');
  const [selected, setSelected] = useState<Order | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const PAGE_SIZE = 50;

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    const { from, to } = periodToRange(period);
    const params = new URLSearchParams({ from, to, page: String(page), limit: String(PAGE_SIZE) });
    if (activeBranchId) params.set('branchId', String(activeBranchId));
    const res = await apiFetch(token, `/orders?${params.toString()}`);
    if (res.ok) {
      const json = await res.json();
      // Soporta tanto la respuesta paginada {data,total,...} como un array plano (compat).
      if (Array.isArray(json)) {
        setOrders(json);
        setTotalPages(1);
        setTotal(json.length);
      } else {
        setOrders(json.data ?? []);
        setTotalPages(json.totalPages ?? 1);
        setTotal(json.total ?? 0);
      }
    }
    setLoading(false);
  }, [token, activeBranchId, period, page]);

  useEffect(() => { load(); }, [load]);

  // Al cambiar de periodo o sucursal, volver a la pagina 1.
  useEffect(() => { setPage(1); }, [period, activeBranchId]);

  const handleUpdated = (updated: Order) => {
    setOrders(prev => prev.map(o => o.id === updated.id ? { ...o, ...updated } : o));
    setSelected(updated);
  };

  // El listado es plano (sin items). Al abrir una orden, pedimos su detalle
  // completo (/orders/:id trae items y relaciones).
  const openOrder = useCallback(async (order: Order) => {
    setSelected(order); // muestra de inmediato lo que ya tenemos
    if (!token) return;
    const res = await apiFetch(token, `/orders/${order.id}`);
    if (res.ok) setSelected(await res.json());
  }, [token]);

  // El filtro de periodo ya lo aplica el backend (rango from/to). Aqui solo
  // filtramos por estado, busqueda y sucursal sobre lo que llego.
  const filtered = orders
    .filter(o => {
      const matchesFilter = filter === 'all' || o.status === filter;
      const matchesSearch = !search || o.orderNumber.toLowerCase().includes(search.toLowerCase());
      const matchesBranch = !activeBranchId || o.branch?.id === activeBranchId;
      return matchesFilter && matchesSearch && matchesBranch;
    })
    .sort((a, b) => b.ticketNumber - a.ticketNumber);

  // Conteos sobre lo que llego en esta pagina (el server ya filtro por periodo).
  const counts = {
    all:       orders.length,
    pending:   orders.filter(o => o.status === 'pending').length,
    completed: orders.filter(o => o.status === 'completed').length,
    cancelled: orders.filter(o => o.status === 'cancelled').length,
    voided:    orders.filter(o => o.status === 'voided').length,
  };

  const completedTotal = orders
    .filter(o => o.status === 'completed')
    .reduce((s, o) => s + Number(o.total), 0);

  if (!hasPermission('sales:view')) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <p className="text-slate-500">Sin acceso a pedidos</p>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-slate-900">
      {selected && token && (
        <OrderDetailModal
          order={selected} token={token}
          onClose={() => setSelected(null)}
          onUpdated={handleUpdated}
          isAdmin={isAdmin}
          canVoid={hasPermission('orders:void')}
          currency={currency}
        />
      )}

      {/* Header */}
      <div className="shrink-0 border-b border-slate-700/50 px-6 py-5 flex items-center justify-between gap-4 m:flex-col m:items-stretch m:px-3 m:py-3 m:gap-2">
        <div>
          <h1 className="text-xl font-bold text-white m:hidden">Pedidos</h1>
          <p className="text-slate-400 text-sm mt-0.5 m:mt-0 m:text-xs">
            {loading ? 'Cargando...' : `${total} pedido(s) · ${currency} ${completedTotal.toFixed(2)} completados (pág.)`}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap justify-end m:justify-start m:gap-2">
          <PeriodFilter value={period} onChange={setPeriod} />
          <input
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Buscar por número..."
            className="bg-slate-800 border border-slate-700 rounded-xl px-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 w-48 m:w-auto m:flex-1 m:min-w-0 m:text-base m:py-1.5"
          />
          <button onClick={load}
            className="text-sm text-slate-400 hover:text-white hover:bg-slate-700 px-3 py-2 rounded-xl transition">
            ↻
          </button>
        </div>
      </div>

      {/* Filtros estado */}
      <div className="shrink-0 border-b border-slate-700/50 px-6 py-3 flex gap-2 m:px-3 m:py-2 m:overflow-x-auto m:[&::-webkit-scrollbar]:hidden m:[scrollbar-width:none]">
        {STATUS_FILTERS.map(f => (
          <button key={f.key} onClick={() => setFilter(f.key)}
            className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium transition m:shrink-0 m:whitespace-nowrap m:px-3 ${
              filter === f.key
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-white hover:bg-slate-700/50'
            }`}>
            {f.label}
            <span className={`text-xs px-1.5 py-0.5 rounded-full font-bold ${
              filter === f.key ? 'bg-blue-500 text-white' : 'bg-slate-700 text-slate-400'
            }`}>
              {counts[f.key]}
            </span>
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="flex-1 overflow-y-auto">
        {/* Table header */}
        <div className={`sticky top-0 bg-slate-900/95 backdrop-blur-sm border-b border-slate-700/50 px-5 py-3 grid gap-4 text-xs font-semibold uppercase tracking-wider text-slate-500 m:hidden ${
          isAdmin ? 'grid-cols-[1fr_auto_auto_auto_auto_auto_auto_auto_auto]' : 'grid-cols-[1fr_auto_auto_auto_auto_auto_auto_auto]'
        }`}>
          <span>Orden</span>
          <span className="w-28">Turno</span>
          {isAdmin && <span className="w-28">Sucursal</span>}
          <span className="w-24 text-center">Canal</span>
          <span className="w-24 text-center">Tipo</span>
          <span className="w-24 text-center">Hora</span>
          <span className="w-20 text-center">Items</span>
          <span className="w-28 text-right">Total</span>
          <span className="w-28 text-center">Estado</span>
        </div>

        {loading ? (
          Array.from({ length: 6 }).map((_, i) => <SkeletonRow key={i} />)
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <p className="text-5xl mb-3">📋</p>
            <p className="text-slate-400 font-medium">No hay pedidos</p>
            <p className="text-slate-600 text-sm mt-1">
              {filter !== 'all' ? 'Prueba con otro filtro' : 'Los pedidos aparecerán aquí al cobrar'}
            </p>
          </div>
        ) : isMobile ? (
          // Celular (web): una tarjeta por pedido en vez de la grilla de 9 columnas.
          filtered.map(order => (
            <div
              key={order.id}
              onClick={() => openOrder(order)}
              className={`px-3 py-3 border-b border-slate-700/30 active:bg-slate-800/60 cursor-pointer space-y-1.5 ${
                order.channel === 'chatbot' ? 'border-l-4 border-l-[#25D366] bg-[#25D366]/5' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="text-white font-black text-base shrink-0">#{order.ticketNumber}</span>
                  <span className="text-slate-400 text-xs truncate">{order.orderNumber}</span>
                </div>
                <span className={`shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full border ${STATUS_STYLE[order.status]}`}>
                  {STATUS_LABEL[order.status]}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-400 text-xs truncate">
                  {formatTime(order.createdAt)} · {CHANNEL_LABEL[order.channel]} · {ORDER_TYPE_LABEL[order.orderType] ?? '—'}
                </span>
                <span className="text-white font-bold text-sm whitespace-nowrap">{currency} {Number(order.total).toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
                <span className="truncate">
                  {[order.user?.name, isAdmin ? order.branch?.name : null].filter(Boolean).join(' · ') || '—'}
                </span>
                <span className="shrink-0">{PAYMENT_LABEL[order.paymentMethod]}</span>
              </div>
            </div>
          ))
        ) : (
          filtered.map(order => (
            <div
              key={order.id}
              onClick={() => openOrder(order)}
              className={`px-5 py-4 border-b border-slate-700/30 grid gap-4 items-center hover:bg-slate-800/60 cursor-pointer transition-colors group ${
                isAdmin ? 'grid-cols-[1fr_auto_auto_auto_auto_auto_auto_auto_auto]' : 'grid-cols-[1fr_auto_auto_auto_auto_auto_auto_auto]'
              } ${order.channel === 'chatbot' ? 'border-l-4 border-l-[#25D366] bg-[#25D366]/5' : ''}`}
            >
              {/* Número */}
              <div className="flex items-center gap-2.5">
                <span className="text-white font-black text-base shrink-0">#{order.ticketNumber}</span>
                <div>
                  <p className="text-slate-400 text-xs group-hover:text-blue-400 transition-colors">
                    {order.orderNumber}
                  </p>
                  {order.user && (
                    <p className="text-slate-500 text-xs">{order.user.name}</p>
                  )}
                </div>
              </div>

              {/* Turno */}
              <div className="w-28">
                {order.shift ? (
                  <div>
                    <p className="text-slate-300 text-xs font-medium">
                      {order.shift.type === 'system' ? '🤖 Sistema' : `🖥️ #${order.shift.id}`}
                    </p>
                    <p className="text-slate-600 text-xs capitalize">{order.shift.type === 'system' ? 'Digital' : 'POS'}</p>
                  </div>
                ) : (
                  <span className="text-slate-600 text-xs">—</span>
                )}
              </div>

              {/* Sucursal (solo admin) */}
              {isAdmin && (
                <div className="w-28">
                  <p className="text-slate-300 text-xs font-medium truncate">{order.branch?.name ?? '—'}</p>
                </div>
              )}

              {/* Canal */}
              <div className="w-24 text-center">
                <span className="text-xs text-slate-400">{CHANNEL_LABEL[order.channel]}</span>
              </div>

              {/* Tipo */}
              <div className="w-24 text-center">
                <span className="text-xs text-slate-400">{ORDER_TYPE_LABEL[order.orderType] ?? '—'}</span>
              </div>

              {/* Hora */}
              <div className="w-24 text-center">
                <p className="text-slate-300 text-sm">{formatTime(order.createdAt)}</p>
                <p className="text-slate-600 text-xs">{timeAgo(order.createdAt)}</p>
              </div>

              {/* Items (el conteo no viene en el listado plano; se ve al abrir) */}
              <div className="w-20 text-center">
                <span className="text-slate-400 text-sm">
                  {order.items ? `${order.items.length} item${order.items.length !== 1 ? 's' : ''}` : '—'}
                </span>
              </div>

              {/* Total */}
              <div className="w-28 text-right">
                <p className="text-white font-bold text-sm">{currency} {Number(order.total).toFixed(2)}</p>
                <p className="text-slate-500 text-xs">{PAYMENT_LABEL[order.paymentMethod]}</p>
              </div>

              {/* Estado */}
              <div className="w-28 flex justify-center">
                <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${STATUS_STYLE[order.status]}`}>
                  {STATUS_LABEL[order.status]}
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Paginacion */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-700/30 m:px-3 m:gap-2">
          <span className="text-slate-500 text-xs">
            {total} pedido{total !== 1 ? 's' : ''} · página {page} de {totalPages}
          </span>
          <div className="flex gap-1">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page <= 1 || loading}
              className="px-3 py-1 rounded-lg text-xs font-semibold bg-slate-800 border border-slate-700/50 text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:text-white transition"
            >
              ← Anterior
            </button>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || loading}
              className="px-3 py-1 rounded-lg text-xs font-semibold bg-slate-800 border border-slate-700/50 text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:text-white transition"
            >
              Siguiente →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
