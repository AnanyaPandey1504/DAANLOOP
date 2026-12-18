import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { Button } from '@/components/ui/Button';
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

  return <li>
    <div className="flex flex-wrap items-center gap-x-2">
      <Link to={path} className="underline decoration-frost underline-offset-4">{point.locationName}</Link>
      <span className="font-mono text-xs">{point.locationId}</span>
      <span className="text-xs font-semibold text-frost-muted">{point.active ? 'Active' : 'Paused'}</span>
      <button type="button" aria-expanded={open} className="font-semibold text-verified underline" onClick={() => setOpen(!open)}>{open ? 'Hide QR' : 'Show QR'}</button>
    </div>
    <Button variant="ghost" size="sm" disabled={action.isPending} onClick={() => action.mutate({
      method: 'PATCH', path: '/admin/locations/' + point.locationId, body: { active: !point.active },
    })}>{point.active ? 'Pause donations' : 'Resume donations'}</Button>
    <Button variant="ghost" size="sm" onClick={() => setConfirmRotation(!confirmRotation)}>Replace QR</Button>
    {confirmRotation && <div className="rounded-lg border border-frost bg-snow p-2 space-y-2 text-sm">
      <p>Existing printed codes will stop accepting donations. Replace the signs at this drop point.</p>
      <Button size="sm" disabled={action.isPending} onClick={() => action.mutate({ method: 'PATCH', path: '/admin/locations/' + point.locationId + '/rotate-qr' }, { onSuccess: () => { setConfirmRotation(false); setOpen(true); } })}>Confirm replacement</Button>
    </div>}
    <form className="mt-2 space-y-1" onSubmit={(event) => {
      event.preventDefault();
      action.mutate({ method: 'PATCH', path: '/admin/locations/' + point.locationId, body: { storageNote: storage } });
    }}>
      <label className="block text-xs font-semibold">Storage room or shelf<input value={storage} onChange={(event) => setStorage(event.target.value)} maxLength={200} className="portal-field mt-1 text-sm" placeholder="Enter where verified clothes are stored" /></label>
      <Button variant="secondary" size="sm" type="submit" disabled={action.isPending || storage === (point.storageNote ?? '')}>Save location note</Button>
    </form>
    <ActionError error={action.error} />
    {open && <div className="mt-2 space-y-2">
      {error ? <p role="alert">Could not generate this QR code.</p> : image ?
        <><img src={image} width={240} height={240} alt={'Donation QR code for ' + point.locationName} /><a className="text-sm font-semibold text-verified underline" href={image} download={point.locationId + '-donation-qr.png'}>Download QR</a></> :
        <p role="status">Generating QR…</p>}
      <p className="break-all font-mono text-xs">{link}</p>
    </div>}
  </li>;
}
