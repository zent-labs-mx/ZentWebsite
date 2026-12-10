import { addDoc, collection, doc, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, startAfter, where, writeBatch, type DocumentData, type QueryDocumentSnapshot } from 'firebase/firestore';
import { firestoreDb } from './firebase';
import { ORIGINAL_IT_CATALOG, ORIGINAL_IT_PACKAGES } from '../data/billingItCatalog';
function db() {
    if (!firestoreDb)
        throw new Error('Firebase no está configurado.');
    return firestoreDb;
}
export async function listBilling(name: string) {
    const snap = await getDocs(query(collection(db(), name)));
    return snap.docs.map(d => ({ id: d.id, ...d.data() })) as (DocumentData & {
        id: string;
    })[];
}
export async function listOrderAudit(orderId: string) {
    const snap = await getDocs(query(collection(db(), 'billingAuditLogs'), where('entityId', '==', orderId), limit(100)));
    return snap.docs.map(d => ({ id: d.id, ...d.data() })) as (DocumentData & {
        id: string;
    })[];
}
export async function saveBilling(name: string, data: Record<string, unknown>, id?: string) {
    const store = db();
    if (id) {
        await setDoc(doc(store, name, id), { ...data, updatedAt: serverTimestamp() }, { merge: true });
        return id;
    }
    const ref = await addDoc(collection(store, name), { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    return ref.id;
}
export async function getBillingDoc(name: string, id: string) { const snap = await getDoc(doc(db(), name, id)); return snap.exists() ? snap.data() : null; }
export function normalizeProductSearch(value: string) { return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-MX').replace(/[^a-z0-9]+/g, ' ').trim(); }
export async function searchStoreProducts(value: string, cursor?: QueryDocumentSnapshot<DocumentData> | null) {
    const term = normalizeProductSearch(value);
    if (term.length < 2)
        return { products: [], cursor: null as QueryDocumentSnapshot<DocumentData> | null, hasMore: false };
    const constraints = [where('status', '==', 'published'), where('searchPrefixes', 'array-contains', term), orderBy('updatedAt', 'desc'), ...(cursor ? [startAfter(cursor)] : []), limit(20)];
    const snap = await getDocs(query(collection(db(), 'products'), ...constraints));
    return { products: snap.docs.map(d => ({ id: d.id, ...d.data() })), cursor: snap.docs.at(-1) ?? null, hasMore: snap.size === 20 };
}
export async function savePrintRun(productId: string, data: Record<string, unknown>, uid: string) {
    const store = db();
    const run = doc(collection(store, 'billingPrintRuns'));
    const batch = writeBatch(store);
    batch.set(run, { ...data, productId, createdAt: serverTimestamp(), createdBy: uid });
    batch.set(doc(store, 'billingPrintProfiles', productId), { productName: data.productName ?? null, lastVerifiedRunId: run.id, lastVerifiedAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: uid }, { merge: true });
    await batch.commit();
    return run.id;
}
export async function recordOrderPayment(orderId: string, amount: number, uid: string) {
    const store = db(), orderRef = doc(store, 'billingOrders', orderId), paymentRef = doc(collection(store, 'billingPayments')), auditRef = doc(collection(store, 'billingAuditLogs'));
    await runTransaction(store, async (tx) => {
        const snapshot = await tx.get(orderRef);
        if (!snapshot.exists())
            throw new Error('El pedido ya no existe.');
        const order = snapshot.data(), paid = Number(order.paid || 0), total = Number(order.total || 0);
        if (!Number.isFinite(amount) || amount <= 0 || amount > total - paid)
            throw new Error('El cobro debe ser mayor que cero y no exceder el saldo del pedido.');
        const newPaid = paid + amount;
        const paymentStatus = newPaid >= total ? 'Pagado' : 'Pago parcial';
        tx.set(paymentRef, { orderId, amount, kind: 'Cobro', method: 'Transferencia', paidAt: new Date().toISOString(), createdAt: serverTimestamp(), createdBy: uid });
        tx.update(orderRef, { paid: newPaid, paymentStatus, updatedAt: serverTimestamp() });
        tx.set(auditRef, { entity: 'billingOrders', entityId: orderId, folio: order.folio ?? orderId, changes: [{ field: 'paid', before: paid, after: newPaid }, { field: 'paymentStatus', before: order.paymentStatus ?? 'Pendiente de cobro', after: paymentStatus }], changedAt: serverTimestamp(), changedBy: uid });
    });
    return paymentRef.id;
}
export async function seedOriginalITCatalog() {
    const store = db(), batch = writeBatch(store);
    for (const item of ORIGINAL_IT_CATALOG) {
        const { id, ...data } = item;
        batch.set(doc(store, 'billingItServices', id), { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true });
    }
    for (const item of ORIGINAL_IT_PACKAGES) {
        batch.set(doc(store, 'billingItPackages', item.id), { ...item, active: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true });
    }
    await batch.commit();
}
export const PRINT_DEFAULTS = { filament: 350, electricRate: 2, wastePercent: 0, machineCost: 0, otherProduction: 0, friendMult: 3.2328106, regularMult: 5.4308806, premiumMult: 8.4716526, reservePercent: 20, ninndirPercent: 40, manchasPercent: 40 };
export function calculateProfitShares(profit: number, reservePercent = 20, ninndirPercent = 40, manchasPercent = 40) {
    const positiveProfit = Math.max(0, profit), reserve = positiveProfit * Math.max(0, Math.min(100, reservePercent)) / 100, partnerTotal = Math.max(0, ninndirPercent) + Math.max(0, manchasPercent), remainder = positiveProfit - reserve;
    return { fund: reserve, ninndir: partnerTotal ? remainder * Math.max(0, ninndirPercent) / partnerTotal : 0, manchas: partnerTotal ? remainder * Math.max(0, manchasPercent) / partnerTotal : 0 };
}
export type PrintInput = typeof PRINT_DEFAULTS & {
    grams: number;
    hours: number;
    minutes: number;
    quantity: number;
    extraCharge: number;
    extraCost: number;
    deliveryCharge: number;
    travelCost: number;
    otherCost: number;
    overrides: Partial<Record<'friend' | 'regular' | 'premium', number>>;
};
export function calculatePrint(x: PrintInput) {
    const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
    const hours = Math.max(0, x.hours) + Math.max(0, x.minutes) / 60, qty = Math.max(1, Math.floor(x.quantity || 1));
    const filamentEach = x.filament * Math.max(0, x.grams) / 1000, wasteEach = filamentEach * x.wastePercent / 100, electricEach = hours * x.electricRate, machineEach = hours * x.machineCost;
    const productionEach = filamentEach + wasteEach + electricEach + machineEach + x.otherProduction, production = productionEach * qty;
    const costs = production + x.extraCost + x.otherCost + x.travelCost, extraRevenue = x.extraCharge + x.deliveryCharge;
    const pricingEach = Math.max(0, (production + x.extraCost + x.otherCost + x.travelCost - extraRevenue) / qty);
    const prices = { friend: x.overrides.friend ?? round(pricingEach * x.friendMult), regular: x.overrides.regular ?? round(pricingEach * x.regularMult), premium: x.overrides.premium ?? round(pricingEach * x.premiumMult) };
    return { qty, hours, filamentEach, wasteEach, electricEach, machineEach, productionEach, production, costs, extraRevenue, prices, profit: (price: number) => price * qty + extraRevenue - costs, distribution: (price: number) => { const profit = price * qty + extraRevenue - costs; return { profit, ...calculateProfitShares(profit, x.reservePercent, x.ninndirPercent, x.manchasPercent) }; } };
}
export async function saveSale(data: Record<string, unknown>, uid: string, orderId?: string, initialPayment = 0) {
    const store = db();
    const counterRef = doc(store, 'billingCounters', 'sales');
    const orderRef = orderId ? doc(store, 'billingOrders', orderId) : doc(collection(store, 'billingOrders'));
    const paymentRef = initialPayment > 0 ? doc(collection(store, 'billingPayments')) : null;
    const auditRef = orderId ? doc(collection(store, 'billingAuditLogs')) : null;
    let folio = '';
    await runTransaction(store, async (tx) => {
        const counter = orderId ? null : await tx.get(counterRef);
        const oldSnapshot = orderId ? await tx.get(orderRef) : null;
        if (orderId && !oldSnapshot?.exists())
            throw new Error('El pedido ya no existe.');
        if (counter) {
            const next = Number(counter.data()?.lastNumber || 0) + 1;
            folio = `ZP-${new Date().getFullYear()}-${String(next).padStart(5, '0')}`;
            tx.set(counterRef, { lastNumber: next, updatedAt: serverTimestamp() }, { merge: true });
        }
        const oldData = oldSnapshot?.data() ?? {};
        const paidShares = oldData.paidShares ?? { fund: 0, ninndir: 0, manchas: 0 };
        if (orderId && ['fund', 'ninndir', 'manchas'].some(key => Number(paidShares[key] || 0) > Number((data.shares as Record<string, number>)?.[key] || 0)))
            throw new Error('El reparto calculado quedaría por debajo de pagos ya realizados. Registra primero un ajuste explícito.');
        const settled = ['fund', 'ninndir', 'manchas'].every(key => Number((data.shares as Record<string, number>)?.[key] || 0) <= 0 || Number(paidShares[key] || 0) >= Number((data.shares as Record<string, number>)?.[key] || 0));
        const hasDistribution = ['fund', 'ninndir', 'manchas'].some(key => Number((data.shares as Record<string, number>)?.[key] || 0) > 0);
        const nextData: Record<string, unknown> = { ...data, payoutStatus: !hasDistribution ? 'Calculado' : settled ? 'Liquidado' : 'Pendiente de liquidar', paidShares, ...(orderId ? { ...(typeof oldData.folio === 'string' ? { folio: oldData.folio } : {}), paid: Number(oldData.paid || 0) } : { folio, paid: initialPayment }), updatedAt: serverTimestamp(), ...(orderId ? {} : { createdAt: serverTimestamp(), createdBy: uid }) };
        if (orderId) {
            const watched = ['client', 'createdOn', 'lines', 'productionCost', 'additionalRevenue', 'additionalCost', 'discount', 'total', 'profit', 'shares', 'manualShares', 'costFundedBy', 'paymentStatus', 'deliveryStatus', 'payoutStatus', 'notes'];
            const changes = watched.filter(field => JSON.stringify(oldData[field] ?? null) !== JSON.stringify(nextData[field] ?? null)).map(field => ({ field, before: oldData[field] ?? null, after: nextData[field] ?? null }));
            if (changes.length && auditRef)
                tx.set(auditRef, { entity: 'billingOrders', entityId: orderId, folio: oldData.folio ?? orderId, changes, changedAt: serverTimestamp(), changedBy: uid });
        }
        tx.set(orderRef, nextData, { merge: true });
        if (paymentRef)
            tx.set(paymentRef, { orderId: orderRef.id, amount: initialPayment, kind: 'Cobro inicial', method: 'Otro', paidAt: new Date().toISOString(), createdAt: serverTimestamp(), createdBy: uid });
    });
    return { id: orderRef.id, folio };
}
export async function saveBusinessExpense(data: Record<string, unknown>, uid: string) {
    const store = db(), batch = writeBatch(store), expenseRef = doc(collection(store, 'billingExpenses'));
    batch.set(expenseRef, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), createdBy: uid });
    if (data.paidBy === 'Fondo común')
        batch.set(doc(collection(store, 'billingFundMovements')), { direction: 'out', type: data.category, amount: Number(data.amount), description: data.concept, expenseId: expenseRef.id, orderId: data.orderId ?? null, date: data.date, notes: data.notes ?? '', createdAt: serverTimestamp(), createdBy: uid });
    await batch.commit();
    return expenseRef.id;
}
export async function saveFundMovement(data: Record<string, unknown>, uid: string) {
    const store = db(), movementRef = doc(collection(store, 'billingFundMovements'));
    await setDoc(movementRef, { ...data, amount: Number(data.amount), createdAt: serverTimestamp(), createdBy: uid });
    return movementRef.id;
}
export async function savePartnerMovement(data: Record<string, unknown>, uid: string) {
    const store = db(), batch = writeBatch(store), movementRef = doc(collection(store, 'billingPartnerMovements'));
    batch.set(movementRef, { ...data, amount: Number(data.amount), createdAt: serverTimestamp(), createdBy: uid });
    if (data.partner === 'Fondo común')
        batch.set(doc(collection(store, 'billingFundMovements')), { direction: data.type === 'Retiro del fondo común' ? 'out' : 'in', type: data.type, amount: Number(data.amount), description: data.concept ?? '', date: data.date ?? new Date().toISOString().slice(0, 10), relatedMovementId: movementRef.id, createdAt: serverTimestamp(), createdBy: uid });
    await batch.commit();
    return movementRef.id;
}
export async function recordPartnerPayout(orderId: string, partner: 'fund' | 'ninndir' | 'manchas', amount: number, uid: string) {
    const store = db(), orderRef = doc(store, 'billingOrders', orderId), movementRef = doc(collection(store, 'billingPartnerMovements'));
    const fundRef = partner === 'fund' ? doc(collection(store, 'billingFundMovements')) : null;
    const auditRef = doc(collection(store, 'billingAuditLogs'));
    await runTransaction(store, async (tx) => {
        const snapshot = await tx.get(orderRef);
        if (!snapshot.exists())
            throw new Error('El pedido no existe.');
        const order = snapshot.data(), generated = Number(order.shares?.[partner] || 0), paidShares = { fund: Number(order.paidShares?.fund || 0), ninndir: Number(order.paidShares?.ninndir || 0), manchas: Number(order.paidShares?.manchas || 0) };
        if (!Number.isFinite(amount) || amount <= 0 || amount > generated - paidShares[partner])
            throw new Error('El pago debe ser mayor que cero y no exceder la participación pendiente.');
        paidShares[partner] += amount;
        const allSettled = (['fund', 'ninndir', 'manchas'] as const).every(key => Number(order.shares?.[key] || 0) <= 0 || paidShares[key] >= Number(order.shares[key]));
        const payoutStatus = allSettled ? 'Liquidado' : 'Pendiente de liquidar';
        tx.set(movementRef, { orderId, folio: order.folio ?? orderId, type: partner === 'fund' ? 'Participación de ganancias recibida' : 'Pago de ganancia', partner: partner === 'fund' ? 'Fondo común' : partner === 'ninndir' ? 'NINNDIR' : 'Manchas', amount, date: new Date().toISOString().slice(0, 10), createdAt: serverTimestamp(), createdBy: uid });
        if (fundRef)
            tx.set(fundRef, { direction: 'in', type: 'Participación de ganancias recibida', amount, description: `Pedido ${String(order.folio ?? orderId)}`, orderId, date: new Date().toISOString().slice(0, 10), createdAt: serverTimestamp(), createdBy: uid });
        tx.update(orderRef, { paidShares, payoutStatus, updatedAt: serverTimestamp() });
        tx.set(auditRef, { entity: 'billingOrders', entityId: orderId, folio: order.folio ?? orderId, changes: [{ field: `paidShares.${partner}`, before: paidShares[partner] - amount, after: paidShares[partner] }, { field: 'payoutStatus', before: order.payoutStatus ?? 'Pendiente de liquidar', after: payoutStatus }], changedAt: serverTimestamp(), changedBy: uid });
    });
}
export async function saveIncident(data: Record<string, unknown>, uid: string) {
    const store = db(), batch = writeBatch(store), incidentRef = doc(collection(store, 'billingIncidents'));
    batch.set(incidentRef, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), createdBy: uid });
    if (data.paidBy === 'Fondo común' && Number(data.productionCost || 0) + Number(data.additionalCost || 0) > 0)
        batch.set(doc(collection(store, 'billingFundMovements')), { direction: 'out', type: 'Incidencia', amount: Number(data.productionCost || 0) + Number(data.additionalCost || 0), description: `${String(data.type || 'Incidencia')}: ${String(data.description || '')}`, incidentId: incidentRef.id, orderId: data.orderId, date: data.date, notes: data.notes ?? '', createdAt: serverTimestamp(), createdBy: uid });
    await batch.commit();
    return incidentRef.id;
}
