import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { calculateProfitShares, listBilling, listOrderAudit, recordOrderPayment, recordPartnerPayout, saveSale, searchStoreProducts } from '../../services/billing';
type Row = DocumentData & {
    id: string;
};
type SaleLine = {
    productId: string | null;
    name: string;
    quantity: number;
    unitPrice: number;
    unitCost: number;
};
type SaleForm = {
    createdOn: string;
    client: string;
    lines: SaleLine[];
    additionalRevenue: number;
    additionalCost: number;
    discount: number;
    paid: number;
    deliveryStatus: string;
    costFundedBy: string;
    notes: string;
    manualShares: boolean;
    shares: {
        fund: number;
        ninndir: number;
        manchas: number;
    };
};
const dateToday = () => new Date().toISOString().slice(0, 10);
const blankLine = (): SaleLine => ({ productId: null, name: '', quantity: 1, unitPrice: 0, unitCost: 0 });
const emptyForm = (): SaleForm => ({ createdOn: dateToday(), client: '', lines: [blankLine()], additionalRevenue: 0, additionalCost: 0, discount: 0, paid: 0, deliveryStatus: 'Pendiente', costFundedBy: 'Fondo común', notes: '', manualShares: false, shares: { fund: 0, ninndir: 0, manchas: 0 } });
const money = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(n) || 0);
function payoutKey(value: string): 'fund' | 'ninndir' | 'manchas' { return value === 'fund' || value === 'ninndir' ? value : 'manchas'; }
export function SalesWorkspace({ uid, reservePercent = 20, ninndirPercent = 40, manchasPercent = 40, notify }: {
    uid: string;
    reservePercent?: number;
    ninndirPercent?: number;
    manchasPercent?: number;
    notify: (message: string) => void;
}) {
    const [orders, setOrders] = useState<Row[]>([]);
    const [loading, setLoading] = useState(true);
    const [dialog, setDialog] = useState(false);
    const [editing, setEditing] = useState<Row | null>(null);
    const [detail, setDetail] = useState<Row | null>(null);
    const [form, setForm] = useState<SaleForm>(emptyForm());
    const [manualShares, setManualShares] = useState(false);
    const [search, setSearch] = useState('');
    const [productResults, setProductResults] = useState<Row[]>([]);
    const [searchCursor, setSearchCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
    const [hasMore, setHasMore] = useState(false);
    const [searching, setSearching] = useState(false);
    const [filterPayment, setFilterPayment] = useState('Todos');
    const [filterPayout, setFilterPayout] = useState('Todos');
    const [filterDelivery, setFilterDelivery] = useState('Todos');
    const [filterDate, setFilterDate] = useState('');
    const [audit, setAudit] = useState<Row[]>([]);
    const [payDraft, setPayDraft] = useState('');
    const [payoutDraft, setPayoutDraft] = useState('');
    const [payoutPartner, setPayoutPartner] = useState<'fund' | 'ninndir' | 'manchas'>('ninndir');
    const [pasteText, setPasteText] = useState('');
    const [pasteMessage, setPasteMessage] = useState('');
    async function reload() {
        setLoading(true);
        try {
            setOrders(await listBilling('billingOrders'));
        }
        catch (error) {
            notify(error instanceof Error ? error.message : 'No se pudieron cargar las ventas.');
        }
        finally {
            setLoading(false);
        }
    }
    useEffect(() => { void reload(); }, []);
    useEffect(() => {
        const term = search.trim();
        if (term.length < 2) {
            setProductResults([]);
            setHasMore(false);
            return;
        }
        let active = true;
        const timer = window.setTimeout(async () => {
            setSearching(true);
            try {
                const result = await searchStoreProducts(term);
                if (active) {
                    setProductResults(result.products as Row[]);
                    setSearchCursor(result.cursor);
                    setHasMore(result.hasMore);
                }
            }
            catch (error) {
                if (active)
                    notify(error instanceof Error ? error.message : 'Error al buscar en el catálogo.');
            }
            finally {
                if (active)
                    setSearching(false);
            }
        }, 300);
        return () => { active = false; window.clearTimeout(timer); };
    }, [search]);
    const subtotal = form.lines.reduce((sum, line) => sum + Math.max(0, line.quantity) * Math.max(0, line.unitPrice), 0);
    const productionCost = form.lines.reduce((sum, line) => sum + Math.max(0, line.quantity) * Math.max(0, line.unitCost), 0);
    const total = Math.max(0, subtotal + form.additionalRevenue - form.discount);
    const profit = total - productionCost - form.additionalCost;
    const shares = manualShares ? form.shares : calculateProfitShares(profit, reservePercent, ninndirPercent, manchasPercent);
    const filteredOrders = useMemo(() => orders.filter(order => {
        const paid = Number(order.paid || 0), amount = Number(order.total || 0);
        const payment = paid <= 0 ? 'Pendiente de cobro' : paid >= amount ? 'Pagado' : 'Pago parcial';
        const payout = String(order.payoutStatus || (Number(order.profit || 0) > 0 ? 'Pendiente de liquidar' : 'Calculado'));
        return (filterPayment === 'Todos' || payment === filterPayment)
            && (filterPayout === 'Todos' || payout === filterPayout)
            && (filterDelivery === 'Todos' || order.deliveryStatus === filterDelivery)
            && (!filterDate || String(order.createdOn || '').startsWith(filterDate));
    }), [orders, filterPayment, filterPayout, filterDelivery, filterDate]);
    function beginNew() { setEditing(null); setForm(emptyForm()); setManualShares(false); setSearch(''); setDialog(true); }
    function hasSaleInput() { return Boolean(form.client || form.notes || form.additionalRevenue || form.additionalCost || form.discount || form.paid || form.deliveryStatus !== 'Pendiente' || form.lines.some(line => line.name.trim() || line.unitPrice !== 0 || line.unitCost !== 0 || line.quantity !== 1)); }
    async function beginEdit(order: Row) {
        setEditing(order);
        setManualShares(Boolean(order.manualShares));
        setForm({ ...emptyForm(), createdOn: String(order.createdOn || dateToday()), client: String(order.client || ''), lines: Array.isArray(order.lines) && order.lines.length ? order.lines.map((line: DocumentData) => ({ productId: typeof line.productId === 'string' ? line.productId : null, name: String(line.name || ''), quantity: Number(line.quantity || 1), unitPrice: Number(line.unitPrice || 0), unitCost: Number(line.unitCost || 0) })) : [blankLine()], additionalRevenue: Number(order.additionalRevenue || 0), additionalCost: Number(order.additionalCost || 0), discount: Number(order.discount || 0), paid: Number(order.paid || 0), deliveryStatus: String(order.deliveryStatus || 'Pendiente'), costFundedBy: String(order.costFundedBy || 'Fondo común'), notes: String(order.notes || ''), manualShares: Boolean(order.manualShares), shares: order.shares || { fund: 0, ninndir: 0, manchas: 0 } });
        setDialog(true);
        setDetail(order);
        try {
            setAudit(await listOrderAudit(order.id));
        }
        catch {
            setAudit([]);
        }
    }
    function setLine(index: number, key: keyof SaleLine, value: string | number | null) { setForm(current => ({ ...current, lines: current.lines.map((line, i) => i === index ? { ...line, [key]: value } : line) })); }
    function addProduct(product: Row) {
        setForm(current => ({ ...current, lines: [...current.lines.filter(line => line.name.trim()), { productId: product.id, name: String(product.name || ''), quantity: 1, unitPrice: Number(product.price || 0), unitCost: 0 }] }));
        setSearch('');
        setProductResults([]);
    }
    async function loadMoreProducts() {
        if (!searchCursor || !hasMore)
            return;
        try {
            const result = await searchStoreProducts(search, searchCursor);
            setProductResults(current => [...current, ...result.products as Row[]]);
            setSearchCursor(result.cursor);
            setHasMore(result.hasMore);
        }
        catch {
            notify('No se pudieron cargar más resultados.');
        }
    }
    async function pasteCalculatorBreakdown() {
        try {
            const text = await navigator.clipboard.readText();
            if (!text.trim()) {
                setPasteMessage('El portapapeles está vacío.');
                return;
            }
            if (hasSaleInput() && !window.confirm('Esto reemplazará los datos actuales del formulario de venta. ¿Continuar?'))
                return;
            setPasteText(text);
            importCalculatorText(text, true);
        }
        catch {
            setPasteMessage('No se pudo leer el portapapeles. Pega el texto en el campo y vuelve a intentarlo.');
        }
    }
    function importCalculatorText(text: string, alreadyConfirmed = false) {
        const read = (label: string) => { const match = text.match(new RegExp(`^${label}:\\s*(.+)$`, 'im')); return match?.[1]?.trim() ?? ''; };
        const number = (label: string) => Number(read(label).replace(/[$,\s]/g, '')) || 0;
        const product = read('Producto'), quantity = Math.max(1, Math.floor(number('Cantidad'))), priceText = read('Precio de venta unitario'), costText = read('Costo de producción unitario'), price = number('Precio de venta unitario'), cost = number('Costo de producción unitario');
        if (!product || priceText === '' || costText === '' || !read('Cantidad')) {
            setPasteMessage('No reconocí el formato. Copia el desglose desde Cotizador 3D y vuelve a intentarlo.');
            return;
        }
        if (!alreadyConfirmed && hasSaleInput() && !window.confirm('Esto reemplazará los datos actuales del formulario de venta. ¿Continuar?'))
            return;
        const addedCosts = number('Costo de extras') + number('Otros gastos') + number('Costo de viaje');
        const additionalRevenue = number('Extras cobrados') + number('Entrega cobrada');
        setForm(current => ({ ...current, lines: [{ productId: null, name: product, quantity, unitPrice: price, unitCost: cost }], additionalRevenue, additionalCost: addedCosts, discount: number('Descuento') }));
        setPasteMessage('Desglose importado. Puedes editar sus datos y agregar más productos.');
    }
    async function submitSale(event: FormEvent) {
        event.preventDefault();
        const lines = form.lines.filter(line => line.name.trim());
        if (!lines.length) {
            notify('Agrega al menos un producto o concepto.');
            return;
        }
        if (form.paid < 0 || form.paid > total) {
            notify('El importe cobrado debe estar entre cero y el total.');
            return;
        }
        if (lines.some(line => line.quantity < 1 || line.unitPrice < 0 || line.unitCost < 0)) {
            notify('Revisa cantidad, precio y costo de las líneas.');
            return;
        }
        try {
            const paid = editing ? Number(editing.paid || 0) : form.paid;
            const paymentStatus = paid <= 0 ? 'Pendiente de cobro' : paid >= total ? 'Pagado' : 'Pago parcial';
            const payload = { lineOfBusiness: 'prints', createdOn: form.createdOn, client: form.client.trim(), lines, subtotal, productionCost, additionalRevenue: form.additionalRevenue, additionalCost: form.additionalCost, discount: form.discount, total, profit, costFundedBy: form.costFundedBy, shares, manualShares, paymentStatus, deliveryStatus: form.deliveryStatus, payoutStatus: profit > 0 ? 'Pendiente de liquidar' : 'Calculado', notes: form.notes };
            const result = await saveSale(payload, uid, editing?.id, editing ? 0 : form.paid);
            notify(editing ? `Pedido ${editing.folio || result.id} actualizado; se registró el cambio en auditoría.` : `Venta ${result.folio} registrada.`);
            setDialog(false);
            setEditing(null);
            setDetail(null);
            await reload();
        }
        catch (error) {
            notify(error instanceof Error ? error.message : 'No se pudo guardar la venta.');
        }
    }
    async function registerPayment(order: Row) {
        const amount = Number(payDraft);
        try {
            await recordOrderPayment(order.id, amount, uid);
            setPayDraft('');
            notify('Cobro registrado; no se modificó el reparto generado.');
            const updatedOrders = await listBilling('billingOrders');
            setOrders(updatedOrders);
            const updated = updatedOrders.find(item => item.id === order.id);
            if (updated)
                setDetail(updated);
        }
        catch (error) {
            notify(error instanceof Error ? error.message : 'No se pudo registrar el cobro.');
        }
    }
    async function registerPayout(order: Row) {
        try {
            await recordPartnerPayout(order.id, payoutPartner, Number(payoutDraft), uid);
            setPayoutDraft('');
            notify('Liquidación real registrada; se actualizó el estado del reparto.');
            const updatedOrders = await listBilling('billingOrders');
            setOrders(updatedOrders);
            const updated = updatedOrders.find(item => item.id === order.id);
            if (updated)
                setDetail(updated);
            setAudit(await listOrderAudit(order.id));
        }
        catch (error) {
            notify(error instanceof Error ? error.message : 'No se pudo registrar la liquidación.');
        }
    }
    function exportCsv() {
        const rows = [['Folio', 'Fecha', 'Cliente', 'Productos', 'Costo producción', 'Piezas', 'Venta', 'Fondo', 'NINNDIR', 'Manchas', 'Ganancia', 'Cobrado', 'Saldo', 'Pago', 'Entrega', 'Reparto'], ...filteredOrders.map(order => [order.folio || order.id, order.createdOn, order.client, (order.lines || []).map((line: SaleLine) => `${line.name} x${line.quantity}`).join(' | '), order.productionCost ?? order.cost, (order.lines || []).reduce((n: number, line: SaleLine) => n + Number(line.quantity || 0), 0), order.total, order.shares?.fund, order.shares?.ninndir, order.shares?.manchas, order.profit, order.paid, Math.max(0, Number(order.total || 0) - Number(order.paid || 0)), order.paymentStatus, order.deliveryStatus, order.payoutStatus])];
        const blob = new Blob(['\uFEFF' + rows.map(row => row.map(value => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'zent-ventas.csv';
        link.click();
        URL.revokeObjectURL(link.href);
    }
    return <div className="billing-sales">
    <div className="billing-sales-toolbar"><div><p className="billing-muted">Registro central · una fila por pedido</p></div><div className="billing-actions"><button className="billing-secondary" onClick={exportCsv}>Exportar CSV</button><button className="billing-primary" onClick={beginNew}>＋ Nueva venta</button></div></div>
    <div className="billing-filters"><label>Fecha<input type="month" value={filterDate} onChange={e => setFilterDate(e.target.value)}/></label><label>Pago<select value={filterPayment} onChange={e => setFilterPayment(e.target.value)}>{['Todos', 'Pendiente de cobro', 'Pago parcial', 'Pagado'].map(x => <option key={x}>{x}</option>)}</select></label><label>Entrega<select value={filterDelivery} onChange={e => setFilterDelivery(e.target.value)}>{['Todos', 'Pendiente', 'En preparación', 'Listo', 'Entregado'].map(x => <option key={x}>{x}</option>)}</select></label><label>Reparto<select value={filterPayout} onChange={e => setFilterPayout(e.target.value)}>{['Todos', 'Calculado', 'Pendiente de liquidar', 'Liquidado'].map(x => <option key={x}>{x}</option>)}</select></label></div>
    {loading ? <p>Cargando ventas…</p> : <div className="billing-table-wrap"><table className="billing-sales-table"><thead><tr><th>Pedido / Folio</th><th>Producto(s)</th><th>Costo producción</th><th>Piezas</th><th>Venta total</th><th>Fondo común</th><th>NINNDIR</th><th>Manchas</th><th>Ganancia</th><th>Estado / situación</th></tr></thead><tbody>{filteredOrders.map(order => { const lines = Array.isArray(order.lines) ? order.lines as SaleLine[] : []; return <tr key={order.id} onClick={() => setDetail(order)}><td><strong>{String(order.folio || order.id)}</strong><small>{String(order.createdOn || '')}</small></td><td>{lines.map(line => `${line.name} × ${line.quantity}`).join(', ') || String(order.productName || 'Venta')}</td><td>{money(Number(order.productionCost ?? order.cost ?? 0))}</td><td>{lines.reduce((n, line) => n + Number(line.quantity || 0), 0) || Number(order.quantity || 0)}</td><td>{money(Number(order.total || 0))}</td><td>{money(Number(order.shares?.fund || 0))}</td><td>{money(Number(order.shares?.ninndir || 0))}</td><td>{money(Number(order.shares?.manchas || 0))}</td><td>{money(Number(order.profit || 0))}</td><td><span className="billing-status-pill">{String(order.paymentStatus || 'Pendiente de cobro')}</span><small>{String(order.deliveryStatus || 'Pendiente')} · {String(order.payoutStatus || 'Pendiente de liquidar')}</small></td></tr>; })}{!filteredOrders.length && <tr><td colSpan={10} className="billing-empty">No hay ventas para estos filtros. Usa «Nueva venta» para registrar una directamente.</td></tr>}</tbody></table></div>}
    {detail && !dialog && <div className="billing-detail-backdrop" onMouseDown={e => {
                if (e.target === e.currentTarget)
                    setDetail(null);
            }}><section className="billing-detail-card"><button className="billing-detail-close" onClick={() => setDetail(null)}>×</button><p className="billing-eyebrow">DETALLE DEL PEDIDO</p><h2>{String(detail.folio || detail.id)} · {String(detail.client || 'Sin cliente')}</h2><p>{String(detail.createdOn || '')} · Pago: {String(detail.paymentStatus || 'Pendiente de cobro')} · Entrega: {String(detail.deliveryStatus || 'Pendiente')}</p><div className="billing-table-wrap"><table className="billing-sales-table"><thead><tr><th>Producto</th><th>Cantidad</th><th>Precio unitario</th><th>Importe</th><th>Costo</th></tr></thead><tbody>{((detail.lines || []) as SaleLine[]).map((line, index) => <tr key={index}><td>{line.name}</td><td>{line.quantity}</td><td>{money(line.unitPrice)}</td><td>{money(line.quantity * line.unitPrice)}</td><td>{money(line.quantity * line.unitCost)}</td></tr>)}</tbody></table></div><dl className="billing-detail-totals"><div><dt>Costos de producción</dt><dd>{money(Number(detail.productionCost ?? detail.cost ?? 0))}</dd></div><div><dt>Gastos adicionales</dt><dd>{money(Number(detail.additionalCost || 0))}</dd></div><div><dt>Descuento</dt><dd>{money(Number(detail.discount || 0))}</dd></div><div><dt>Venta total</dt><dd>{money(Number(detail.total || 0))}</dd></div><div><dt>Total cobrado</dt><dd>{money(Number(detail.paid || 0))}</dd></div><div><dt>Saldo pendiente</dt><dd>{money(Math.max(0, Number(detail.total || 0) - Number(detail.paid || 0)))}</dd></div><div><dt>Ganancia · Fondo / NINNDIR / Manchas</dt><dd>{money(Number(detail.profit || 0))} · {money(Number(detail.shares?.fund || 0))} / {money(Number(detail.shares?.ninndir || 0))} / {money(Number(detail.shares?.manchas || 0))}</dd></div></dl><section className="billing-payout-box"><h3>Reparto entregado</h3><p className="billing-muted">Registrado: Fondo  {money(Number(detail.paidShares?.fund || 0))} · NINNDIR {money(Number(detail.paidShares?.ninndir || 0))} · Manchas {money(Number(detail.paidShares?.manchas || 0))}</p><div className="billing-inline"><select aria-label="Socio o fondo a liquidar" value={payoutPartner} onChange={e => setPayoutPartner(payoutKey(e.target.value))}><option value="fund">Fondo común</option><option value="ninndir">NINNDIR</option><option value="manchas">Manchas</option></select><input aria-label="Importe de reparto" type="number" min="0.01" step="0.01" placeholder="Importe pagado" value={payoutDraft} onChange={e => setPayoutDraft(e.target.value)}/><button className="billing-secondary" onClick={() => void registerPayout(detail)}>Registrar liquidación real</button></div></section><p className="billing-muted">Financió los costos: {String(detail.costFundedBy || 'Pendiente de asignar')} · {String(detail.notes || 'Sin notas')}</p><div className="billing-inline"><input type="number" min="0.01" step="0.01" placeholder="Registrar cobro real" value={payDraft} onChange={e => setPayDraft(e.target.value)}/><button className="billing-secondary" onClick={() => void registerPayment(detail)}>Registrar cobro</button><button className="billing-primary" onClick={() => void beginEdit(detail)}>Editar pedido</button></div><h3>Historial de cambios</h3>{audit.length ? audit.map(log => <p className="billing-audit-row" key={log.id}>{String(log.changedAt?.toDate?.().toLocaleString?.() || 'Cambio registrado')} · {((log.changes || []) as DocumentData[]).map(change => `${String(change.field)}: ${JSON.stringify(change.before)} → ${JSON.stringify(change.after)}`).join(' · ')}</p>) : <p className="billing-muted">Sin correcciones registradas.</p>}</section></div>}
    {dialog && <div className="billing-detail-backdrop" onMouseDown={e => {
                if (e.target === e.currentTarget)
                    setDialog(false);
            }}><form className="billing-sale-form" onSubmit={e => void submitSale(e)}><button type="button" className="billing-detail-close" onClick={() => setDialog(false)}>×</button><p className="billing-eyebrow">{editing ? 'EDITAR VENTA' : 'REGISTRO DIRECTO'}</p><h2>{editing ? `Editar ${String(editing.folio || '')}` : 'Nueva venta'}</h2><div className="billing-form-grid"><label className="billing-field">Fecha<input required type="date" value={form.createdOn} onChange={e => setForm({ ...form, createdOn: e.target.value })}/></label><label className="billing-field">Cliente (opcional)<input value={form.client} onChange={e => setForm({ ...form, client: e.target.value })}/></label></div>
      {!editing && <div className="billing-paste-box"><div className="billing-inline"><strong>Importar desde Cotizador 3D</strong><button type="button" className="billing-secondary" onClick={() => void pasteCalculatorBreakdown()}>Pegar desglose de calculadora</button></div><textarea aria-label="Desglose pegado" placeholder="Si el navegador no permite leer el portapapeles, pega aquí el desglose" value={pasteText} onChange={e => setPasteText(e.target.value)}/><div className="billing-inline"><button type="button" className="billing-secondary" onClick={() => importCalculatorText(pasteText)}>Importar texto pegado</button><span className="billing-muted">{pasteMessage}</span></div></div>}
      <label className="billing-field">Buscar productos del catálogo<input value={search} onChange={e => setSearch(e.target.value)} placeholder="Escribe al menos 2 caracteres" autoComplete="off"/></label>{searching && <small>Buscando…</small>}{productResults.length > 0 && <div className="billing-autocomplete">{productResults.map(product => <button type="button" key={product.id} onClick={() => addProduct(product)}><strong>{String(product.name)}</strong><span>{product.price == null ? 'Cotizar' : money(Number(product.price))}</span></button>)}{hasMore && <button type="button" onClick={() => void loadMoreProducts()}>Ver más resultados</button>}</div>}
      <h3>Productos y conceptos</h3>{form.lines.map((line, index) => <div className="billing-sale-line" key={index}><label className="billing-field">Producto / concepto<input required value={line.name} onChange={e => setLine(index, 'name', e.target.value)} placeholder="Nombre del producto o concepto"/></label><label className="billing-field">Piezas<input type="number" min="1" step="1" value={line.quantity} onChange={e => setLine(index, 'quantity', Number(e.target.value))}/></label><label className="billing-field">Precio unitario<input type="number" min="0" step="0.01" value={line.unitPrice} onChange={e => setLine(index, 'unitPrice', Number(e.target.value))}/></label><label className="billing-field">Costo unitario<input type="number" min="0" step="0.01" value={line.unitCost} onChange={e => setLine(index, 'unitCost', Number(e.target.value))}/></label><strong>{money(line.quantity * line.unitPrice)}</strong><button type="button" className="billing-remove-line" onClick={() => setForm({ ...form, lines: form.lines.filter((_, i) => i !== index) })} aria-label="Quitar línea">×</button></div>)}<button type="button" className="billing-secondary" onClick={() => setForm({ ...form, lines: [...form.lines, blankLine()] })}>＋ Agregar concepto personalizado</button>
      <div className="billing-form-grid billing-sale-money"><label className="billing-field">Extras / entrega cobrados<input type="number" min="0" step="0.01" value={form.additionalRevenue} onChange={e => setForm({ ...form, additionalRevenue: Number(e.target.value) })}/></label><label className="billing-field">Gastos adicionales<input type="number" min="0" step="0.01" value={form.additionalCost} onChange={e => setForm({ ...form, additionalCost: Number(e.target.value) })}/></label><label className="billing-field">Descuento<input type="number" min="0" step="0.01" value={form.discount} onChange={e => setForm({ ...form, discount: Number(e.target.value) })}/></label>{!editing && <label className="billing-field">Pago recibido ahora<input type="number" min="0" step="0.01" value={form.paid} onChange={e => setForm({ ...form, paid: Number(e.target.value) })}/></label>}<label className="billing-field">Quién financió los costos<select value={form.costFundedBy} onChange={e => setForm({ ...form, costFundedBy: e.target.value })}>{['Fondo común', 'NINNDIR', 'Manchas', 'Compartido', 'Pendiente de asignar'].map(x => <option key={x}>{x}</option>)}</select></label><label className="billing-field">Estado de entrega<select value={form.deliveryStatus} onChange={e => setForm({ ...form, deliveryStatus: e.target.value })}>{['Pendiente', 'En preparación', 'Listo', 'Entregado'].map(x => <option key={x}>{x}</option>)}</select></label></div>
      <label className="billing-field">Notas<textarea rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })}/></label><div className="billing-sale-summary"><span>Subtotal {money(subtotal)}</span><span>Costo producción {money(productionCost)}</span><strong>Total {money(total)}</strong><strong>Ganancia {money(profit)}</strong></div><label className="billing-check"><input type="checkbox" checked={manualShares} onChange={e => setManualShares(e.target.checked)}/> Ajustar manualmente el reparto calculado</label>{manualShares && <div className="billing-form-grid">{(['fund', 'ninndir', 'manchas'] as const).map(key => <label className="billing-field" key={key}>{key === 'fund' ? 'Fondo común' : key === 'ninndir' ? 'NINNDIR' : 'Manchas'}<input type="number" min="0" step="0.01" value={form.shares[key]} onChange={e => setForm({ ...form, shares: { ...form.shares, [key]: Number(e.target.value) } })}/></label>)}</div>}<p className="billing-muted">Reparto generado: Fondo {money(shares.fund)} · NINNDIR {money(shares.ninndir)} · Manchas {money(shares.manchas)}. Solo los movimientos reales cambian dinero disponible.</p><div className="billing-actions"><button type="button" className="billing-secondary" onClick={() => setDialog(false)}>Cancelar</button><button className="billing-primary">{editing ? 'Guardar cambios' : 'Registrar venta'}</button></div>
    </form></div>}
  </div>;
}
