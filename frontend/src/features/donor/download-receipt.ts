import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { CLOTHING_CATEGORIES } from '@/lib/constants';
import type { SubmittedReceipt } from './DonationFlow';

export async function downloadReceipt(receipt: SubmittedReceipt) {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Blanket Run | Donation receipt');
  const page = pdf.addPage([595, 842]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);
  const pine = rgb(0.12, 0.3, 0.26);
  const ink = rgb(0.13, 0.21, 0.2);

  function text(value: string, y: number, size = 12, font = regular, x = 48) {
    page.drawText(value, { x, y, size, font, color: font === bold ? pine : ink });
  }
  function line(y: number) {
    page.drawLine({ start: { x: 48, y }, end: { x: 547, y }, thickness: 1, color: pine });
  }

  text('BLANKET RUN    /    BY DAANLOOP', 781, 11, bold);
  text('Donation receipt', 731, 28, bold);
  const date = new Date(receipt.submittedAt).toISOString().slice(0, 16).replace('T', ' ');
  text(receipt.locationName + '    /    ' + date + ' UTC', 702);

  page.drawRectangle({ x: 48, y: 530, width: 499, height: 140, color: rgb(0.93, 0.97, 0.95) });
  text('Donation ID', 641, 11, bold, 66);
  text(receipt.donationId, 617, 16, mono, 66);
  text('Private tracking token', 582, 11, bold, 66);
  text(receipt.trackingToken, 558, 13, mono, 66);

  text('Items declared', 490, 15, bold);
  text('Quantity', 490, 12, bold, 484);
  line(476);
  let y = 452;
  let total = 0;
  for (const { category, quantity } of receipt.declaredItems) {
    const label = CLOTHING_CATEGORIES.find((item) => item.value === category)?.label;
    text(label ?? category, y);
    text(String(quantity), y, 12, regular, 500);
    total += quantity;
    y -= 22;
  }
  line(y + 6);
  text('Total items', y - 16, 12, bold);
  text(String(total), y - 16, 12, bold, 500);

  text('Track your donation', 135, 15, bold);
  text(window.location.origin + '/track', 112);
  text('Enter both codes above and select Check status.', 87);
  text('Keep this receipt private. Anyone with both codes can view the status.', 65, 11, bold);

  const bytes = await pdf.save();
  const file = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'Blanket-Run-' + receipt.donationId + '.pdf';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
}
