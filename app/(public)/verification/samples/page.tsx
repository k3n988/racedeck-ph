import type { Metadata } from 'next';
import QRCode from 'qrcode';
import Image from 'next/image';

export const metadata: Metadata = {
  title: 'Sample Registration Documents | RaceDeck PH',
  description: 'Clearly labeled synthetic previews of RaceDeck event registration confirmation, QR ticket, payment acknowledgment, and confirmation email.',
  robots: { index: false, follow: false },
};

const money = (amount: number) => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(amount);

export default async function SampleDocumentsPage() {
  const qr = await QRCode.toDataURL('RACEDECK-SAMPLE-NOT-A-VALID-REGISTRATION');
  return <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
    <header className="mb-7">
      <p className="text-sm font-bold uppercase tracking-[0.14em] text-orange-600">PayMongo merchant verification preview</p>
      <h1 className="mt-2 text-3xl font-black tracking-tight text-[#071b41]">Sample registration documents</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">These previews use synthetic data only. They are not proof of a real registration or payment, and the sample QR code is not valid for race-kit claiming.</p>
    </header>

    <div className="grid gap-5 lg:grid-cols-2">
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-amber-900">Sample only</span>
        <h2 className="mt-4 text-xl font-bold text-[#071b41]">Registration confirmation</h2>
        <dl className="mt-4 grid grid-cols-[130px_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-slate-500">Event</dt><dd className="font-semibold">RaceDeck Sample Fun Run</dd>
          <dt className="text-slate-500">Participant</dt><dd>Alex Runner</dd>
          <dt className="text-slate-500">Category</dt><dd>5K Fun Run</dd>
          <dt className="text-slate-500">Reference</dt><dd className="font-mono">SAMPLE-REG-0001</dd>
          <dt className="text-slate-500">Status</dt><dd>Sample confirmation</dd>
        </dl>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-amber-900">Sample only</span>
        <h2 className="mt-4 text-xl font-bold text-[#071b41]">QR registration ticket</h2>
        <div className="mt-4 flex items-center gap-5">
          {/* Static synthetic QR. It contains no participant identifier and is not accepted by claiming. */}
          <Image src={qr} alt="Sample QR code that is not valid for registration or race-kit claiming" width={136} height={136} unoptimized className="h-[136px] w-[136px]" />
          <div className="text-sm leading-6 text-slate-600"><p className="font-semibold text-[#071b41]">SAMPLE-REG-0001</p><p>RaceDeck Sample Fun Run</p><p>5K Fun Run</p><p className="mt-2 text-xs text-amber-800">Sample QR only. Not scannable for event check-in.</p></div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-amber-900">Sample only</span>
        <h2 className="mt-4 text-xl font-bold text-[#071b41]">Payment acknowledgment</h2>
        <p className="mt-1 text-xs font-semibold text-slate-500">Synthetic example — not a payment record, official receipt, or BIR sales invoice.</p>
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between gap-4"><dt>Registration fee</dt><dd>{money(300)}</dd></div>
          <div className="flex justify-between gap-4"><dt>Admin fee</dt><dd>{money(30)}</dd></div>
          <div className="flex justify-between gap-4 border-t border-slate-200 pt-2 font-bold"><dt>Sample total</dt><dd>{money(330)}</dd></div>
          <div className="flex justify-between gap-4 pt-1 text-slate-500"><dt>Transaction reference</dt><dd className="font-mono">SAMPLE-PAY-0001</dd></div>
        </dl>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-amber-900">Sample only</span>
        <h2 className="mt-4 text-xl font-bold text-[#071b41]">Confirmation email preview</h2>
        <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm leading-6 text-slate-700">
          <p><strong>Subject:</strong> Registration Confirmed — RaceDeck Sample Fun Run</p>
          <p className="mt-3">Your sample registration for RaceDeck Sample Fun Run is confirmed.</p>
          <p className="mt-2"><strong>Registration reference:</strong> SAMPLE-REG-0001</p>
          <p className="mt-2">The actual confirmation email includes the participant&apos;s registration QR code when the verified payment or free-registration workflow completes.</p>
          <p className="mt-3 text-xs font-bold uppercase tracking-wide text-amber-800">Synthetic preview; no email was sent.</p>
        </div>
      </section>
    </div>
  </main>;
}
