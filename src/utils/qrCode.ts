import qrcode from 'qrcode-generator';

export function generateQRCodeDataURL(text: string, size = 4): string {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createDataURL(size, 0);
}
