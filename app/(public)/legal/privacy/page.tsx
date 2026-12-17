import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { LegalDocumentShell } from '@/components/legal/legal-document-layout';

export const metadata: Metadata = {
  title: 'Privacy Policy | RaceDeck PH',
  description: 'How RaceDeck PH and independent event organizers handle personal information for race event discovery, registration, payments, and event operations.',
};

type Section = { id: string; title: string; paragraphs: ReactNode[]; bullets?: string[] };
const sections: Section[] = [
  { id: 'scope', title: '1. About this policy', paragraphs: [
    'This Privacy Policy explains how RaceDeck PH handles information when you visit the platform, create an account, register for an event, make a payment, or use organizer services. Event organizers may provide a separate event privacy notice for their own activities. Read that notice as well as this one.',
    'RaceDeck PH is a product of E-TERNAL SOFTWARE DEVELOPMENT SERVICES, a DTI-registered sole proprietorship that uses the E-ternal Solutions brand. RaceDeck provides technology for independent event organizers and participants. The organizer is responsible for its event operations and for the information it decides to collect for its event. RaceDeck is responsible for processing it controls, including platform accounts, security, and support. The parties may have different controller or processor roles for different activities.',
    'The business address is Blk 8 Lot 16 Paglaum Village, Brgy. Mansilingan, Bacolod City, Philippines. For RaceDeck privacy requests, use the Contact Us form and select “Privacy or data request,” email racedecksupport@gmail.com, or call 0967 763 6730. For information an event organizer controls, contact that organizer using its event contact details.',
  ] },
  { id: 'information', title: '2. Information we handle', paragraphs: [
    'The information collected depends on the feature you use and the event form configured by its organizer. Forms identify fields required to submit a registration. Do not submit information that an event form does not request.',
  ], bullets: [
    'Account and organizer information, such as name, email, profile details, role, organization membership, and account activity.',
    'Registration information, such as participant name, email, mobile number, date of birth, gender when requested, address, event and category, registration status, team or club, clothing size, and organizer-configured answers.',
    'Emergency contact information, such as the contact person’s name, relationship, and phone number, when requested by an event.',
    'Health or other sensitive information, only when an organizer configures relevant event questions and you submit an answer.',
    'Event operations information, such as waiver acceptance and version, race-kit choices and claiming records, bib assignments, results, and certificate eligibility or issuance.',
    'Payment and transaction information, such as amount, currency, status, payment method, gateway references, receipt details, and refund or reconciliation records. Where applicable, this may also include organizer verification details, linked payment account identifiers, allocation records, settlement status, and related transaction references. Payment credentials are entered on the payment provider’s checkout; RaceDeck receives transaction and status information needed for registration, reconciliation, and support.',
    'Technical and support information, such as security logs and the details you submit through a support request.',
    'Organizer verification information provided for an organizer account, such as business, contact, and payment profile details. Access is limited to the platform workflows that need it.',
  ] },
  { id: 'sources', title: '3. Where information comes from', paragraphs: [
    'We receive information directly from participants, account holders, and organizers; from event forms and platform activity; from PayMongo when it processes a checkout or sends a payment or refund update; and from a participant’s event organizer when the organizer enters or updates information for event operations. Technical logs are generated when the platform is used.',
  ] },
  { id: 'purposes', title: '4. How and why information is used', paragraphs: [
    'Information is used to create and secure accounts; publish event listings; reserve and manage registration slots; calculate and display the amount due; initiate and verify payment; send confirmations and event notices; manage race kits, bibs, results, and certificates; support organizers and participants; reconcile payments and refunds; prevent abuse; and meet legal obligations.',
    'The appropriate lawful basis depends on the activity and the responsible personal information controller. It may include steps requested before a contract or performance of a service, a legal obligation, protection of vital interests, consent where applicable, or a properly assessed legitimate interest. The applicable basis should be explained for the activity. A general acknowledgment of this Policy is not consent to every use.',
  ] },
  { id: 'sensitive', title: '5. Health and other sensitive information', paragraphs: [
    'An event may ask health questions for event safety or emergency response. Such questions should be limited to information reasonably needed for a stated event purpose. When you submit a health answer, the registration flow asks for separate consent and records that action with the notice version, purpose, and time. This consent is separate from acceptance of an event waiver, the platform Terms, and acknowledgment of this Policy. Do not use this consent to authorize marketing or unrelated use.',
    'The event organizer determines why it needs event-specific answers and who among its authorized event personnel needs access. Before using health questions, the organizer must provide a clear purpose, identify recipients and any required answer, and establish an applicable lawful basis. If an answer is optional, you may leave it blank. RaceDeck’s consent control does not by itself establish that an organizer’s question is necessary or that consent is the correct lawful basis in every circumstance.',
  ] },
  { id: 'registration', title: '6. Registration and event participation', paragraphs: [
    'RaceDeck uses registration details to reserve a requested category while payment is pending, calculate checkout amounts, and confirm or update registration after payment status is verified. The event organizer and authorized staff can access the event information needed to administer registration, participant communications, race kits, bibs, safety, and results. The organizer is responsible for its event-specific collection, instructions, and use of participant information.',
    'Emergency contact details should be used for the disclosed event-safety purpose. Please tell the person you name that you are providing their details. The event organizer should limit access and use to the disclosed purpose and establish an appropriate basis for handling that person’s information.',
  ] },
  { id: 'payments', title: '7. Payments and payment providers', paragraphs: [
    'When configured, PayMongo Hosted Checkout collects payment credentials and processes payment through the selected method. RaceDeck receives transaction references, payment status, and related details through checkout and provider notifications to connect a payment to a registration, confirm the registration, reconcile an allocation, and review refunds or errors. The payment provider handles payment credentials under its own privacy terms.',
    'Participant event registration is a one-time payment and is not automatically renewed. RaceDeck does not currently offer recurring participant registration billing.',
    'The checkout may separately show the event registration fee, the RaceDeck administration fee for platform and registration services (currently ₱30 per successful registration; the fee displayed at checkout is the amount that applies), any payment processing charge payable by the participant, delivery, discounts, and selected merchandise or add-ons. Applicable charges and the total payable must be shown before you confirm payment. A payment processing fee is not automatically charged to a participant; any such charge must be permitted and disclosed before payment.',
    'Where linked-account automatic allocation applies to a transaction, the payment provider allocates the applicable event registration proceeds to the organizer, the RaceDeck administration fee to RaceDeck, and the applicable processing fee to the provider. Allocation instructions are distinct from settlement or payout to a bank account; the provider and receiving financial institutions determine settlement status and timing.',
  ] },
  { id: 'sharing', title: '8. Organizers and other recipients', paragraphs: [
    'Information is shared only as needed for the relevant service with the independent event organizer and authorized staff; payment service providers for checkout, linked payment accounts, allocation, settlement status, and payment/refund processing; Supabase for authentication, database, and file storage; Resend for transactional email when configured; and authorized RaceDeck personnel handling platform administration, support, security, or finance. Google Analytics or Meta Pixel may load on event pages only after you choose “Allow analytics” when an organizer has configured an identifier. Information may also be disclosed to public authorities when required by law.',
    'Organizers may receive transaction references, payment status, and amounts relevant to their event registrations and proceeds. RaceDeck shares organizer verification and linked-account information with the payment provider as needed to establish or administer payment allocation, and may use provider settlement information to reconcile records and respond to payment inquiries. Access is limited to the parties and personnel who need the information for these purposes.',
    'Organizers receive event-specific participant information needed to run their events and are responsible for handling it lawfully. Private contact details, health answers, emergency contact details, and payment credentials are not included in the public results fields described below.',
  ] },
  { id: 'results', title: '9. Public race results', paragraphs: [
    'An organizer may publish event results through RaceDeck. The public results view may show a participant display name, bib, category or division, finish time, ranking, and result status for a published result. The organizer is responsible for reviewing and authorizing its publication and correcting event result data. Registration email, phone, address, emergency contact, health answers, and private payment details are not returned as public result fields. Contact the organizer about an event result or use the RaceDeck support form for a platform concern.',
  ] },
  { id: 'cookies', title: '10. Cookies and analytics', paragraphs: [
    'Essential cookies maintain signed-in sessions and security functions. On event pages, optional Google Analytics or Meta Pixel scripts load only after you select “Allow analytics.” Your choice is stored in browser local storage under an analytics preference. Selecting “Decline” prevents those optional scripts from loading. The preference applies to that browser; clearing its site storage resets it. Organizers control whether an analytics identifier is configured for their event.',
  ] },
  { id: 'storage', title: '11. Storage, security, and international processing', paragraphs: [
    'RaceDeck uses Supabase for authentication, database, and file storage; PayMongo for hosted payment processing; and Resend for transactional email when configured. Optional analytics providers may receive information after consent as described above. These providers may process information in locations outside the Philippines depending on their service and configuration. RaceDeck does not claim that all information is stored only in the Philippines.',
    'RaceDeck uses application authentication, role-based access, and database access controls, including Row Level Security where configured. Authorized server workflows may also access records to perform permitted platform functions. No online system can be guaranteed completely secure. The business must maintain appropriate administrative, physical, and technical safeguards and incident response procedures for the information it handles.',
  ] },
  { id: 'retention', title: '12. Retention and deletion', paragraphs: [
    'Information is retained only as long as needed for the disclosed service, event administration, payment reconciliation, security, dispute handling, and applicable legal or accounting obligations. When it is no longer needed, it should be securely deleted or de-identified, subject to lawful retention requirements and backup cycles. Different record categories may require different retention periods.',
  ] },
  { id: 'rights', title: '13. Your privacy rights and requests', paragraphs: [
    'Subject to the Data Privacy Act and its lawful limits, you may ask to be informed about processing; request access to or correction of your information; object to certain processing; request blocking, erasure, or destruction where the legal conditions apply; request portability where applicable; and file a complaint or seek other remedies allowed by law. We may ask for reasonable information to verify identity and locate a record. Some requests may be limited by event, financial, safety, legal, or claims-related duties.',
    'For event registration information, contact the event organizer using the event’s contact details. For a RaceDeck platform or account concern, use the public Contact Us form and select Account; for a payment or refund concern, select Payment or Refund. Include your registration number when your request relates to a registration. Do not submit health or other sensitive information unless it is necessary to identify the issue.',
    <>You may also consult the National Privacy Commission’s <a href="https://privacy.gov.ph/data-subject-rights/" target="_blank" rel="noreferrer" className="font-semibold text-orange-700 underline underline-offset-2">data subject rights</a>, <a href="https://privacy.gov.ph/the-right-to-be-informed/" target="_blank" rel="noreferrer" className="font-semibold text-orange-700 underline underline-offset-2">right to be informed</a>, and <a href="https://privacy.gov.ph/implementing-rules-regulations-data-privacy-act-2012/" target="_blank" rel="noreferrer" className="font-semibold text-orange-700 underline underline-offset-2">Implementing Rules and Regulations</a>.</>,
  ] },
  { id: 'minors', title: '14. Children and participants who are minors', paragraphs: [
    'Event eligibility rules may differ. A parent or legal guardian must complete or authorize a minor’s registration where required by law or the event’s rules. The organizer is responsible for communicating its age requirements and any event-specific guardian authorization. Do not submit a minor’s information unless the required parent or guardian has authorized the registration and the event accepts the participant.',
  ] },
  { id: 'incidents', title: '15. Data incidents', paragraphs: [
    'RaceDeck and the relevant event organizer will assess and respond to suspected personal data incidents affecting information they control. Where applicable legal conditions are met, the responsible personal information controller will notify the National Privacy Commission and affected individuals within the timeframe required by law, including the 72-hour notification period for qualifying breaches. The parties will coordinate where an incident involves shared processing.',
  ] },
  { id: 'changes', title: '16. Changes to this Policy', paragraphs: [
    'We may update this Policy when platform features, data practices, service providers, or legal requirements change. The updated date shown above identifies the current version. Where a change materially affects users, RaceDeck will provide notice or seek renewed consent when required.',
  ] },
  { id: 'contact', title: '17. Privacy questions and complaints', paragraphs: [
    <>For a platform privacy question or data-subject request, use <a href="/contact" className="font-semibold text-orange-700 underline underline-offset-2">Contact Us</a> and select “Privacy or data request,” email <a href="mailto:racedecksupport@gmail.com" className="font-semibold text-orange-700 underline underline-offset-2">racedecksupport@gmail.com</a>, or call 0967 763 6730. For event-specific processing, contact the event organizer. You may also contact the National Privacy Commission through its official website. E-TERNAL SOFTWARE DEVELOPMENT SERVICES operates RaceDeck PH under the E-ternal Solutions brand from Blk 8 Lot 16 Paglaum Village, Brgy. Mansilingan, Bacolod City, Philippines.</>,
  ] },
];

const linkClass = 'font-semibold text-orange-700 underline underline-offset-2 hover:text-orange-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600';

export default function PrivacyPolicyPage() {
  return (
    <LegalDocumentShell>
      <header className="border-b border-slate-200 pb-8 text-center sm:pb-10">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-orange-600">Privacy</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#111111] sm:text-4xl">Privacy Policy</h1>
        <p className="mx-auto mt-4 max-w-2xl text-sm leading-7 text-slate-600 sm:text-base">How RaceDeck PH and event organizers handle personal information for race registration and event operations.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-x-6 gap-y-1 text-xs text-slate-500 sm:text-sm">
          <p><span className="font-semibold text-slate-700">Effective:</span> December 16, 2026</p>
          <p><span className="font-semibold text-slate-700">Last updated:</span> December 16, 2026</p>
        </div>
      </header>
      <aside role="note" className="mt-7 border-l-4 border-orange-500 bg-orange-50 px-4 py-3 text-sm leading-6 text-slate-700">
        RaceDeck PH is operated by E-TERNAL SOFTWARE DEVELOPMENT SERVICES under the E-ternal Solutions brand. Event organizers are independent businesses responsible for their own events and event-specific data practices.
      </aside>
      <nav aria-label="Privacy Policy sections" className="mt-8 rounded-md bg-slate-50 p-4 sm:p-5">
        <h2 className="text-sm font-bold text-slate-900">On this page</h2>
        <ul className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {sections.map((section) => <li key={section.id}><a className={linkClass} href={`#${section.id}`}>{section.title}</a></li>)}
        </ul>
      </nav>
      <div className="mt-8 space-y-8 sm:mt-10 sm:space-y-9">
        {sections.map((section) => <section key={section.id} id={section.id} aria-labelledby={`${section.id}-heading`} className="scroll-mt-24">
          <h2 id={`${section.id}-heading`} className="border-l-[3px] border-orange-500 pl-3 text-lg font-bold leading-7 text-[#111111] sm:text-xl">{section.title}</h2>
          <div className="mt-3 space-y-3 text-[15px] leading-[1.75] text-slate-600 sm:text-base">
            {section.paragraphs.map((paragraph, index) => <p key={index} className="leading-7">{paragraph}</p>)}
            {section.bullets && <ul className="list-disc space-y-2 pl-5 leading-7 marker:text-orange-600">{section.bullets.map((item) => <li key={item}>{item}</li>)}</ul>}
          </div>
        </section>)}
      </div>
    </LegalDocumentShell>
  );
}
