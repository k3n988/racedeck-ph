import type { Metadata } from 'next';
import { LegalDocumentLayout } from '@/components/legal/legal-document-layout';

export const metadata: Metadata = {
  title: 'Refunds and Cancellations | RaceDeck PH',
  description: 'Information about event-specific registration cancellation and refund requests on RaceDeck.',
  robots: { index: false, follow: true },
};

export default function RefundPolicyPage() {
  return (
    <LegalDocumentLayout
      eyebrow="Participant information"
      title="Refunds and Cancellations"
      description="How to find the terms that apply to an event registration and where to raise a payment or cancellation concern."
      effectiveDate="Pending owner and legal review"
      updatedDate="December 16, 2026"
      draftNotice={<><strong className="text-slate-900">Informational draft.</strong> RaceDeck has not verified a single platform-wide refund period or fee-refund rule. Review the event organizer’s published terms and the checkout details before registering.</>}
    >
      <div className="mt-8 space-y-8 sm:mt-10 sm:space-y-9">
        <section aria-labelledby="event-terms-heading">
          <h2 id="event-terms-heading" className="border-l-[3px] border-orange-500 pl-3 text-lg font-bold leading-7 text-[#111111] sm:text-xl">Check the event’s terms</h2>
          <div className="mt-3 space-y-3 text-[15px] leading-[1.75] text-slate-600 sm:text-base">
            <p>Cancellation options and refund eligibility can depend on the event organizer’s disclosed policy, the reason for the request, payment status, payment-provider rules, and applicable law. Read the event details and checkout summary before confirming payment. The event organizer is responsible for communicating material event changes and its event-specific arrangements.</p>
            <p>Applicable consumer rights and remedies remain available. Nothing on this page creates a blanket non-refundable rule or limits a right that cannot lawfully be excluded.</p>
          </div>
        </section>

        <section aria-labelledby="request-heading">
          <h2 id="request-heading" className="border-l-[3px] border-orange-500 pl-3 text-lg font-bold leading-7 text-[#111111] sm:text-xl">Raise a request or payment concern</h2>
          <div className="mt-3 space-y-3 text-[15px] leading-[1.75] text-slate-600 sm:text-base">
            <p>For an event cancellation or participant-requested refund, contact the event organizer using the contact information shown with that event. For a duplicate, failed, or possibly unauthorized payment, keep the transaction reference and contact the payment provider and organizer. RaceDeck may facilitate a refund workflow when available; the payment provider processes payment movements.</p>
            <p>If you cannot resolve a platform or transaction issue, use the <a className="font-semibold text-orange-700 underline underline-offset-2 hover:text-orange-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600" href="/support/report">RaceDeck issue report form</a>. The form is not a promise of refund eligibility or a processing deadline.</p>
            <p>RaceDeck has not verified a universal refund timeline or how platform and payment-processing charges are treated for every event. Any applicable charge and its treatment should be disclosed in the event’s checkout and terms, subject to applicable law.</p>
          </div>
        </section>

        <section aria-labelledby="related-documents-heading">
          <h2 id="related-documents-heading" className="border-l-[3px] border-orange-500 pl-3 text-lg font-bold leading-7 text-[#111111] sm:text-xl">Related documents</h2>
          <p className="mt-3 text-[15px] leading-7 text-slate-600 sm:text-base">Read the <a className="font-semibold text-orange-700 underline underline-offset-2 hover:text-orange-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600" href="/legal/terms">Terms of Service</a> and <a className="font-semibold text-orange-700 underline underline-offset-2 hover:text-orange-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600" href="/legal/privacy">Privacy Policy</a>. Event-specific waivers and organizer terms are separate from these platform documents.</p>
        </section>
      </div>
    </LegalDocumentLayout>
  );
}
