import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, QrCode } from 'lucide-react';
import { DROP_LOCATIONS } from '@/lib/constants';

export function PortalPlaceholder({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  const { qrReference } = useParams();
  const matchedLocation = qrReference
    ? DROP_LOCATIONS.find((l) => l.qrReference === qrReference)
    : undefined;

  return (
    <div className="flex min-h-screen items-center justify-center bg-snow px-4">
      <div className="w-full max-w-md rounded-2xl border border-frost bg-surface p-7 shadow-frost">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-pine-soft text-pine">
          <QrCode className="h-5 w-5" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-semibold text-pine">{title}</h1>
        {matchedLocation && (
          <p className="mt-2.5 rounded-lg border border-frost bg-snow px-3 py-2 font-mono text-xs font-medium text-pine">
            Locked location: {matchedLocation.locationId} — {matchedLocation.locationName}
          </p>
        )}
        <p className="mt-2.5 text-[15px] leading-relaxed text-pine-body">{description}</p>
        <Link
          to="/"
          className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-berry hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Blanket Run home
        </Link>
      </div>
    </div>
  );
}
