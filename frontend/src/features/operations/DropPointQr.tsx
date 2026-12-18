import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Button } from '@/components/ui/Button';
import { ActionError } from './OperationsParts';
import { useStaffAction } from './operations-api';
import type { DropLocation } from '@/types/donation';

export function DropPointQr({ point }: { point: Omit<DropLocation, 'landmark'> }) {
  const action = useStaffAction();
  const [open, setOpen] = useState(false);
  const [image, setImage] = useState('');
  const [error, setError] = useState(false);
  const path = '/donate/' + encodeURIComponent(point.qrReference);
  const link = new URL(path, import.meta.env.VITE_DONATION_QR_ORIGIN || window.location.origin).href;

  useEffect(() => {
    if (!open) return;
    let active = true;
    void QRCode.toDataURL(link, { width: 240, margin: 4, errorCorrectionLevel: 'M' })
      .then((data) => { if (active) setImage(data); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [link, open]);

  return <li>
    <div className="flex flex-wrap items-center gap-x-2">
      <a href={path} className="underline decoration-frost underline-offset-4">{point.locationName}</a>
      <span className="font-mono text-xs">{point.locationId}</span>
      <span className="text-xs font-semibold text-frost-muted">{point.active ? 'Active' : 'Paused'}</span>
      <button type="button" aria-expanded={open} className="font-semibold text-verified underline" onClick={() => setOpen(!open)}>{open ? 'Hide QR' : 'Show QR'}</button>
    </div>
    <Button variant="ghost" size="sm" disabled={action.isPending} onClick={() => action.mutate({
      method: 'PATCH', path: '/admin/locations/' + point.locationId, body: { active: !point.active },
    })}>{point.active ? 'Pause donations' : 'Resume donations'}</Button>
    <ActionError error={action.error} />
    {open && <div className="mt-2 space-y-2">
      {error ? <p role="alert">Could not generate this QR code.</p> : image ?
        <><img src={image} width={240} height={240} alt={'Donation QR code for ' + point.locationName} /><a className="text-sm font-semibold text-verified underline" href={image} download={point.locationId + '-donation-qr.png'}>Download QR</a></> :
        <p role="status">Generating QR…</p>}
      <p className="break-all font-mono text-xs">{link}</p>
    </div>}
  </li>;
}
