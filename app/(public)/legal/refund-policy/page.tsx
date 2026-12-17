import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { LegalDocumentLayout } from '@/components/legal/legal-document-layout';

export const metadata: Metadata = {
  title: 'Refund and Cancellation Policy | RaceDeck PH',
  description: 'How to request help with event cancellations, registration refunds, payment errors, and race kit concerns on RaceDeck PH.',
};

type Section = { title: string; paragraphs?: ReactNode[]; bullets?: string[] };
const sections: Section[] = [
  { title: '1. Who handles each request', paragraphs: [
    'RaceDeck PH is operated by E-TERNAL SOFTWARE DEVELOPMENT SERVICES under the E-ternal Solutions brand. Independent event organizers set event-specific registration and cancellation conditions and operate their events. RaceDeck provides the registration technology, records payment status, and reviews platform or transaction issues. The payment provider processes payments and any refund submitted through its service. For transactions using automatic allocation, the provider routes applicable amounts among the organizer, RaceDeck, and provider; internal allocation or settlement issues are handled by those parties and do not have to be resolved by the participant.',
    'The route for a request depends on what happened. Contact the event organizer about event cancellation, postponement, eligibility, race kits, merchandise, transfers, or a participant-requested cancellation. Use RaceDeck Contact Us or email recedecksupport@gmail.com for duplicate or incorrect charges, failed payments with deducted funds, a payment that did not confirm registration, or a platform checkout problem.',
  ] },
  { title: '2. Participant-requested cancellation, change of mind, and no-show', paragraphs: [
    'A participant-requested cancellation or change of mind does not automatically cancel a registration or create a refund. Eligibility depends on the event-specific terms shown before payment, the event status, whether a race kit or add-on has been prepared or delivered, and applicable law. The event organizer reviews event-specific eligibility. RaceDeck does not apply a blanket rule that all payments are non-refundable.',
    'Missing an event, arriving late, or choosing not to participate does not by itself guarantee a refund. Contact the organizer as soon as possible and follow the event terms. The organizer may consider a medical or personal emergency under its disclosed rules, but this Policy does not promise approval.',
  ] },
  { title: '3. Organizer cancellation, postponement, rescheduling, or material change', paragraphs: [
    'The event organizer is responsible for notifying participants about a cancellation, postponement, rescheduling, weather-related change, route or venue change, or other material event change and explaining the available options. Review the event-specific notice and terms, then contact the organizer about the event registration fee, transfers, or alternatives. Options depend on the event terms, the circumstances, and applicable consumer law.',
    'If a refund or other remedy is due, the organizer and RaceDeck will coordinate the relevant records and request the applicable payment-provider action. Automatic allocation of the original payment does not make the participant responsible for recovering money from separate recipients. The administration fee, any participant-paid processing charge, and optional add-on amounts are assessed separately under Section 7 and applicable law. Nothing in this Policy waives a consumer right or remedy that applies by law.',
  ] },
  { title: '4. Weather, emergencies, and events beyond reasonable control', paragraphs: [
    'Severe weather, natural disasters, public safety concerns, government action, or other events beyond reasonable control may affect an event. The organizer must communicate event changes and the applicable options. A force majeure event does not automatically determine whether a payment is refundable; the event terms and applicable law govern the available remedy.',
  ] },
  { title: '5. Duplicate, incorrect, failed, or unlinked payments', paragraphs: [
    'Contact RaceDeck for a duplicate charge, an amount that differs from the checkout total, a payment marked failed or pending after funds were deducted, a successful payment without a confirmed registration, an expired slot reservation with a successful payment, or a platform error affecting checkout. Include the registration number, transaction reference, payment date, and the amount shown by your payment provider. Do not send card numbers, security codes, passwords, or one-time codes.',
    'RaceDeck will check the registration and payment records and, where needed, coordinate with the event organizer and payment provider. If a duplicate or incorrect payment is verified, RaceDeck will arrange the applicable correction through the available payment process. If payment succeeded but the registration did not confirm, the records will be reviewed and an appropriate correction or return will be coordinated. This review covers the full transaction, including any automatically allocated portions, administration fee, and participant-paid processing charge. A screenshot or redirect alone may not verify a payment, and you do not need to resolve internal allocations with the organizer or provider.',
  ] },
  { title: '6. Registration transfers, category changes, race kits, and merchandise', paragraphs: [
    'Transfers, category changes, and changes to participant details depend on the organizer’s rules, event capacity, timing, and any price difference. Contact the organizer before making another registration or payment.',
    'The organizer handles race kit and merchandise preparation, pickup, delivery, sizing, and condition. Contact the organizer about missing, damaged, incorrect, or delayed items. Any refund or replacement depends on the event terms and applicable consumer remedies. Delivery and merchandise charges are separate from registration and platform charges when shown separately at checkout.',
  ] },
  { title: '7. Registration price and separate charges', paragraphs: [
    'Checkout identifies the event registration fee, the RaceDeck administration fee for platform and registration services (currently ₱30 per successful registration; the administration fee displayed at checkout is the amount that applies), and any participant-paid payment processing charge. Optional merchandise, add-ons, and delivery are shown separately when applicable. Applicable charges and the total payable must be disclosed in PHP before you confirm payment. Payment processing fees are not automatically passed on to participants; any participant-paid processing charge must be permitted and disclosed before payment.',
    'Refund eligibility is assessed separately for each amount. The event registration fee is reviewed under the organizer’s published event terms and applicable consumer law. The RaceDeck administration fee is reviewed in light of whether the registration and platform service were successfully provided and the reason for the refund, including duplicate charges, failed registration, or a platform error. A payment processing fee is subject to the provider’s rules and applicable law; RaceDeck does not assume it is always recoverable or always non-refundable. Optional merchandise, delivery, and add-ons are reviewed under the event terms, fulfillment status, and applicable consumer protections. No type of fee is automatically non-refundable in every circumstance.',
    'Where payment-provider linked accounts and automatic allocation are used, the provider may have routed the event fee, administration fee, and processing fee to different recipients. RaceDeck and the organizer will coordinate the refund or correction through the provider as applicable. Allocation and internal settlement do not change the participant’s request route or require the participant to pursue each recipient separately.',
  ] },
  { title: '8. How to request review', paragraphs: [
    <>For a RaceDeck transaction or platform issue, use the public <a href="/support/report" className="font-semibold text-orange-700 underline underline-offset-2 hover:text-orange-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600">Contact Us form</a>, select Refund or Payment, and include your registration number and transaction reference, or email <a href="mailto:recedecksupport@gmail.com" className="font-semibold text-orange-700 underline underline-offset-2">recedecksupport@gmail.com</a>. For event decisions, contact the organizer using the contact details on the event page. A request should explain what happened and identify the requested correction. Submit only information needed to review the request; never send payment credentials or account passwords.</>,
    'Submitting a request starts a review but does not by itself approve a refund. RaceDeck may ask for reasonable additional information, verify the transaction with PayMongo, or refer event eligibility questions to the organizer. Keep the support case reference and payment-provider confirmation for follow-up.',
  ] },
  { title: '9. Review, refund method, and timing', paragraphs: [
    'RaceDeck reviews transaction concerns against the payment, registration, allocation, and organizer records. When a refund or correction is approved and supported, RaceDeck and/or the organizer will coordinate the required action through the payment provider, including any portions previously allocated to different recipients. Where supported, a refund is returned to the original payment method. Participants do not need to arrange repayment among RaceDeck, the organizer, or the provider. The review time depends on the information and coordination required; after submission, the provider and issuing bank or wallet determine when the credit appears. This Policy does not promise a fixed review or crediting period.',
    'A payment provider may separately review or reverse a disputed transaction. If you contact your bank or wallet about a charge, also let RaceDeck know so the same payment is not processed twice. A chargeback or payment dispute does not remove rights or remedies available under law.',
  ] },
  { title: '10. Complaints and escalation', paragraphs: [
    <>If a RaceDeck checkout or payment concern remains unresolved, reply through the support case or submit a follow-up through <a href="/support/report" className="font-semibold text-orange-700 underline underline-offset-2 hover:text-orange-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600">Contact Us</a> with the case reference. For an event-specific decision, contact the organizer first. You may also seek assistance from the appropriate Philippine consumer-protection agency or use remedies available under applicable law.</>,
    <>This Policy is read together with the <a href="/legal/terms" className="font-semibold text-orange-700 underline underline-offset-2">Terms and Conditions</a> and <a href="/legal/privacy" className="font-semibold text-orange-700 underline underline-offset-2">Privacy Policy</a>. An event’s published cancellation and refund terms must be shown before payment and remain subject to applicable Philippine consumer-protection laws.</>,
  ] },
];

export default function RefundPolicyPage() {
  return (
    <LegalDocumentLayout
      eyebrow="Participant information"
      title="Refund and Cancellation Policy"
      description="How participants can request help with event changes, refunds, payment errors, race kits, and merchandise."
      effectiveDate="December 16, 2026"
      updatedDate="December 16, 2026"
      draftNotice={<>Event organizers are independent businesses responsible for event logistics and event-specific cancellation decisions. RaceDeck handles its platform and payment records; PayMongo processes payment transactions.</>}
    >
      <div className="mt-8 space-y-8 sm:mt-10 sm:space-y-9">
        {sections.map((section, index) => <section key={section.title} aria-labelledby={`refund-section-${index}`} className="scroll-mt-24">
          <h2 id={`refund-section-${index}`} className="border-l-[3px] border-orange-500 pl-3 text-lg font-bold leading-7 text-[#111111] sm:text-xl">{section.title}</h2>
          <div className="mt-3 space-y-3 text-[15px] leading-[1.75] text-slate-600 sm:text-base">
            {section.paragraphs?.map((paragraph, paragraphIndex) => <p key={paragraphIndex} className="leading-7">{paragraph}</p>)}
            {section.bullets && <ul className="list-disc space-y-2 pl-5 leading-7 marker:text-orange-600">{section.bullets.map((item) => <li key={item}>{item}</li>)}</ul>}
          </div>
        </section>)}
      </div>
    </LegalDocumentLayout>
  );
}
