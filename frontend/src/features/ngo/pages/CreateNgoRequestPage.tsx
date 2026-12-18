import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { useStaffQuery, type StockRow } from '@/features/operations/operations-api';
import { Button } from '@/components/ui/Button';
import { useCreateNgoRequest } from '../hooks/useNgoRequests';
import { createNgoRequestSchema } from '../schemas/ngo-request.schema';
import { CLOTHING_CATEGORIES } from '../types/ngo-request.types';

interface ItemRow {
  category: string;
  quantity: string;
}

export function CreateNgoRequestPage() {
  const navigate = useNavigate();
  const createMutation = useCreateNgoRequest();
  const inventory = useStaffQuery<Pick<StockRow, 'category' | 'available'>[]>('/ngos/inventory');
  const available = new Map(inventory.data?.map((row) => [row.category === 'jackets' ? 'WINTER_JACKETS' : row.category.toUpperCase(), row.available]));

  const [items, setItems] = useState<ItemRow[]>([
    { category: CLOTHING_CATEGORIES[0], quantity: '10' },
  ]);
  const [urgent, setUrgent] = useState(false);
  const [notes, setNotes] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleAddRow = () => {
    const used = new Set(items.map((i) => i.category));
    const nextCategory =
      CLOTHING_CATEGORIES.find((c) => !used.has(c)) ?? CLOTHING_CATEGORIES[0];
    setItems((prev) => [...prev, { category: nextCategory, quantity: '1' }]);
  };

  const handleRemoveRow = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleRowChange = (index: number, field: keyof ItemRow, value: string) => {
    setItems((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row))
    );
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
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="portal-title">Create Stock Request</h1>
          <p className="mt-1 text-sm text-pine-body">
            Request verified winter clothing inventory for your NGO.
          </p>
        </div>
        <Link to="/ngo/requests">
          <Button variant="ghost" size="sm">
            Back to Requests
          </Button>
        </Link>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-xl border border-frost bg-surface p-6 shadow-frost"
      >
        {(validationError || createMutation.isError) && (
          <div className="rounded-lg border border-berry/20 bg-berry-soft p-3 text-sm text-berry">
            {validationError ??
              (createMutation.error instanceof Error
                ? createMutation.error.message
                : 'Failed to create stock request')}
          </div>
        )}

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-sm font-semibold text-pine">
              Requested Clothing Items
            </label>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleAddRow}
              disabled={items.length >= CLOTHING_CATEGORIES.length}
            >
              <Plus className="mr-1 h-4 w-4" />
              Add Item
            </Button>
          </div>

          <div className="space-y-3">
            {items.map((row, index) => (
              <div
                key={index}
                className="flex flex-wrap items-center gap-3 rounded-lg border border-frost bg-snow p-3"
              >
                <select
                  aria-label={'Clothing category for item ' + (index + 1)}
                  value={row.category}
                  onChange={(e) => handleRowChange(index, 'category', e.target.value)}
                  className="min-w-0 flex-1 basis-44 rounded-lg border border-frost bg-surface px-3 py-2 text-sm text-pine focus:border-pine focus:outline-none"
                >
                  {CLOTHING_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat.replace(/_/g, ' ')}{available.has(cat) ? ' · ' + available.get(cat) + ' available' : ''}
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
                  className="w-28 rounded-lg border border-frost bg-surface px-3 py-2 text-sm text-pine focus:border-pine focus:outline-none"
                />

                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveRow(index)}
                    aria-label="Remove item"
                    className="rounded-lg p-2 text-frost-muted hover:bg-berry-soft hover:text-berry"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-pine-body">
          <input
            type="checkbox"
            checked={urgent}
            onChange={(e) => setUrgent(e.target.checked)}
            className="h-4 w-4 rounded border-frost text-verified focus:ring-pine"
          />
          <span>Mark as urgent request</span>
        </label>

        <div>
          <label
            htmlFor="ngo-request-notes"
            className="block text-sm font-semibold text-pine"
          >
            Notes (optional)
          </label>
          <textarea
            id="ngo-request-notes"
            rows={3}
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Distribution location, beneficiaries, or special instructions..."
            className="mt-1.5 w-full rounded-lg border border-frost px-3 py-2 text-sm text-pine focus:border-pine focus:outline-none"
          />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Link to="/ngo/requests">
            <Button type="button" variant="secondary">
              Cancel
            </Button>
          </Link>
          <Button type="submit" variant="primary" disabled={createMutation.isPending}>
            {createMutation.isPending ? 'Submitting...' : 'Submit Request'}
          </Button>
        </div>
      </form>
    </div>
  );
}
