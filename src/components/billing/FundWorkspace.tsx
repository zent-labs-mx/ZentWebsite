import { useEffect, useState, type FormEvent } from 'react';
import type { DocumentData } from 'firebase/firestore';
import { listBilling, saveFundMovement } from '../../services/billing';
type Row = DocumentData & {
    id: string;
};
const money = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(n) || 0);
export function FundWorkspace({ uid, orders, notify }: {
    uid: string;
    orders: Row[];
    notify: (message: string) => void;
}) {
    const [movements, setMovements] = useState<Row[]>([]);
    const [legacyExpenses, setLegacyExpenses] = useState<Row[]>([]);
    const [legacyPartnerMovements, setLegacyPartnerMovements] = useState<Row[]>([]);
    const [form, setForm] = useState({ direction: 'in', type: 'Participación de ganancias recibida', amount: '', description: '', orderId: '', notes: '' });
    async function refresh() {
        try {
            const [ledger, expenses, partnerMovements] = await Promise.all([listBilling('billingFundMovements'), listBilling('billingExpenses'), listBilling('billingPartnerMovements')]);
            setMovements(ledger);
            setLegacyExpenses(expenses);
            setLegacyPartnerMovements(partnerMovements);
        }
        catch (error) {
            notify(error instanceof Error ? error.message : 'No se pudo cargar el fondo común.');
        }
    }
    useEffect(() => { void refresh(); }, []);
    const linkedExpenses = new Set(movements.map(move => move.expenseId).filter(Boolean));
    const linkedPartnerMovements = new Set(movements.map(move => move.relatedMovementId).filter(Boolean));
    const legacy = [
        ...legacyExpenses.filter(x => x.paidBy === 'Fondo común' && !linkedExpenses.has(x.id)).map(x => ({ ...x, id: `legacy-expense-${x.id}`, direction: 'out', type: x.category || 'Gasto anterior', description: x.concept || '', date: x.date || '', amount: Number(x.amount || 0) })),
        ...legacyPartnerMovements.filter(x => x.partner === 'Fondo común' && !linkedPartnerMovements.has(x.id)).map(x => ({ ...x, id: `legacy-movement-${x.id}`, direction: String(x.type).includes('Retiro') ? 'out' : 'in', type: x.type || 'Movimiento anterior', description: x.concept || '', date: x.date || '', amount: Number(x.amount || 0) })),
    ] as Row[];
    const allMovements = [...movements, ...legacy].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    const balance = allMovements.reduce((total, move) => total + (move.direction === 'in' ? Number(move.amount || 0) : -Number(move.amount || 0)), 0);
    async function submit(event: FormEvent) {
        event.preventDefault();
        try {
            await saveFundMovement({ ...form, amount: Number(form.amount), date: new Date().toISOString().slice(0, 10), orderId: form.orderId || null }, uid);
            setForm({ ...form, amount: '', description: '', notes: '' });
            notify('Movimiento real del fondo registrado.');
            await refresh();
        }
        catch (error) {
            notify(error instanceof Error ? error.message : 'No se pudo guardar el movimiento.');
        }
    }
    return <div className="billing-columns"><form className="billing-panel" onSubmit={e => void submit(e)}><p className="billing-eyebrow">EFECTIVO REGISTRADO</p><h2>Saldo actual · {money(balance)}</h2><p className="billing-muted">Incluye gastos y movimientos del Fondo común registrados antes de este libro. Las participaciones calculadas de las ventas no ingresan dinero automáticamente.</p><div className="billing-form-grid"><label className="billing-field">Movimiento<select value={form.direction} onChange={e => setForm({ ...form, direction: e.target.value, type: e.target.value === 'in' ? 'Participación de ganancias recibida' : 'Compra de filamento' })}><option value="in">Entrada</option><option value="out">Salida</option></select></label><label className="billing-field">Tipo<select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>{(form.direction === 'in' ? ['Participación de ganancias recibida', 'Aportación', 'Ajuste de entrada'] : ['Compra de filamento', 'Compra de materiales', 'Gastos operativos', 'Garantía y reemplazo', 'Retiro', 'Ajuste de salida']).map(x => <option key={x}>{x}</option>)}</select></label></div><label className="billing-field">Importe<input required type="number" min="0.01" step="0.01" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })}/></label><label className="billing-field">Descripción<input required value={form.description} onChange={e => setForm({ ...form, description: e.target.value })}/></label><label className="billing-field">Pedido relacionado (opcional)<select value={form.orderId} onChange={e => setForm({ ...form, orderId: e.target.value })}><option value="">Sin pedido</option>{orders.map(order => <option key={order.id} value={order.id}>{String(order.folio || order.id)} · {String(order.client || 'Venta')}</option>)}</select></label><label className="billing-field">Notas<textarea rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })}/></label><button className="billing-primary">Registrar movimiento</button></form><section className="billing-panel"><h2>Historial de movimientos</h2><div className="billing-list">{allMovements.map(move => <article className="billing-fund-row" key={move.id}><div><strong>{String(move.type)}</strong><small>{String(move.date || '')} · {String(move.description || '')}{move.orderId ? ` · Pedido ${String(move.orderId)}` : ''}</small></div><b className={move.direction === 'in' ? 'billing-inflow' : 'billing-outflow'}>{move.direction === 'in' ? '+' : '−'}{money(Number(move.amount))}</b></article>)}{!movements.length && <p className="billing-muted">Aún no hay movimientos reales registrados.</p>}</div></section></div>;
}
