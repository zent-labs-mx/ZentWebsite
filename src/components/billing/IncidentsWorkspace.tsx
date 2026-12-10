import { useEffect, useState, type FormEvent } from 'react';
import type { DocumentData } from 'firebase/firestore';
import { listBilling, saveIncident } from '../../services/billing';
type Row = DocumentData & {
    id: string;
};
const money = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(n) || 0);
export function IncidentsWorkspace({ uid, orders, notify }: {
    uid: string;
    orders: Row[];
    notify: (message: string) => void;
}) {
    const [items, setItems] = useState<Row[]>([]);
    const [form, setForm] = useState({ orderId: '', type: 'Garantía', description: '', date: new Date().toISOString().slice(0, 10), customerCharge: '0', productionCost: '', additionalCost: '0', paidBy: 'Fondo común', notes: '' });
    async function refresh() {
        try {
            setItems(await listBilling('billingIncidents'));
        }
        catch (error) {
            notify(error instanceof Error ? error.message : 'No se pudieron cargar las incidencias.');
        }
    }
    useEffect(() => { void refresh(); }, []);
    async function submit(event: FormEvent) {
        event.preventDefault();
        if (!form.orderId) {
            notify('Selecciona el pedido original de esta incidencia.');
            return;
        }
        try {
            await saveIncident({ ...form, customerCharge: Number(form.customerCharge), productionCost: Number(form.productionCost), additionalCost: Number(form.additionalCost) }, uid);
            setForm({ ...form, description: '', productionCost: '', additionalCost: '0', notes: '' });
            notify('Incidencia guardada sin cambiar la venta original.');
            await refresh();
        }
        catch (error) {
            notify(error instanceof Error ? error.message : 'No se pudo guardar la incidencia.');
        }
    }
    return <div className="billing-columns"><form className="billing-panel" onSubmit={e => void submit(e)}><p className="billing-eyebrow">AJUSTE CON HISTORIAL</p><h2>Registrar incidencia</h2><p className="billing-muted">No crea otra venta ni altera el pedido original. Si el fondo común cubre un costo, registra una salida real.</p><label className="billing-field">Pedido original<select required value={form.orderId} onChange={e => setForm({ ...form, orderId: e.target.value })}><option value="">Selecciona folio</option>{orders.map(order => <option key={order.id} value={order.id}>{String(order.folio || order.id)} · {String(order.client || 'Venta')}</option>)}</select></label><div className="billing-form-grid"><label className="billing-field">Tipo<select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>{['Garantía', 'Reemplazo gratuito', 'Reimpresión', 'Reembolso', 'Descuento posterior', 'Producto defectuoso', 'Pérdida', 'Gasto inesperado'].map(x => <option key={x}>{x}</option>)}</select></label><label className="billing-field">Fecha<input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })}/></label></div><label className="billing-field">Descripción<input required value={form.description} onChange={e => setForm({ ...form, description: e.target.value })}/></label><div className="billing-form-grid"><label className="billing-field">Cobrado al cliente<input type="number" min="0" step="0.01" value={form.customerCharge} onChange={e => setForm({ ...form, customerCharge: e.target.value })}/></label><label className="billing-field">Costo de producción<input type="number" min="0" step="0.01" value={form.productionCost} onChange={e => setForm({ ...form, productionCost: e.target.value })}/></label><label className="billing-field">Gasto adicional<input type="number" min="0" step="0.01" value={form.additionalCost} onChange={e => setForm({ ...form, additionalCost: e.target.value })}/></label><label className="billing-field">Quién cubrió<select value={form.paidBy} onChange={e => setForm({ ...form, paidBy: e.target.value })}>{['Fondo común', 'NINNDIR', 'Manchas', 'Cliente', 'Compartido'].map(x => <option key={x}>{x}</option>)}</select></label></div><label className="billing-field">Notas<textarea rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })}/></label><button className="billing-primary">Guardar incidencia</button></form><section className="billing-panel"><h2>Incidencias registradas</h2>{items.map(item => <article className="billing-fund-row" key={item.id}><div><strong>{String(item.type)} · {String(item.description)}</strong><small>{String(item.date)} · Pedido {String(orders.find(order => order.id === item.orderId)?.folio || item.orderId)} · Cubrió {String(item.paidBy)}</small></div><b>{money(Number(item.productionCost || 0) + Number(item.additionalCost || 0))}</b></article>)}{!items.length && <p className="billing-muted">Sin incidencias todavía.</p>}</section></div>;
}
