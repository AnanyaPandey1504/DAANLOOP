import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Camera, Download, MapPin, Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { PortalShell } from '@/components/shared/PortalShell';
import { CLOTHING_CATEGORIES } from '@/lib/constants';
import { createDonationSchema } from '@/lib/schemas';
import { uploadToPresignedUrl, validateDonationPhoto } from '@/lib/s3-upload';
import { ApiError, generateIdempotencyKey } from '@/lib/api-client';
import { createDraft, preparePhoto, resolveDropPoint, submitDraft, type DonationReceipt, type Draft } from './donation-api';

export function DonatePage() {
  const { qrReference = '' } = useParams();
  return <PortalShell section="Donation"><DonationForm key={qrReference} reference={qrReference} /></PortalShell>;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

function DonationForm({ reference }: { reference: string }) {
  const point = useQuery({ queryKey: ['drop-point', reference], queryFn: ({ signal }) => resolveDropPoint(reference, signal), retry: false });
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File>();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [work, setWork] = useState<{ draft: Draft; key: string; uploaded: boolean }>();
  const [receipt, setReceipt] = useState<DonationReceipt>();
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!file) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function stepQuantity(category: string, delta: number) {
    setQuantities((prev) => {
      const current = Number(prev[category] || 0);
      const next = Math.min(500, Math.max(0, (Number.isFinite(current) ? current : 0) + delta));
      return { ...prev, [category]: next === 0 ? '' : String(next) };
    });
  }

  async function donate(event: FormEvent) {
    event.preventDefault();
    if (stage || !point.data) return;
    setError('');
    const result = createDonationSchema.safeParse({
      qrReference: reference,
      declaredItems: CLOTHING_CATEGORIES.filter(({ value }) => Number(quantities[value])).map(({ value }) => ({ category: value, quantity: Number(quantities[value]) })),
    });
    if (!result.success) return setError(result.error.issues[0]?.message ?? 'Check your item quantities.');
    if (!file) return setError('Choose a photo of the donated clothes.');
    const photoError = validateDonationPhoto(file);
    if (photoError) return setError(photoError);
    let current = work;
    try {
      setStage('Saving donation…');
      if (!current) {
        current = { draft: await createDraft(reference, result.data.declaredItems), key: generateIdempotencyKey(), uploaded: false };
        setWork(current);
      }
      if (!current.uploaded) {
        setStage('Uploading and checking your photo…');
        const { uploadUrl } = await preparePhoto(current.draft, file);
        await uploadToPresignedUrl(uploadUrl, file);
        current = { ...current, uploaded: true };
        setWork(current);
      }
      setStage('Submitting donation…');
      setReceipt(await submitDraft(current.draft, current.key));
    } catch (error) {
      if (current?.uploaded && error instanceof ApiError && (error.status === 400 || error.status === 422)) {
        // Photo failed server-side validation/sanitization on submit; unlock file picker so donor can replace it.
        setWork({ ...current, uploaded: false });
      }
      setError(error instanceof Error ? error.message : 'Could not submit your donation.');
    } finally {
      setStage('');
    }
  }

  if (receipt) return <Receipt receipt={receipt} />;
  const itemsLocked = Boolean(stage) || Boolean(work);
  const photoLocked = Boolean(stage) || Boolean(work?.uploaded);
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="portal-title">Make an anonymous donation</h1>
        <p className="mt-2 text-pine-body">Choose what you’re leaving at this drop point and add one photo. No account is required.</p>
      </div>
      {point.isPending && <p role="status">Checking your drop point…</p>}
      {point.isError && <div className="portal-error" role="alert">{point.error.message} <Link className="underline" to="/">Find a drop point</Link>.</div>}
      {point.data && <form className="portal-panel space-y-6" onSubmit={donate}>
        <p className="flex items-center gap-2 rounded-lg bg-pine-soft p-3"><MapPin size={18} className="text-verified" /> <strong>{point.data.locationName}</strong><span className="font-mono text-sm text-frost-muted">{point.data.locationId}</span></p>
        <fieldset disabled={itemsLocked} className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 font-display text-xl font-semibold">Clothing quantities</legend>
          {CLOTHING_CATEGORIES.map(({ value, label }) => {
            const count = Number(quantities[value] || 0);
            return <div key={value} className="flex items-center justify-between gap-2 text-sm font-semibold">
              <label htmlFor={'qty-' + value}>{label}</label>
              <div className="flex items-center gap-1">
                <button type="button" disabled={itemsLocked || count <= 0} aria-label={'Decrease ' + label} onClick={() => stepQuantity(value, -1)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-frost bg-snow text-pine hover:bg-frost-soft disabled:opacity-40"><Minus size={14} /></button>
                <input id={'qty-' + value} className="portal-field w-16 text-center" type="number" min="0" max="500" step="1" value={quantities[value] ?? ''} placeholder="0" onChange={(event) => setQuantities({ ...quantities, [value]: event.target.value })} />
                <button type="button" disabled={itemsLocked || count >= 500} aria-label={'Increase ' + label} onClick={() => stepQuantity(value, 1)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-frost bg-snow text-pine hover:bg-frost-soft disabled:opacity-40"><Plus size={14} /></button>
              </div>
            </div>;
          })}
        </fieldset>
        <div className="space-y-3">
          <label className="block space-y-2">
            <span className="flex items-center gap-2 font-semibold"><Camera size={18} /> Photo of your donation</span>
            <input ref={fileInputRef} className="portal-field file:mr-3 file:rounded-md file:border-0 file:bg-frost-soft file:px-3 file:py-1 file:font-semibold file:text-pine" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" disabled={photoLocked} required={!file} onChange={(event) => setFile(event.target.files?.[0])} />
            <span className="block text-sm text-frost-muted">JPEG, PNG, or WebP up to 5 MB. EXIF &amp; GPS metadata are stripped automatically.</span>
          </label>
          {file && previewUrl && (
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-frost bg-snow p-3">
              <img src={previewUrl} alt="Selected donation preview" className="h-24 w-24 rounded-lg object-cover border border-frost" />
              <div className="min-w-0 flex-1 text-sm">
                <p className="truncate font-semibold text-pine">{file.name}</p>
                <p className="text-frost-muted">{formatBytes(file.size)}</p>
                {!photoLocked && (
                  <button type="button" onClick={() => { setFile(undefined); if (fileInputRef.current) fileInputRef.current.value = ''; }} className="mt-1 text-xs font-semibold text-berry underline">Remove photo</button>
                )}
              </div>
            </div>
          )}
        </div>
        {error && <p className="portal-error" role="alert">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant="pine" disabled={Boolean(stage)}>{stage || (work ? 'Retry donation' : 'Submit donation')}</Button>
          {work && !stage && <Button variant="ghost" onClick={() => { setWork(undefined); setError(''); }}>Edit items and start a new draft</Button>}
        </div>
      </form>}
    </div>
  );
}

function Receipt({ receipt }: { receipt: DonationReceipt }) {
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (saved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saved]);

  function downloadReceipt() {
    const content = [
      'Blanket Run — Anonymous Donation Receipt',
      '----------------------------------------',
      `Donation ID: ${receipt.donationId}`,
      `Private Tracking Token: ${receipt.trackingToken}`,
      `Submitted At: ${new Date(receipt.submittedAt).toLocaleString()}`,
      '',
      'Keep this private token safe. It is shown only once and is required to track your donation.',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeId = receipt.donationId.replace(/[^A-Za-z0-9_-]/g, '');
    link.href = url;
    link.download = `${safeId || 'donation'}-receipt.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setSaved(true);
    setMessage('Receipt downloaded.');
  }

  return <section className="portal-panel mx-auto max-w-2xl space-y-5">
    <h1 className="portal-title">Donation submitted</h1>
    <p className="text-pine-body">Save both values now. You’ll need them to check your donation, and the token is shown only on this receipt.</p>
    <dl className="space-y-3 rounded-xl bg-snow p-4">
      <div><dt className="text-sm font-semibold">Donation ID</dt><dd className="break-all font-mono">{receipt.donationId}</dd></div>
      <div><dt className="text-sm font-semibold">Private tracking token</dt><dd className="break-all font-mono">{receipt.trackingToken}</dd></div>
    </dl>
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="pine" onClick={async () => {
        try {
          await navigator.clipboard.writeText(receipt.donationId + '\n' + receipt.trackingToken);
          setSaved(true);
          setMessage('Receipt copied.');
        } catch {
          setMessage('Select and copy the values above.');
        }
      }}>Copy receipt</Button>
      <Button variant="secondary" onClick={downloadReceipt}><Download size={16} /> Download receipt (.txt)</Button>
      <Link className="font-semibold text-verified underline" to="/track">Track a donation</Link>
      <span role="status" className="text-sm text-verified">{message}</span>
    </div>
  </section>;
}
