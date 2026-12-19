import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { useStaffQuery, type StockRow } from '@/features/operations/operations-api';
import { PortalHero } from '@/features/operations/OperationsParts';
import { Button } from '@/components/ui/Button';
import { useCreateNgoRequest } from '../hooks/useNgoRequests';
import { createNgoRequestSchema } from '../schemas/ngo-request.schema';
import { CLOTHING_CATEGORIES } from '../types/ngo-request.types';

type ClothingCategory = (typeof CLOTHING_CATEGORIES)[number];

interface ItemRow {
  category: string;
  quantity: string;
}

export function CreateNgoRequestPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const createMutation = useCreateNgoRequest();
  const inventory = useStaffQuery<Pick<StockRow, 'category' | 'available'>[]>('/ngos/inventory');
  const available = new Map(
    inventory.data?.map((row) => [
      row.category === 'jackets' ? 'WINTER_JACKETS' : row.category.toUpperCase(),
      row.available,
    ]),
  );

  const requestedCategory = params.get('category')?.toUpperCase();
  const initialCategory: ClothingCategory = CLOTHING_CATEGORIES.includes(requestedCategory as ClothingCategory)
    ? (requestedCategory as ClothingCategory)
    : CLOTHING_CATEGORIES[0];

  const [items, setItems] = useState<ItemRow[]>([{ category: initialCategory, quantity: '5' }]);
  const [urgent, setUrgent] = useState(false);
  const [notes, setNotes] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleAddRow = () => {
    const used = new Set(items.map((i) => i.category));
    const nextCategory = CLOTHING_CATEGORIES.find((c) => !used.has(c)) ?? CLOTHING_CATEGORIES[0];
    setItems((prev) => [...prev, { category: nextCategory, quantity: '1' }]);
  };

  const handleRemoveRow = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleRowChange = (index: number, field: keyof ItemRow, value: string) => {
    setItems((prev) => prev.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const parsed = createNgoRequestSchema.safeParse({
      requestedItems: items.map((row) => ({
        category: row.category,
        quantity: Number(row.quantity),
      })),
      urgent,
      notes: notes.trim() ? notes.trim() : undefined,
    });

    if (!parsed.success) {
      setValidationError(parsed.error.issues[0]?.message ?? 'Invalid input');
      return;
    }

    try {
      const created = await createMutation.mutateAsync(parsed.data);
      navigate(`/ngo/requests/${created.requestId}`);
    } catch {
      // Handled by createMutation.error
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PortalHero
        eyebrow="STOCK ALLOCATION REQUEST"
        title="Request winter"
        accent="clothing."
        description="Choose the verified garment categories and quantities your community needs. Campus administrators review and reserve stock atomically."
        actions={
          <Link to="/ngo/requests">
            <Button variant="secondary" size="sm">
              <ArrowLeft size={14} aria-hidden="true" /> Back to requests
            </Button>
          </Link>
        }
      />

      <form onSubmit={handleSubmit} className="portal-card space-y-6">
        {(validationError || createMutation.isError) && (
          <div className="rounded-xl border border-[#e5c2c3] bg-[#fceeee] px-4 py-3 text-sm font-medium text-[#8d2327]" role="alert">
            {validationError ??
              (createMutation.error instanceof Error
                ? createMutation.error.message
                : 'Failed to create stock request')}
          </div>
        )}

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <label className="text-sm font-semibold text-[#1b423a]">Requested clothing items</label>
              <p className="text-xs text-[#5d7670]">Live verified quantities appear next to each category.</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleAddRow}
              disabled={items.length >= CLOTHING_CATEGORIES.length}
            >
              <Plus size={15} aria-hidden="true" /> Add category
            </Button>
          </div>

          <div className="space-y-3">
            {items.map((row, index) => {
              const avail = available.get(row.category);
              const qtyNum = Number(row.quantity);
              const exceedsStock = avail !== undefined && qtyNum > avail;
              return (
                <div
                  key={index}
                  className="space-y-2 rounded-xl border border-[#dce8e9] bg-[#f7fbfb] p-3.5"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      aria-label={'Clothing category for item ' + (index + 1)}
                      value={row.category}
                      onChange={(e) => handleRowChange(index, 'category', e.target.value)}
                      className="min-w-0 flex-1 basis-52 rounded-lg border border-[#cde0de] bg-white px-3 py-2 text-sm text-[#1b423a] focus:border-[#245245] focus:outline-none"
                    >
                      {CLOTHING_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat.replace(/_/g, ' ')}
                          {available.has(cat) ? ` · ${available.get(cat)} available` : ''}
                        </option>
                      ))}
                    </select>

                    <input
                      aria-label={'Quantity for item ' + (index + 1)}
                      type="number"
                      min={1}
                      step={1}
                      value={row.quantity}
                      onChange={(e) => handleRowChange(index, 'quantity', e.target.value)}
                      placeholder="Qty"
                      className="w-28 rounded-lg border border-[#cde0de] bg-white px-3 py-2 font-mono text-sm text-[#1b423a] focus:border-[#245245] focus:outline-none"
                    />

                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(index)}
                        aria-label="Remove item"
                        className="rounded-lg p-2 text-[#5d7670] hover:bg-[#fceeee] hover:text-[#9b2226]"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                  {exceedsStock && (
                    <p className="text-xs font-medium text-[#9b6a1f]">
                      Currently {avail} verified in stock — request may require partial approval or wait for upcoming collections.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#e3eeef] bg-[#f8fbfb] px-4 py-3 text-sm font-medium text-[#1b423a]">
          <input
            type="checkbox"
            checked={urgent}
            onChange={(e) => setUrgent(e.target.checked)}
            className="h-4 w-4 rounded border-[#cde0de] accent-[#a4654c]"
          />
          <span>Flag as urgent distribution need (highlights request on the admin command desk)</span>
        </label>

        <div>
          <label htmlFor="ngo-request-notes" className="block text-sm font-semibold text-[#1b423a]">
            Distribution notes <span className="font-normal text-[#5d7670]">(optional)</span>
          </label>
          <textarea
            id="ngo-request-notes"
            rows={3}
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Distribution location, beneficiary group, or preferred delivery timing…"
            className="portal-field mt-1.5 bg-white"
          />
        </div>

        <div className="flex flex-wrap justify-end gap-3 border-t border-[#e3eeef] pt-4">
          <Link to="/ngo/requests">
            <Button type="button" variant="secondary">
              Cancel
            </Button>
          </Link>
          <Button type="submit" variant="pine" disabled={createMutation.isPending}>
            {createMutation.isPending ? 'Submitting request…' : 'Submit stock request'}
          </Button>
        </div>
      </form>
    </div>
  );
}
