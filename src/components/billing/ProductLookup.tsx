import { useEffect, useState } from 'react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { searchStoreProducts } from '../../services/billing';
type Product = DocumentData & {
    id: string;
};
export function ProductLookup({ onSelect, placeholder = 'Buscar producto publicado' }: {
    onSelect: (product: Product) => void;
    placeholder?: string;
}) {
    const [text, setText] = useState('');
    const [items, setItems] = useState<Product[]>([]);
    const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
    const [more, setMore] = useState(false);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        const value = text.trim();
        if (value.length < 2) {
            setItems([]);
            setMore(false);
            setCursor(null);
            return;
        }
        let active = true;
        const timer = window.setTimeout(async () => {
            setBusy(true);
            try {
                const result = await searchStoreProducts(value);
                if (active) {
                    setItems(result.products as Product[]);
                    setCursor(result.cursor);
                    setMore(result.hasMore);
                }
            }
            catch {
                if (active)
                    setItems([]);
            }
            finally {
                if (active)
                    setBusy(false);
            }
        }, 300);
        return () => { active = false; window.clearTimeout(timer); };
    }, [text]);
    async function loadMore() {
        if (!cursor || !more)
            return;
        const result = await searchStoreProducts(text, cursor);
        setItems(current => [...current, ...result.products as Product[]]);
        setCursor(result.cursor);
        setMore(result.hasMore);
    }
    return <div className="billing-product-lookup"><label className="billing-field">{placeholder}<input value={text} onChange={e => setText(e.target.value)} placeholder="Escribe al menos 2 caracteres" autoComplete="off"/><small>{busy ? 'Buscando…' : text.length < 2 ? 'Busca por nombre o SKU; se muestran hasta 20 resultados por página.' : ''}</small></label>{items.length > 0 && <div className="billing-autocomplete">{items.map(product => <button type="button" key={product.id} onClick={() => { onSelect(product); setText(''); setItems([]); }}><strong>{String(product.name || 'Producto')}</strong><span>{product.sku ? `${String(product.sku)} · ` : ''}{product.price == null ? 'Cotizar' : `$${Number(product.price).toFixed(2)}`}</span></button>)}{more && <button type="button" onClick={() => void loadMore()}>Ver más resultados</button>}</div>}</div>;
}
