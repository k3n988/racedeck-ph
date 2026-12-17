import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { LegalDocumentLayout } from '@/components/legal/legal-document-layout';
import { RACEDECK_TERMS_VERSION } from '@/lib/legal/document-versions';

export const metadata: Metadata = {
  title: 'Terms and Conditions | RaceDeck PH',
  description: 'Terms for using RaceDeck PH event discovery, online registration, payments, and event management services.',
};

type Section = { id: string; title: string; paragraphs?: ReactNode[]; bullets?: string[] };
const sections: Section[] = [
  { id: 'acceptance', title: '1. Acceptance and scope', paragraphs: [
    'These Terms apply when you access or use RaceDeck PH, including participant registration and organizer services. By creating an account or using a service that presents an acceptance control, you agree to these Terms. Event waivers, event-specific rules, the Privacy Policy, and any organizer agreement are separate documents and choices.',
  ] },
  { id: 'operator', title: '2. About RaceDeck PH', paragraphs: [
    'RaceDeck PH is a technology platform operated by E-TERNAL SOFTWARE DEVELOPMENT SERVICES, a DTI-registered sole proprietorship using the E-ternal Solutions brand. It connects participants with independent event organizers and provides tools for event discovery, registration, checkout, confirmation, race operations, results, certificates, and organizer administration.',
    'The business address is Blk 8 Lot 16 Paglaum Village, Brgy. Mansilingan, Bacolod City, Philippines. Customer service is available at 0967 763 6730, recedecksupport@gmail.com, or through the Contact Us form.',
    'Event organizers are independent businesses responsible for their events, including event logistics, permits, venues, routes, safety plans, race kits, participant eligibility, event communications, and event operations. RaceDeck remains responsible for its own platform services and legal obligations.',
  ] },
  { id: 'eligibility', title: '3. Eligibility and minors', paragraphs: [
    'You must have legal capacity to use the service or be assisted by a parent or legal guardian where required. Event eligibility rules may set age, health, category, or other requirements. A parent or legal guardian must authorize a minor’s registration where required by law or event rules. The organizer must disclose its event-specific eligibility requirements.',
  ] },
  { id: 'accounts', title: '4. Accounts and security', paragraphs: [
    'Provide accurate account information, keep login credentials confidential, and promptly report suspected unauthorized account access through Contact Us. Organizers must assign staff accounts only to people they authorize and use role permissions appropriately. You are responsible for activity performed through your account, subject to applicable law.',
  ] },
  { id: 'participant', title: '5. Participant responsibilities', bullets: [
    'Provide accurate, current registration and contact information and update it if it changes.',
    'Review event details, eligibility rules, fees, category selections, event-specific terms, and waivers before paying.',
    'Use only a payment method you are authorized to use and do not submit false or duplicate registrations.',
    'Follow the organizer’s reasonable event, race-kit, bib, safety, and participation instructions.',
  ] },
  { id: 'organizer', title: '6. Organizer responsibilities', paragraphs: [
    'Organizers must provide accurate event information and pricing; obtain permits and permissions required for their event; plan event logistics, routes, safety, and race-kit distribution; define participant eligibility and event-specific terms; communicate material event changes; and handle participant information only for lawful, disclosed purposes. Organizers must provide a clear contact route for event questions and complaints.',
  ] },
  { id: 'listings', title: '7. Event listings and information', paragraphs: [
    'Event details, dates, locations, categories, inclusions, prices, and organizer contact information are supplied or approved by the organizer. RaceDeck provides event publishing and management tools but does not independently verify every organizer statement, permit, route, race result, or event arrangement. Contact the organizer to confirm event-specific details before registering.',
  ] },
  { id: 'registration', title: '8. Registration and temporary reservations', paragraphs: [
    'A registration may temporarily reserve a category slot while payment is pending. A temporary reservation expires at the time displayed in checkout, if applicable, and does not guarantee confirmed participation. The organizer may release an expired reservation in accordance with the event’s capacity and rules.',
    'Review the participant names, categories, merchandise selections, delivery details, discounts, and total before proceeding. Registration changes or transfers are subject to the organizer’s published rules and availability.',
  ] },
  { id: 'confirmation', title: '9. Confirmation', paragraphs: [
    'For a paid event, a registration is confirmed after RaceDeck receives and verifies a successful payment status from the payment provider and completes the registration confirmation. A payment page redirect or screenshot alone is not proof of payment. For free events, confirmation follows the completion of the registration flow. Contact support if a payment succeeded but the registration remains pending.',
  ] },
  { id: 'one-time-payment', title: 'One-time payment', paragraphs: [
    'Participant event registration is a one-time transaction. It does not create a recurring subscription or automatically renew a payment.',
  ] },
  { id: 'price', title: '10. Pricing and checkout', paragraphs: [
    'Event registration prices are set by the organizer and may vary by category, registration period, discount, or add-on. The amount payable is shown in Philippine pesos (PHP) in checkout. Review the full order summary before confirming payment. If the displayed total is incorrect or unclear, do not pay until it is resolved.',
  ] },
  { id: 'fees', title: '11. Platform and processing fees', paragraphs: [
    'The event registration fee is set by the independent organizer. RaceDeck charges an administration fee for its platform and registration services. It is currently ₱30 per successful registration. The administration fee displayed at checkout is the amount that applies to your registration and may change for future transactions. Optional merchandise, add-ons, and delivery are shown separately when applicable.',
    'PayMongo or another payment provider charges the applicable payment processing fee under its agreement with RaceDeck and/or the organizer. That fee is not automatically passed on to participants. If a processing charge is payable by a participant, it must be permitted under applicable rules and provider terms and separately disclosed in the checkout total before payment confirmation. All applicable participant charges and the full PHP total must be presented before you confirm payment.',
  ] },
  { id: 'processor', title: '12. Payment processing', paragraphs: [
    'The payment provider handles payment credentials and processing under its own terms. RaceDeck receives transaction references and status information to verify payments, confirm registrations, support users, and reconcile records. RaceDeck’s payment model uses provider-supported automatic allocation: where enabled for a transaction, the event registration proceeds are allocated to the organizer, the administration fee to RaceDeck, and the provider’s processing fee to the provider.',
    'Automatic allocation instructions do not guarantee when funds will be settled or paid out to an organizer’s bank account. The payment provider and receiving financial institution determine settlement and payout processing and timing. RaceDeck provides registration and event-management technology; it does not offer banking, escrow, stored-value wallet, or money-transfer services. RaceDeck does not manually collect and redistribute organizer proceeds as its intended payment model.',
  ] },
  { id: 'failed-payment', title: '13. Payment verification and unsuccessful transactions', paragraphs: [
    'A pending, failed, cancelled, or expired payment does not confirm a paid registration. If funds were deducted but checkout did not confirm, or if you were charged an incorrect or duplicate amount, contact RaceDeck through the support form with your registration number and payment reference. RaceDeck will review its records and coordinate with the organizer or payment provider where needed. You are not responsible for resolving allocation, reconciliation, or settlement issues between RaceDeck, an organizer, and a payment provider.',
  ] },
  { id: 'kit', title: '14. Race kits, bibs, results, and certificates', paragraphs: [
    'Organizers are responsible for the physical race kits, delivery or pickup options, distribution, identity checks, and event bib procedures they offer. RaceDeck may store selections, claiming records, and bib assignments; a digital claim record is not proof that an item was physically received. Organizers may submit and publish race results and issue electronic certificates under their disclosed rules. RaceDeck does not independently verify every result or certificate eligibility decision.',
  ] },
  { id: 'safety', title: '15. Event participation and safety', paragraphs: [
    'Running and other event activities involve physical risks, including injury, illness, traffic, terrain, weather, heat, and dehydration. Review the organizer’s safety information and event-specific requirements, make a decision appropriate to your condition, and follow event personnel instructions. RaceDeck is a registration and event-management platform; it does not operate the event or provide medical advice.',
  ] },
  { id: 'waiver', title: '16. Event waivers', paragraphs: [
    'An organizer may present a separate event waiver or participation agreement. Review it before agreeing. A waiver is separate from these Terms and does not replace event safety measures or remove rights and responsibilities that cannot lawfully be waived.',
  ] },
  { id: 'changes', title: '17. Cancellation, postponement, and event changes', paragraphs: [
    <>The organizer controls whether an event is modified, rescheduled, postponed, or cancelled and must communicate material changes to participants. Available options depend on the event’s terms, the reason for the change, payment status, and applicable law. See the <a href="/legal/refund-policy" className="font-semibold text-orange-700 underline underline-offset-2">Refund and Cancellation Policy</a> for how to raise a request or payment concern.</>,
  ] },
  { id: 'refunds', title: '18. Refunds and participant cancellations', paragraphs: [
    <>Refund eligibility for a participant-requested cancellation, no-show, emergency, event change, or cancelled event depends on the organizer’s event-specific terms and applicable consumer rights. Duplicate, incorrect, failed, or unlinked payments and platform errors are reviewed as payment concerns. RaceDeck does not impose a blanket non-refundable rule through these Terms. Refer to the <a href="/legal/refund-policy" className="font-semibold text-orange-700 underline underline-offset-2">Refund and Cancellation Policy</a>.</>,
  ] },
  { id: 'prohibited', title: '19. Prohibited activities', bullets: [
    'Do not impersonate another person or submit fraudulent event, registration, payment, or refund information.',
    'Do not access another account, organization, event, participant, or financial record without authorization.',
    'Do not manipulate registration, payment, race-kit, bib, result, or certificate records.',
    'Do not upload malicious content, interfere with the platform, infringe rights, or use RaceDeck for unlawful activity.',
  ] },
  { id: 'intellectual-property', title: '20. Intellectual property and user content', paragraphs: [
    'RaceDeck and its licensors retain rights in RaceDeck software, branding, and materials. Organizers and users retain their rights in content they submit, such as banners, logos, and photographs. You are responsible for having permission to submit and use that content. You allow RaceDeck to host, store, display, and distribute it only as needed to operate and support the authorized platform features for the relevant event, subject to removal, operational copies, and legal obligations.',
  ] },
  { id: 'privacy', title: '21. Privacy', paragraphs: [
    <>RaceDeck and event organizers handle personal information as explained in the <a href="/legal/privacy" className="font-semibold text-orange-700 underline underline-offset-2 hover:text-orange-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600">Privacy Policy</a> and any applicable event notice. Privacy acknowledgment, event waiver, platform Terms acceptance, sensitive-information consent, and optional marketing choices are separate.</>,
  ] },
  { id: 'availability', title: '22. Platform availability', paragraphs: [
    'RaceDeck may maintain, update, or modify the platform and may temporarily interrupt access for maintenance, security, or technical reasons. The service is provided without a promise of uninterrupted availability. This does not limit obligations or remedies that apply under law.',
  ] },
  { id: 'suspension', title: '23. Account restriction or termination', paragraphs: [
    'RaceDeck may restrict or suspend access when reasonably necessary to address security risks, fraud, unlawful activity, or material misuse of the platform. Where appropriate and lawful, RaceDeck will provide notice and a way to request review. Restriction does not automatically forfeit organizer proceeds, participant refund rights, or other legal rights.',
  ] },
  { id: 'responsibility', title: '24. Responsibility and liability', paragraphs: [
    'RaceDeck is responsible for its own platform services and acts. An event organizer is responsible for its event, event operations, and statements it provides. Nothing in these Terms excludes liability or a consumer remedy that cannot lawfully be excluded or limits a party’s responsibility for matters it controls.',
  ] },
  { id: 'force-majeure', title: '25. Events beyond reasonable control', paragraphs: [
    'Severe weather, natural disasters, public emergencies, government action, or other events beyond a party’s reasonable control may affect event or platform services. The organizer is responsible for communicating event changes and applicable participant options. Any refund or remedy remains subject to the event terms and applicable law.',
  ] },
  { id: 'consumer', title: '26. Consumer rights and complaints', paragraphs: [
    <>These Terms do not remove rights or remedies under applicable Philippine consumer-protection laws, including the Consumer Act and the Internet Transactions Act where applicable. Raise event questions with the organizer. For a RaceDeck registration or payment concern, use <a href="/support/report" className="font-semibold text-orange-700 underline underline-offset-2">Contact Us</a> and include your registration number and transaction reference where available.</>,
  ] },
  { id: 'disputes', title: '27. Disputes and governing law', paragraphs: [
    'These Terms are governed by the laws of the Republic of the Philippines, subject to mandatory consumer protections and applicable jurisdiction rules. You may raise a concern with the organizer or RaceDeck as appropriate, and may contact a regulator or use any remedy available under law. These Terms do not require arbitration or restrict lawful access to a court or regulator.',
  ] },
  { id: 'updates', title: '28. Changes to these Terms', paragraphs: [
    'RaceDeck may update these Terms as services or legal requirements change. The version and date shown on this page identify the current text. Where required, RaceDeck will give notice or request renewed acceptance before applying a material change to an existing user relationship.',
  ] },
  { id: 'contact', title: '29. Contact', paragraphs: [
    <>For participant support about a registration, payment, or refund, use the public <a href="/contact" className="font-semibold text-orange-700 underline underline-offset-2">Contact Us form</a>, email <a href="mailto:recedecksupport@gmail.com" className="font-semibold text-orange-700 underline underline-offset-2">recedecksupport@gmail.com</a>, or call 0967 763 6730. Event-specific questions should be sent to the organizer using the event contact details. RaceDeck PH is operated by E-TERNAL SOFTWARE DEVELOPMENT SERVICES under the E-ternal Solutions brand at Blk 8 Lot 16 Paglaum Village, Brgy. Mansilingan, Bacolod City, Philippines.</>,
  ] },
  { id: 'legal-framework', title: '30. Applicable Philippine laws', paragraphs: [
    <>These Terms are subject to applicable Philippine law, including the <a href="https://lawphil.net/statutes/repacts/ra1992/ra_7394_1992.html" target="_blank" rel="noreferrer">Consumer Act of the Philippines (Republic Act No. 7394)</a>, the <a href="https://lawphil.net/statutes/repacts/ra2000/ra_8792_2000.html" target="_blank" rel="noreferrer">Electronic Commerce Act (Republic Act No. 8792)</a>, and the <a href="https://lawphil.net/statutes/repacts/ra2023/ra_11967_2023.html" target="_blank" rel="noreferrer">Internet Transactions Act (Republic Act No. 11967)</a> and applicable rules. The Privacy Policy addresses the Data Privacy Act of 2012 (Republic Act No. 10173). How specific rules apply depends on RaceDeck’s actual service and transaction model.</>,
  ] },
];

const linkClass = 'font-semibold text-orange-700 underline underline-offset-2 hover:text-orange-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600';

export default function TermsOfServicePage() {
  return (
    <LegalDocumentLayout
      eyebrow="Legal"
      title="Terms and Conditions"
      description="The terms for using RaceDeck PH to discover events, register participants, process payments, and manage race events."
      effectiveDate="December 16, 2026"
      updatedDate="December 16, 2026"
      draftNotice={<>RaceDeck PH is operated by E-TERNAL SOFTWARE DEVELOPMENT SERVICES under the E-ternal Solutions brand. Event registration, event operations, and event-specific refund terms are also governed by information disclosed by the independent event organizer.</>}
    >
      <nav aria-label="Terms and Conditions sections" className="mt-8 rounded-md bg-slate-50 p-4 sm:p-5">
        <h2 className="text-sm font-bold text-slate-900">On this page</h2>
        <ul className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">{sections.map((section) => <li key={section.id}><a className={linkClass} href={`#${section.id}`}>{section.title}</a></li>)}</ul>
      </nav>
      <p className="mt-4 text-xs text-slate-500">Version: <span className="font-semibold text-slate-700">{RACEDECK_TERMS_VERSION}</span></p>
      <div className="mt-8 space-y-8 sm:mt-10 sm:space-y-9">
        {sections.map((section) => <section key={section.id} id={section.id} aria-labelledby={`${section.id}-heading`} className="scroll-mt-24">
          <h2 id={`${section.id}-heading`} className="border-l-[3px] border-orange-500 pl-3 text-lg font-bold leading-7 text-[#111111] sm:text-xl">{section.title}</h2>
          <div className="mt-3 space-y-3 text-[15px] leading-[1.75] text-slate-600 sm:text-base">
            {section.paragraphs?.map((paragraph, index) => <p key={index} className="leading-7">{paragraph}</p>)}
            {section.bullets && <ul className="list-disc space-y-2 pl-5 leading-7 marker:text-orange-600">{section.bullets.map((item) => <li key={item}>{item}</li>)}</ul>}
          </div>
        </section>)}
      </div>
    </LegalDocumentLayout>
  );
}
