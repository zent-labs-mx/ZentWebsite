import { useEffect, useMemo, useState } from 'react';
import { LogOut, BarChart3, Boxes, Calculator, CircleDollarSign, ClipboardList, FileText, Gauge, Settings, Wrench } from 'lucide-react';
import { useAdminAuth } from '../contexts/AdminAuthContext';
import { calculatePrint, getBillingDoc, listBilling, PRINT_DEFAULTS, recordOrderPayment, saveBilling, saveBusinessExpense, savePartnerMovement, savePrintRun, seedOriginalITCatalog } from '../services/billing';
import type { PrintInput } from '../services/billing';
import type { DocumentData } from 'firebase/firestore';
import { SalesWorkspace } from '../components/billing/SalesWorkspace';
import { ProductLookup } from '../components/billing/ProductLookup';
import { FundWorkspace } from '../components/billing/FundWorkspace';
import { IncidentsWorkspace } from '../components/billing/IncidentsWorkspace';
type Row = DocumentData & {
    id: string;
};
const money = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(n) || 0);
const sections = [['Ventas', ClipboardList], ['Dashboard', Gauge], ['Cotizador 3D', Calculator], ['Fondo común', CircleDollarSign], ['Incidencias', Wrench], ['Gastos y materiales', Boxes], ['Finanzas y socios', CircleDollarSign], ['Reportes', BarChart3], ['Cotizador IT', FileText], ['Catálogo IT', Settings]] as const;
const blank: PrintInput = { ...PRINT_DEFAULTS, grams: 0, hours: 0, minutes: 0, quantity: 1, extraCharge: 0, extraCost: 0, deliveryCharge: 0, travelCost: 0, otherCost: 0, overrides: {} };
export function BillingPage() {
    const { user, signOutUser } = useAdminAuth();
    const [section, setSection] = useState('Ventas');
    const [orders, setOrders] = useState<Row[]>([]);
    const [quotes, setQuotes] = useState<Row[]>([]);
    const [expenses, setExpenses] = useState<Row[]>([]);
    const [moves, setMoves] = useState<Row[]>([]);
    const [selectedProduct, setSelectedProduct] = useState<Row | null>(null);
    const [profiles, setProfiles] = useState<Record<string, DocumentData>>({});
    const [settings, setSettings] = useState<PrintInput>(blank);
    const [form, setForm] = useState<PrintInput>(blank);
    const [selected, setSelected] = useState('');
    const [notice, setNotice] = useState('');
    const [loading, setLoading] = useState(true);
    const [customer, setCustomer] = useState('');
    const [payAmount, setPayAmount] = useState('');
    const [expense, setExpense] = useState({ concept: '', category: 'Compra de filamento', amount: '', paidBy: 'Fondo común' });
    const [movement, setMovement] = useState({ type: 'Pago de ganancia', partner: 'NINNDIR', amount: '', concept: '' });
    const [itServices, setItServices] = useState<Row[]>([]);
    const [itPackages, setItPackages] = useState<Row[]>([]);
    const [itCart, setItCart] = useState<{
        name: string;
        price: number;
        qty: number;
    }[]>([]);
    const [itClient, setItClient] = useState('');
    const [itDiscount, setItDiscount] = useState(0);
    async function refresh() {
        setLoading(true);
        try {
            const [o, q, e, m, profile, st] = await Promise.all([listBilling('billingOrders'), listBilling('billingQuotes'), listBilling('billingExpenses'), listBilling('billingPartnerMovements'), listBilling('billingPrintProfiles'), getBillingDoc('billingSettings', 'prints')]);
            setOrders(o);
            setQuotes(q);
            setExpenses(e);
            setMoves(m);
            setProfiles(Object.fromEntries(profile.map(x => [x.id, x])));
            if (st) {
                setSettings({ ...blank, ...st } as PrintInput);
                setForm(prev => ({ ...prev, ...st } as PrintInput));
            }
            else {
                setSettings(blank);
                setForm(prev => ({ ...blank, ...prev }));
            }
            let it = await listBilling('billingItServices');
            if (!it.length) {
                await seedOriginalITCatalog();
                it = await listBilling('billingItServices');
            }
            setItServices(it);
            setItPackages(await listBilling('billingItPackages'));
        }
        catch (err) {
            setNotice(err instanceof Error ? err.message : 'No se pudieron cargar los datos.');
        }
        finally {
            setLoading(false);
        }
    }
    useEffect(() => { void refresh(); }, []);
    const calc = useMemo(() => calculatePrint(form), [form]);
    const chosen = calc.prices.regular;
    function update<K extends keyof PrintInput>(key: K, value: PrintInput[K]) { setForm(prev => ({ ...prev, [key]: value })); }
    function input(label: string, key: keyof PrintInput, step = '0.01') { const val = form[key] as number; return <label className="billing-field">{label}<input type="number" min="0" step={step} value={val} onChange={e => update(key, Number(e.target.value))}/></label>; }
    async function copySaleBreakdown() {
        const name = selectedProduct?.name || 'Concepto personalizado';
        const text = [
            'ZENT PRINTS / DESGLOSE VENTA v1',
            `Producto: ${String(name)}`,
            `Cantidad: ${calc.qty}`,
            `Precio de venta unitario: ${chosen}`,
            `Venta total: ${(chosen * calc.qty) + calc.extraRevenue}`,
            `Costo de producción unitario: ${calc.productionEach}`,
            `Costo de producción total: ${calc.production}`,
            `Extras cobrados: ${form.extraCharge}`,
            `Costo de extras: ${form.extraCost}`,
            `Entrega cobrada: ${form.deliveryCharge}`,
            `Costo de viaje: ${form.travelCost}`,
            `Otros gastos: ${form.otherCost}`,
            'Descuento: 0',
        ].join('\n');
        try {
            await navigator.clipboard.writeText(text);
            setNotice('Desglose copiado. Abre Nueva venta y pulsa «Pegar desglose de calculadora».');
        }
        catch {
            setNotice('El navegador no permitió copiar. Revisa los permisos del portapapeles.');
        }
    }
    async function saveQuote() {
        if (!user)
            return;
        try {
            const distribution = calc.distribution(chosen);
            await saveBilling('billingQuotes', { lineOfBusiness: 'prints', productId: selected || null, productName: selectedProduct?.name || 'Impresión 3D', client: customer, quantity: calc.qty, input: form, calculation: { cost: calc.costs, price: chosen, ...distribution }, status: 'Cotización', createdBy: user.uid });
            setNotice('Cotización guardada. El historial de impresión no fue modificado.');
            await refresh();
        }
        catch (e) {
            setNotice(e instanceof Error ? e.message : 'No se pudo guardar la cotización.');
        }
    }
    async function registerPayment(order: Row) {
        const amount = Number(payAmount);
        if (!amount || amount <= 0) {
            setNotice('Escribe un importe de cobro válido.');
            return;
        }
        try {
            if (!user)
                throw new Error('Sesión no disponible.');
            await recordOrderPayment(order.id, amount, user.uid);
            setPayAmount('');
            setNotice('Cobro registrado y saldo actualizado en una transacción.');
            await refresh();
        }
        catch (e) {
            setNotice(e instanceof Error ? e.message : 'No se pudo registrar el cobro.');
        }
    }
    async function saveExpense(e: React.FormEvent) {
        e.preventDefault();
        if (!user)
            return;
        try {
            await saveBusinessExpense({ ...expense, amount: Number(expense.amount), date: new Date().toISOString().slice(0, 10) }, user.uid);
            setExpense({ ...expense, concept: '', amount: '' });
            setNotice('Gasto registrado. Las compras no se duplican como costo de producción.');
            await refresh();
        }
        catch (err) {
            setNotice(err instanceof Error ? err.message : 'No se pudo guardar el gasto.');
        }
    }
    async function saveMovement(e: React.FormEvent) {
        e.preventDefault();
        if (!user)
            return;
        try {
            await savePartnerMovement({ ...movement, amount: Number(movement.amount), date: new Date().toISOString().slice(0, 10) }, user.uid);
            setMovement({ ...movement, amount: '', concept: '' });
            setNotice('Movimiento real registrado.');
            await refresh();
        }
        catch (err) {
            setNotice(err instanceof Error ? err.message : 'No se pudo guardar el movimiento.');
        }
    }
    async function setProduct(id: string) {
        setSelected(id);
        const profile = profiles[id];
        if (!profile?.lastVerifiedRunId) {
            setForm({ ...settings, grams: 0, hours: 0, minutes: 0 });
            return;
        }
        try {
            const run = await getBillingDoc('billingPrintRuns', String(profile.lastVerifiedRunId));
            if (run)
                setForm({ ...settings, grams: Number(run.grams || 0), hours: Number(run.hours || 0), minutes: Number(run.minutes || 0), filament: Number(run.filamentPricePerKg ?? settings.filament), electricRate: Number(run.electricRate ?? settings.electricRate), machineCost: Number(run.machineCost ?? settings.machineCost), wastePercent: Number(run.wastePercent ?? settings.wastePercent), otherProduction: Number(run.consumables ?? settings.otherProduction), quantity: 1, overrides: {} });
        }
        catch {
            setNotice('No se pudo cargar la última impresión verificada.');
        }
    }
    async function verifiedRun() {
        if (!user || !selected) {
            setNotice('Selecciona un producto publicado antes de guardar una impresión.');
            return;
        }
        try {
            const id = await savePrintRun(selected, { productName: selectedProduct?.name ?? null, grams: form.grams, hours: form.hours, minutes: form.minutes, filamentPricePerKg: form.filament, electricRate: form.electricRate, machineCost: form.machineCost, wastePercent: form.wastePercent, consumables: form.otherProduction, productionCostEach: calc.productionEach, notes: 'Registro desde Cotizador 3D', verified: true }, user.uid);
            setNotice(`Impresión verificada ${id} guardada en el historial.`);
            await refresh();
        }
        catch (e) {
            setNotice(e instanceof Error ? e.message : 'No se pudo guardar la impresión verificada.');
        }
    }
    async function saveSettings() {
        if (!user)
            return;
        try {
            setForm(prev => ({ ...prev, ...settings }));
            await saveBilling('billingSettings', { ...settings, updatedBy: user.uid }, 'prints');
            setNotice('Configuración guardada en Firestore.');
        }
        catch (e) {
            setNotice(e instanceof Error ? e.message : 'No se pudo guardar la configuración.');
        }
    }
    async function addIT(service: Row) { setItCart(prev => [...prev, { name: String(service.name || ''), price: Number(service.price || 0), qty: 1 }]); }
    function addITPackage(pack: Row) { const ids = Array.isArray(pack.serviceIds) ? pack.serviceIds as string[] : []; setItCart(prev => [...prev, ...ids.flatMap(id => { const service = itServices.find(item => item.id === id); return service ? [{ name: String(service.name), price: Number(service.price || 0), qty: 1 }] : []; })]); }
    async function saveItQuote() {
        if (!user || itCart.length === 0)
            return;
        try {
            const subtotal = itCart.reduce((s, x) => s + x.price * x.qty, 0);
            await saveBilling('billingItQuotes', { client: itClient, lines: itCart, subtotal, discount: itDiscount, total: Math.max(0, subtotal - itDiscount), createdBy: user.uid, status: 'Cotización', date: new Date().toISOString().slice(0, 10) });
            setNotice('Cotización IT guardada por separado de ZENT Prints.');
            setItCart([]);
            await refresh();
        }
        catch (e) {
            setNotice(e instanceof Error ? e.message : 'No se pudo guardar la cotización IT.');
        }
    }
    async function addService() {
        const name = prompt('Nombre del servicio');
        if (!name)
            return;
        const price = Number(prompt('Precio MXN', '0') || 0);
        try {
            await saveBilling('billingItServices', { name, price, category: 'Mantenimiento', description: '', from: false, requiresQuote: false, active: true, sortOrder: itServices.length });
            setNotice('Servicio añadido al catálogo editable.');
            await refresh();
        }
        catch (e) {
            setNotice(e instanceof Error ? e.message : 'No se pudo agregar el servicio.');
        }
    }
    function exportCsv() { const rows = [['Folio', 'Cliente', 'Estado', 'Total', 'Cobrado', 'Saldo', 'Fecha'], ...orders.map(o => [o.id, o.client, o.status, o.total, o.paid, Math.max(0, Number(o.total || 0) - Number(o.paid || 0)), o.createdOn])]; const blob = new Blob(['\uFEFF' + rows.map(r => r.map(v => `"${String(v ?? '').replaceAll('"', '""')}"`).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'zent-billing-pedidos.csv'; a.click(); URL.revokeObjectURL(a.href); }
    const sales = orders.reduce((s, o) => s + Number(o.total || 0), 0), received = orders.reduce((s, o) => s + Number(o.paid || 0), 0), profit = orders.reduce((s, o) => s + Number(o.profit || 0), 0), pending = orders.reduce((s, o) => s + Math.max(0, Number(o.total || 0) - Number(o.paid || 0)), 0);
    return <main className="billing-app"><header className="billing-header"><div className="billing-brand"><span className="billing-mark">Z</span><div><strong>ZENT Billing</strong><small>Administración · {user?.email}</small></div></div><button className="billing-quiet" onClick={() => void signOutUser()}><LogOut size={16}/> Salir</button></header><nav className="billing-nav">{sections.map(([name, Icon]) => <button className={section === name ? 'active' : ''} key={name} onClick={() => setSection(name)}><Icon size={16}/>{name}</button>)}</nav><section className="billing-content"><div className="billing-heading"><div><p className="billing-eyebrow">ZENT / CONTROL INTERNO</p><h1>{section}</h1></div><button className="billing-quiet" onClick={() => void refresh()}>Actualizar</button></div>{notice && <p className="billing-notice" role="status">{notice}<button onClick={() => setNotice('')}>×</button></p>}{loading ? <p>Cargando información…</p> : <>
 {section === 'Ventas' && <SalesWorkspace uid={user?.uid || ''} reservePercent={settings.reservePercent} ninndirPercent={settings.ninndirPercent} manchasPercent={settings.manchasPercent} notify={setNotice}/>}{section === 'Fondo común' && <FundWorkspace uid={user?.uid || ''} orders={orders} notify={setNotice}/>}{section === 'Dashboard' && <><div className="billing-cards">{[['Ventas registradas', sales], ['Dinero cobrado', received], ['Pendiente de cobro', pending], ['Ganancia generada', profit], ['Pedidos activos', orders.filter(o => !['Entregado', 'Cancelado'].includes(String(o.status))).length], ['Cotizaciones', quotes.length]].map(([label, val]) => <article className="billing-card" key={String(label)}><span>{label}</span><strong>{typeof val === 'number' && String(label).includes('$') ? money(val) : typeof val === 'number' && String(label).startsWith('Ventas') || String(label).includes('cobrado') || String(label).includes('cobro') || String(label).includes('Ganancia') ? money(Number(val)) : val}</strong></article>)}</div><div className="billing-panel"><h2>Actividad reciente · Pedidos</h2><OrderList orders={orders.slice(0, 6)} onPay={registerPayment} payAmount={payAmount} setPayAmount={setPayAmount}/></div><p className="billing-muted">El dinero recibido, las ganancias generadas y los saldos pendientes se muestran por separado. Las ganancias no representan saldo disponible.</p></>}
 {section === 'Cotizador 3D' && <div className="billing-columns"><div className="billing-panel"><h2>Datos por pieza</h2><ProductLookup placeholder="Producto del catálogo (solo lectura)" onSelect={product => { setSelectedProduct(product); void setProduct(product.id); }}/>{selectedProduct && <div className="billing-product-ref">{selectedProduct.imageUrl && <img src={String(selectedProduct.imageUrl)} alt=""/>}<span>{String(selectedProduct.name)} · Precio tienda {selectedProduct.price ? money(Number(selectedProduct.price)) : "a cotizar"}</span></div>}<div className="billing-form-grid">{input('Filamento MXN/kg', 'filament', '1')}{input('Gramos por pieza', 'grams')}{input('Horas por pieza', 'hours', '1')}{input('Minutos por pieza', 'minutes', '1')}{input('Cantidad', 'quantity', '1')}{input('Electricidad por hora', 'electricRate')}{input('Desperdicio %', 'wastePercent')}{input('Desgaste / hora', 'machineCost')}{input('Consumibles por pieza', 'otherProduction')}{input('Extras cobrados', 'extraCharge')}{input('Costo de extras', 'extraCost')}{input('Entrega cobrada', 'deliveryCharge')}{input('Costo viaje', 'travelCost')}{input('Otros gastos', 'otherCost')}</div><label className="billing-field">Cliente / referencia<input value={customer} onChange={e => setCustomer(e.target.value)}/></label><div className="billing-note">{selected && profiles[selected]?.lastVerifiedRunId ? 'Datos cargados de una impresión verificada. Puedes editarlos para esta cotización.' : 'Sin impresión verificada: datos estimados/manuales; verifica antes de producción.'} Una cotización nunca cambia el historial.</div><details className="billing-settings"><summary>Configurar costos, multiplicadores y reparto</summary><div className="billing-form-grid">{(['filament', 'electricRate', 'wastePercent', 'machineCost', 'otherProduction', 'friendMult', 'regularMult', 'premiumMult', 'reservePercent', 'ninndirPercent', 'manchasPercent'] as const).map(key => <label className="billing-field" key={key}>{({ filament: 'Filamento/kg', electricRate: 'Electricidad/hora', wastePercent: 'Desperdicio %', machineCost: 'Desgaste/hora', otherProduction: 'Consumibles/pieza', friendMult: 'Multiplicador amigo', regularMult: 'Multiplicador normal', premiumMult: 'Multiplicador especial', reservePercent: 'Fondo común %', ninndirPercent: 'NINNDIR %', manchasPercent: 'Manchas %' } as const)[key]}<input type="number" min="0" step="0.01" value={settings[key]} onChange={e => setSettings({ ...settings, [key]: Number(e.target.value) })}/></label>)}</div><button className="billing-primary" onClick={() => void saveSettings()}>Guardar configuración en Firestore</button></details></div><div className="billing-panel"><h2>Precios sugeridos por pieza</h2><div className="billing-price-grid">{(['friend', 'regular', 'premium'] as const).map((k, i) => <label className="billing-price" key={k}><span>{['Amigo', 'Normal', 'Especial'][i]}</span><strong>{money(calc.prices[k])}</strong><small>Ganancia pedido {money(calc.profit(calc.prices[k]))}</small><input aria-label={`Precio manual ${k}`} type="number" placeholder="Precio manual" value={form.overrides[k] ?? ''} onChange={e => update('overrides', { ...form.overrides, [k]: e.target.value === '' ? undefined : Number(e.target.value) })}/></label>)}</div><dl className="billing-totals"><div><dt>Costo producción total</dt><dd>{money(calc.costs)}</dd></div><div><dt>Venta de piezas (normal)</dt><dd>{money(chosen * calc.qty)}</dd></div><div><dt>Extras y entrega</dt><dd>{money(calc.extraRevenue)}</dd></div><div><dt>Ganancia estimada</dt><dd>{money(calc.distribution(chosen).profit)}</dd></div><div><dt>Fondo común · 20%</dt><dd>{money(calc.distribution(chosen).fund)}</dd></div><div><dt>NINNDIR</dt><dd>{money(calc.distribution(chosen).ninndir)}</dd></div><div><dt>Manchas</dt><dd>{money(calc.distribution(chosen).manchas)}</dd></div></dl><div className="billing-actions"><button className="billing-primary" onClick={() => void copySaleBreakdown()}>Copiar desglose para nueva venta</button><button className="billing-primary" onClick={() => void saveQuote()}>Guardar cotización</button><button className="billing-secondary" onClick={() => void verifiedRun()} disabled={!selected}>Guardar impresión verificada</button><button className="billing-secondary" onClick={() => window.print()}>Imprimir / PDF</button></div></div></div>}
 {section === 'Producción' && <div className="billing-panel"><h2>Historial por producto</h2><ProductLookup onSelect={product => { setSelectedProduct(product); void setProduct(product.id); setSection('Cotizador 3D'); }}/><p className="billing-muted">Guarda una impresión verificada desde el cotizador. El historial anterior se conserva.</p>{Object.entries(profiles).map(([id, profile]) => <div className="billing-list-row" key={id}><strong>{String(profile.productName || id)}</strong><span>{profile.lastVerifiedAt ? "Con historial verificado" : "Sin historial verificado"}</span></div>)}</div>}{section === 'Incidencias' && <IncidentsWorkspace uid={user?.uid || ''} orders={orders} notify={setNotice}/>}{section === 'Gastos y materiales' && <div className="billing-columns"><form className="billing-panel" onSubmit={e => void saveExpense(e)}><h2>Registrar compra o gasto</h2><label className="billing-field">Concepto<input required value={expense.concept} onChange={e => setExpense({ ...expense, concept: e.target.value })}/></label><label className="billing-field">Categoría<select value={expense.category} onChange={e => setExpense({ ...expense, category: e.target.value })}>{['Compra de filamento', 'Otros materiales', 'Consumibles', 'Gastos operativos', 'Costo directo de pedido', 'Otros'].map(x => <option key={x}>{x}</option>)}</select></label><label className="billing-field">Importe<input required type="number" min="0.01" step="0.01" value={expense.amount} onChange={e => setExpense({ ...expense, amount: e.target.value })}/></label><label className="billing-field">Quién pagó<select value={expense.paidBy} onChange={e => setExpense({ ...expense, paidBy: e.target.value })}>{['NINNDIR', 'Manchas', 'Fondo común'].map(x => <option key={x}>{x}</option>)}</select></label><button className="billing-primary">Guardar gasto</button><p className="billing-muted">La compra de materiales registra salida de efectivo; el costo utilizado se asigna en cada pedido para evitar duplicarlo.</p></form><div className="billing-panel"><h2>Registros</h2>{expenses.map(x => <div className="billing-list-row" key={x.id}><div><strong>{String(x.concept)}</strong><small>{String(x.category)} · {String(x.paidBy)}</small></div><b>{money(Number(x.amount))}</b></div>)}</div></div>}
 {section === 'Finanzas y socios' && <div className="billing-columns"><form className="billing-panel" onSubmit={e => void saveMovement(e)}><h2>Registrar movimiento real</h2><label className="billing-field">Movimiento<select value={movement.type} onChange={e => setMovement({ ...movement, type: e.target.value })}>{['Pago de ganancia', 'Reembolso de costo', 'Aportación al fondo común', 'Retiro del fondo común'].map(x => <option key={x}>{x}</option>)}</select></label><label className="billing-field">Socio / fondo<select value={movement.partner} onChange={e => setMovement({ ...movement, partner: e.target.value })}>{['NINNDIR', 'Manchas', 'Fondo común'].map(x => <option key={x}>{x}</option>)}</select></label><label className="billing-field">Importe<input required type="number" min="0.01" step="0.01" value={movement.amount} onChange={e => setMovement({ ...movement, amount: e.target.value })}/></label><label className="billing-field">Concepto<input value={movement.concept} onChange={e => setMovement({ ...movement, concept: e.target.value })}/></label><button className="billing-primary">Guardar movimiento</button></form><div className="billing-panel"><h2>Movimientos registrados</h2>{moves.map(m => <div className="billing-list-row" key={m.id}><div><strong>{String(m.type)} · {String(m.partner)}</strong><small>{String(m.date)} · {String(m.concept || '')}</small></div><b>{money(Number(m.amount))}</b></div>)}</div></div>}
 {section === 'Reportes' && <div className="billing-panel"><div className="billing-inline"><h2>Resumen contable de pedidos</h2><button className="billing-primary" onClick={exportCsv}>Exportar pedidos a CSV</button></div><div className="billing-cards"><article className="billing-card"><span>Ventas registradas</span><strong>{money(sales)}</strong></article><article className="billing-card"><span>Cobros registrados</span><strong>{money(received)}</strong></article><article className="billing-card"><span>Ganancia de pedidos</span><strong>{money(profit)}</strong></article><article className="billing-card"><span>Saldo por cobrar</span><strong>{money(pending)}</strong></article></div><OrderList orders={orders} onPay={registerPayment} payAmount={payAmount} setPayAmount={setPayAmount}/></div>}
 {section === 'Cotizador IT' && <div className="billing-columns"><div className="billing-panel"><h2>Servicios IT (línea separada)</h2><div className="billing-actions">{itPackages.map(pack => <button className="billing-secondary" key={pack.id} onClick={() => addITPackage(pack)}>{String(pack.name)}</button>)}</div><div className="billing-service-grid">{itServices.filter(s => s.active !== false).map(s => <button className="billing-service" key={s.id} onClick={() => void addIT(s)}><strong>{String(s.name)}</strong><small>{String(s.category || 'Servicio')}</small><b>{s.requiresQuote ? 'Cotizar' : `${s.from ? 'Desde ' : ''}${money(Number(s.price || 0))}`}</b></button>)}</div></div><div className="billing-panel"><h2>Cotización IT</h2><label className="billing-field">Cliente<input value={itClient} onChange={e => setItClient(e.target.value)}/></label>{itCart.map((x, i) => <div className="billing-list-row" key={`${x.name}-${i}`}><strong>{x.name}</strong><input aria-label="Cantidad" type="number" min="1" value={x.qty} onChange={e => setItCart(itCart.map((y, j) => j === i ? { ...y, qty: Number(e.target.value) } : y))}/><input aria-label="Precio" type="number" value={x.price} onChange={e => setItCart(itCart.map((y, j) => j === i ? { ...y, price: Number(e.target.value) } : y))}/><button onClick={() => setItCart(itCart.filter((_, j) => j !== i))}>×</button></div>)}<label className="billing-field">Descuento MXN<input type="number" value={itDiscount} onChange={e => setItDiscount(Number(e.target.value))}/></label><strong>Total {money(Math.max(0, itCart.reduce((s, x) => s + x.price * x.qty, 0) - itDiscount))}</strong><div className="billing-actions"><button className="billing-primary" onClick={() => void saveItQuote()}>Guardar cotización IT</button><button className="billing-secondary" onClick={() => window.print()}>Imprimir / PDF</button></div></div></div>}
 {section === 'Catálogo IT' && <div className="billing-panel"><div className="billing-inline"><h2>Catálogo independiente editable</h2><button className="billing-primary" onClick={() => void addService()}>Agregar servicio</button></div>{itServices.map(s => <ITService key={s.id} service={s} onSaved={() => void refresh()}/>)}</div>}
 </>}</section><footer className="billing-footer">ZENT Billing · Datos financieros privados · Tienda en modo solo lectura</footer></main>;
}
function OrderList({ orders, onPay, payAmount, setPayAmount }: {
    orders: Row[];
    onPay: (o: Row) => void;
    payAmount: string;
    setPayAmount: (s: string) => void;
}) { return <div className="billing-list">{orders.length === 0 ? <p className="billing-muted">Aún no hay pedidos registrados.</p> : orders.map(o => <article className="billing-order" key={o.id}><div className="billing-order-head"><div><strong>{String(o.client || 'Cliente')}</strong><small>Folio {o.id} · {String(o.createdOn || '')} · {String(o.status || 'Cotización')}</small></div><b>{money(Number(o.total || 0))}</b></div><div className="billing-order-meta"><span>Cobrado {money(Number(o.paid || 0))}</span><span>Saldo {money(Math.max(0, Number(o.total || 0) - Number(o.paid || 0)))}</span><span>{String(o.paymentStatus || 'Pendiente')}</span></div>{Number(o.total || 0) > Number(o.paid || 0) && <div className="billing-inline"><input aria-label="Importe cobrado" placeholder="Importe de cobro" type="number" min="0.01" value={payAmount} onChange={e => setPayAmount(e.target.value)}/><button className="billing-secondary" onClick={() => onPay(o)}>Registrar cobro</button></div>}</article>)}</div>; }
function ITService({ service, onSaved }: {
    service: Row;
    onSaved: () => void;
}) { const [name, setName] = useState(String(service.name || '')), [price, setPrice] = useState(String(service.price || 0)), [category, setCategory] = useState(String(service.category || 'Mantenimiento')); return <div className="billing-list-row"><input aria-label="Nombre del servicio" value={name} onChange={e => setName(e.target.value)}/><input aria-label="Categoría" value={category} onChange={e => setCategory(e.target.value)}/><input aria-label="Precio" type="number" value={price} onChange={e => setPrice(e.target.value)}/><button className="billing-secondary" onClick={() => void saveBilling('billingItServices', { name, price: Number(price), category, active: true }, service.id).then(onSaved)}>Guardar</button></div>; }
