import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { Download, QrCode, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { ActionError } from './OperationsParts';
import { useStaffAction } from './operations-api';
import type { DropLocation } from '@/types/donation';

export function DropPointQr({ point }: { point: Omit<DropLocation, 'landmark'> }) {
  const action = useStaffAction();
  const [open, setOpen] = useState(false);
  const [confirmRotation, setConfirmRotation] = useState(false);
  const [storage, setStorage] = useState(point.storageNote ?? '');
  const [image, setImage] = useState('');
  const [error, setError] = useState(false);
  const path = '/donate/' + encodeURIComponent(point.qrReference);
  const link = new URL(path, import.meta.env.VITE_DONATION_QR_ORIGIN || window.location.origin).href;

  useEffect(() => {
    setStorage(point.storageNote ?? '');
  }, [point.storageNote]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setImage('');
    setError(false);
    void QRCode.toDataURL(link, { width: 240, margin: 4, errorCorrectionLevel: 'M' })
      .then((data) => { if (active) setImage(data); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [link, open]);

  return (
    <li className="space-y-3 border-b border-[#ebf2f3] pb-4 last:border-b-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <Link to={path} className="font-semibold text-[#214b43] underline decoration-[#c8d9dc] underline-offset-4 hover:text-[#92533d]">
            {point.locationName}
          </Link>
          <p className="font-mono text-[11px] text-[#59716f]">{point.locationId}</p>
        </div>
        <Badge tone={point.active ? 'teal' : 'neutral'}>{point.active ? 'Active' : 'Paused'}</Badge>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <Button variant="pine" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
          <QrCode size={14} aria-hidden="true" /> {open ? 'Hide QR' : 'Show QR'}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={action.isPending}
          onClick={() =>
            action.mutate({
              method: 'PATCH',
              path: '/admin/locations/' + point.locationId,
              body: { active: !point.active },
            })
          }
        >
          {point.active ? 'Pause' : 'Resume'}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setConfirmRotation(!confirmRotation)}>
          <RefreshCw size={13} aria-hidden="true" /> Rotate
        </Button>
      </div>

      {confirmRotation && (
        <div className="space-y-2 rounded-lg border border-[#e6c6c4] bg-[#f9eceb] p-3 text-xs text-[#8e2e2b]">
          <p className="font-medium">Printed QR signs will stop working immediately after rotation.</p>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => setConfirmRotation(false)}>Cancel</Button>
            <Button
              size="sm"
              variant="danger"
              disabled={action.isPending}
              onClick={() =>
                action.mutate(
                  { method: 'PATCH', path: '/admin/locations/' + point.locationId + '/rotate-qr' },
                  { onSuccess: () => { setConfirmRotation(false); setOpen(true); } },
                )
              }
            >
              Confirm rotate
            </Button>
          </div>
        </div>
      )}

      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          action.mutate({ method: 'PATCH', path: '/admin/locations/' + point.locationId, body: { storageNote: storage } });
        }}
      >
        <label className="block text-xs font-semibold text-[#214b43]">
          Storage room or shelf
          <input
            value={storage}
            onChange={(event) => setStorage(event.target.value)}
            maxLength={200}
            className="portal-field mt-1 bg-white text-xs"
            placeholder="Warden office rack B"
          />
        </label>
        <Button
          variant="secondary"
          size="sm"
          type="submit"
          disabled={action.isPending || storage === (point.storageNote ?? '')}
        >
          Save note
        </Button>
      </form>

      <ActionError error={action.error} />

      {open && (
        <div className="space-y-2.5 rounded-lg border border-[#dce6e8] bg-[#f4f8f9] p-3.5 text-center">
          {error ? (
            <p role="alert" className="text-xs text-[#8e2e2b]">Could not generate this QR code.</p>
          ) : image ? (
            <>
              <img
                src={image}
                width={200}
                height={200}
                className="mx-auto rounded-lg border border-[#dce6e8] bg-white"
                alt={'Donation QR code for ' + point.locationName}
              />
              <a
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#28584a] underline"
                href={image}
                download={point.locationId + '-donation-qr.png'}
              >
                <Download size={13} aria-hidden="true" /> Download PNG
              </a>
            </>
          ) : (
            <p role="status" className="text-xs text-[#59716f]">Generating QR...</p>
          )}
          <p className="break-all font-mono text-[11px] text-[#59716f]">{link}</p>
        </div>
      )}
    </li>
  );
}
