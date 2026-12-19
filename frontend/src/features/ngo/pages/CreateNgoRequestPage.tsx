import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { useStaffQuery, type StockRow } from '@/features/operations/operations-api';
import { PortalHero, usePortalReveal } from '@/features/operations/OperationsParts';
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
  const revealRef = usePortalReveal([]);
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
    <div ref={revealRef} className="mx-auto max-w-3xl space-y-6">
      <PortalHero
        title="Request winter clothing"
        description="Select the verified garment categories and quantities your community needs. Campus administrators review and reserve stock atomically."
        actions={
          <Link to="/ngo/requests">
            <Button variant="secondary" size="sm">
              <ArrowLeft size={14} aria-hidden="true" /> Back to requests
            </Button>
          </Link>
        }
      />

      <form onSubmit={handleSubmit} className="portal-card space-y-6" data-reveal>
        {(validationError || createMutation.isError) && (
          <div className="portal-error" role="alert">
            {validationError ??
              (createMutation.error instanceof Error
                ? createMutation.error.message
                : 'Failed to create stock request')}
          </div>
        )}

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <label className="text-sm font-semibold text-[#214b43]">Requested clothing items</label>
              <p className="text-xs text-[#59716f]">Live verified counts appear next to each category.</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleAddRow}
              disabled={items.length >= CLOTHING_CATEGORIES.length}
            >
              <Plus size={14} aria-hidden="true" /> Add category
            </Button>
          </div>

          <div className="space-y-2.5">
            {items.map((row, index) => {
              const avail = available.get(row.category);
              const qtyNum = Number(row.quantity);
              const exceedsStock = avail !== undefined && qtyNum > avail;
              return (
                <div key={index} className="portal-card-subtle space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      aria-label={'Clothing category for item ' + (index + 1)}
                      value={row.category}
                      onChange={(e) => handleRowChange(index, 'category', e.target.value)}
                      className="portal-field min-w-0 flex-1 basis-52 bg-white"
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
                      className="portal-field w-28 bg-white font-mono"
                    />

                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(index)}
                        aria-label="Remove item"
                        className="rounded-lg p-2 text-[#59716f] hover:bg-[#f9eceb] hover:text-[#8e2e2b]"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                  {exceedsStock && (
                    <p className="text-xs font-medium text-[#92533d]">
                      Currently {avail} verified in stock. Partial approval may apply.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#dce6e8] bg-[#f4f8f9] px-4 py-3 text-sm font-medium text-[#214b43]">
          <input
            type="checkbox"
            checked={urgent}
            onChange={(e) => setUrgent(e.target.checked)}
            className="h-4 w-4 accent-[#92533d]"
          />
          <span>Mark as urgent distribution need</span>
        </label>

        <div>
          <label htmlFor="ngo-request-notes" className="block text-sm font-semibold text-[#214b43]">
            Distribution notes <span className="font-normal text-[#59716f]">(optional)</span>
          </label>
          <textarea
            id="ngo-request-notes"
            rows={3}
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Distribution area, beneficiary count, or preferred timing..."
            className="portal-field mt-1.5 bg-white"
          />
        </div>

        <div className="flex flex-wrap justify-end gap-2.5 border-t border-[#ebf2f3] pt-4">
          <Link to="/ngo/requests">
            <Button type="button" variant="secondary">Cancel</Button>
          </Link>
          <Button type="submit" variant="pine" disabled={createMutation.isPending}>
            {createMutation.isPending ? 'Submitting...' : 'Submit request'}
          </Button>
        </div>
      </form>
    </div>
  );
}
