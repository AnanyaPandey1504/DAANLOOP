import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Camera, MapPin } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { PortalShell } from '@/components/shared/PortalShell';
import { Button } from '@/components/ui/Button';
import { listDropPoints } from './donation-api';

function referenceFromCode(value: string): string | undefined {
  const text = value.trim();
  if (/^[a-zA-Z0-9_-]{4,100}$/.test(text)) return text;
  try {
    const path = new URL(text, window.location.origin).pathname;
    const match = /^\/donate\/([a-zA-Z0-9_-]{4,100})\/?$/.exec(path);
    return match?.[1];
  } catch {
    return undefined;
  }
}

export function ScanPage() {
  const navigate = useNavigate();
  const locations = useQuery({ queryKey: ['drop-points'], queryFn: ({ signal }) => listDropPoints(signal) });
  const [value, setValue] = useState('');
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!scanning) return;
    let disposed = false;
    let stream: MediaStream | undefined;
    let frame = 0;
    let lastRead = 0;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    async function openCamera() {
      if (!navigator.mediaDevices?.getUserMedia || !context) throw new Error('Camera access requires a secure browser connection. Use the QR reference field below.');
      const { default: decode } = await import('jsqr');
      if (disposed) return;
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (disposed) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const element = video.current;
      if (!element) return;
      element.srcObject = stream;
      await element.play();
      function scan(now: number) {
        if (disposed || !element || !context) return;
        if (now - lastRead >= 200 && element.readyState >= 2) {
          lastRead = now;
          canvas.width = Math.min(element.videoWidth, 640);
          canvas.height = Math.round(canvas.width * element.videoHeight / element.videoWidth);
          if (canvas.width && canvas.height) {
            context.drawImage(element, 0, 0, canvas.width, canvas.height);
            const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
            const code = decode(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'attemptBoth' });
            if (code) {
              const reference = referenceFromCode(code.data);
              if (reference) {
                navigate('/donate/' + encodeURIComponent(reference));
                return;
              }
              setError('This code is not a Blanket Run donation link.');
            }
          }
        }
        frame = requestAnimationFrame(scan);
      }
      frame = requestAnimationFrame(scan);
    }
    void openCamera().catch((err) => {
      if (!disposed) {
        setError(err instanceof Error && err.name !== 'NotAllowedError' ? err.message : 'Camera access was denied. Enter the QR code below.');
        setScanning(false);
      }
    });
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [scanning, navigate]);

  return <PortalShell section="Start a donation">
    <div className="mx-auto max-w-2xl space-y-5">
      <div><h1 className="portal-title">Scan your drop point</h1><p className="mt-2 text-pine-body">Use the QR code at the campus donation bin to lock your donation to that location.</p></div>
      <section className="portal-panel space-y-4">
        {scanning && <video ref={video} autoPlay muted playsInline className="aspect-video w-full rounded-xl bg-pine object-cover" aria-label="Camera preview" />}
        <Button variant="pine" onClick={() => { setError(''); setScanning(!scanning); }}><Camera size={18} /> {scanning ? 'Close camera' : 'Scan with camera'}</Button>
        <form className="space-y-3" onSubmit={(event) => {
          event.preventDefault();
          const reference = referenceFromCode(value);
          if (!reference) return setError('Enter the donation QR reference or a Blanket Run donation link.');
          navigate('/donate/' + encodeURIComponent(reference));
        }}>
          <label className="block text-sm font-semibold">QR reference or donation link<input className="portal-field mt-1" required value={value} onChange={(event) => setValue(event.target.value)} /></label>
          <Button type="submit" variant="secondary">Continue</Button>
        </form>
        {error && <p role="alert" className="portal-error">{error}</p>}
      </section>
      <section className="portal-panel space-y-3">
        <h2 className="font-display text-xl font-semibold">Campus drop points</h2>
        {locations.isPending && <p role="status">Loading locations…</p>}
        {locations.isError && <p role="alert" className="portal-error">Locations are temporarily unavailable.</p>}
        {locations.data?.length === 0 && <p className="text-pine-body">No drop points are accepting donations.</p>}
        {locations.data?.map((location) => (
          location.qrReference ? (
            <Link key={location.locationId} className="flex items-center gap-3 rounded-lg border border-frost px-3 py-2 font-semibold hover:bg-snow" to={'/donate/' + encodeURIComponent(location.qrReference)}>
              <MapPin size={17} className="text-verified" /> {location.locationName}
              <span className="ml-auto font-mono text-xs text-frost-muted">{location.locationId}</span>
            </Link>
          ) : (
            <div key={location.locationId} className="flex items-center gap-3 rounded-lg border border-frost px-3 py-2 text-sm">
              <MapPin size={17} className="text-verified" />
              <span className="font-semibold">{location.locationName}</span>
              <span className="ml-auto font-mono text-xs text-frost-muted">{location.locationId} · Scan QR at bin</span>
            </div>
          )
        ))}
      </section>
    </div>
  </PortalShell>;
}
