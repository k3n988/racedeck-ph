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
    'RaceDeck PH is a product of E-TERNAL SOFTWARE DEVELOPMENT SERVICES, a DTI-registered sole proprietorship that uses the E-ternal Solutions brand. RaceDeck decides how it handles platform account, authentication, security, support, and platform-operation information. Independent organizers decide why and how they collect event-specific registration information and are responsible for event eligibility, safety, communications, logistics, and results. An organizer is responsible for the information it controls; RaceDeck is responsible for the processing it controls. The parties may act as separate controllers or, for a specific activity, have processor or shared responsibilities as applicable to their actual decisions and agreements.',
    <>The business address is Blk 8 Lot 16 Paglaum Village, Brgy. Mansilingan, Bacolod City, Philippines. For a RaceDeck privacy request, use the <a href="/contact" className="font-semibold text-orange-700 underline underline-offset-2">Contact Us form</a> and enter Privacy request as the subject, or email <a href="mailto:racedecksupport@gmail.com" className="font-semibold text-orange-700 underline underline-offset-2">racedecksupport@gmail.com</a>. You may also call 0967 763 6730. The designated Data Protection Officer name and direct contact have not been supplied for this notice and must be confirmed before publication. For information an event organizer controls, contact that organizer using the event contact details.</>,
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
    'Technical and support information, including details you submit through a support request, selected platform and organization activity records, and email delivery events reported by providers. RaceDeck does not maintain one comprehensive security log that records every access or action.',
    'Selected account, event, registration, organization, and staff activity records. Administrative audit entries can include the acting account and role, organization or event, action, affected record reference, and time. Technical and provider delivery logs may also be generated. RaceDeck does not record every page view or every staff read as an audit entry.',
    'Ticket and verification information, including a registration QR code and signed token used for race-kit lookup, race-kit claim records, and certificate references and verification tokens.',
    'Organizer verification information provided for an organizer account, such as business, contact, and payment profile details. Access is limited to the platform workflows that need it.',
  ] },
  { id: 'sources', title: '3. Where information comes from', paragraphs: [
    'We receive information directly from participants, account holders, and organizers; from event forms and platform activity; from PayMongo when it processes a checkout or sends a payment or refund update; and from a participant’s event organizer when the organizer enters or updates information for event operations. Technical logs are generated when the platform is used.',
  ] },
  { id: 'purposes', title: '4. How and why information is used', paragraphs: [
    'Information is used to create and secure accounts; publish event listings; reserve and manage registration slots; calculate and display the amount due; initiate and verify payment; send confirmations and event notices; look up registration tickets and record race-kit claims; issue and verify certificates; manage bibs and results; support organizers and participants; reconcile payments and refunds; prevent abuse; and meet legal obligations.',
    'The appropriate lawful basis depends on the activity and the responsible personal information controller. It may include steps requested before a contract or performance of a service, a legal obligation, protection of vital interests, consent where applicable, or a properly assessed legitimate interest. The applicable basis should be explained for the activity. A general acknowledgment of this Policy is not consent to every use.',
  ] },
  { id: 'sensitive', title: '5. Health and other sensitive information', paragraphs: [
    'An event may ask for health or other sensitive information only where the organizer has a stated event purpose and an applicable lawful basis. Event questions should be limited to information reasonably needed for that purpose, and the organizer should identify the purpose, recipients, and whether an answer is required before collection. The registration flow requires a separate consent action before a health answer can be submitted and records a consent version, purpose, and time. That action is separate from waiver acceptance, Terms acceptance, and acknowledgment of this Policy; it does not authorize marketing or unrelated use.',
    'The organizer determines why event-specific sensitive information is needed and which authorized personnel may access it. Do not submit health details that the event does not request. If an answer is optional, you may leave it blank; declining required information may prevent registration where the event cannot safely or lawfully accept it. RaceDeck’s consent control does not by itself establish that an organizer’s question is necessary or that consent is the correct lawful basis in every circumstance. You may ask to withdraw consent through the privacy request channel in Section 13; withdrawal does not undo processing already carried out lawfully or remove records that must be retained for a legal or event-safety reason.',
  ] },
  { id: 'registration', title: '6. Registration and event participation', paragraphs: [
    'RaceDeck uses registration details to reserve a requested category while payment is pending, calculate checkout amounts, and confirm or update registration after payment status is verified. The event organizer and authorized staff can access the event information needed to administer registration, participant communications, race kits, bibs, safety, and results. The organizer is responsible for its event-specific collection, instructions, and use of participant information.',
    'Provide an emergency contact only after telling that person their name and contact details will be shared with the event organizer for the disclosed event-safety purpose. Organizers should limit access to personnel who need the details for that purpose and should not reuse them for unrelated marketing or routine contact.',
    'A parent or legal guardian must complete or authorize a minor participant’s registration where the event rules or applicable law require it. Organizers set and communicate event age and guardian requirements. RaceDeck records the registration and consent actions submitted through the flow but does not independently verify legal guardianship in every case; the responsible adult and organizer must ensure authorization is valid.',
  ] },
  { id: 'payments', title: '7. Payments and payment providers', paragraphs: [
    'When configured, PayMongo Hosted Checkout collects payment credentials and processes payment through the selected method. RaceDeck receives transaction references, payment status, and related details through checkout and provider notifications to connect a payment to a registration, confirm the registration, reconcile an allocation, and review refunds or errors. The payment provider handles payment credentials under its own privacy terms.',
    'Participant event registration is a one-time payment and is not automatically renewed. RaceDeck does not currently offer recurring participant registration billing.',
    'The checkout may separately show the event registration fee, the RaceDeck administration fee for platform and registration services (currently ₱30 per successful registration; the fee displayed at checkout is the amount that applies), any payment processing charge payable by the participant, delivery, discounts, and selected merchandise or add-ons. Applicable charges and the total payable must be shown before you confirm payment. A payment processing fee is not automatically charged to a participant; any such charge must be permitted and disclosed before payment.',
    'Where linked-account automatic allocation applies to a transaction, the payment provider allocates the applicable event registration proceeds to the organizer, the RaceDeck administration fee to RaceDeck, and the applicable processing fee to the provider. Allocation instructions are distinct from settlement or payout to a bank account; the provider and receiving financial institutions determine settlement status and timing.',
  ] },
  { id: 'sharing', title: '8. Organizers and other recipients', paragraphs: [
    'Information is shared only as needed for the relevant service with the independent event organizer and its authorized staff; Supabase for authentication, database, and file storage; Vercel when used for application hosting and deployment; PayMongo for hosted checkout and payment/refund processing; Amazon Simple Email Service (Amazon SES) for queued transactional email; and Amazon Simple Notification Service (Amazon SNS) for SES delivery, bounce, complaint, delay, and suppression notifications. Information may also be disclosed to public authorities when required by law.',
    'Organizers may receive transaction references, payment status, and amounts relevant to their event registrations and proceeds. RaceDeck shares organizer verification and linked-account information with the payment provider as needed to establish or administer payment allocation, and may use provider settlement information to reconcile records and respond to payment inquiries. Access is limited to the parties and personnel who need the information for these purposes.',
    'Organizers receive event-specific participant information needed to run their events and are responsible for handling it lawfully. Access by organizer staff is limited by active organization membership, role permissions, event access, and the information needed for their work. Database row-level security applies to supported direct database access; server routes that use privileged database access must perform their own authentication, organization, event, and permission checks. Private contact details, health answers, emergency contact details, and payment credentials are not included in the public results fields described below.',
    'RaceDeck records selected organization and event changes in an immutable audit history with actor and role snapshots, organization/event references, action, and time. Registration activity also records selected workflow changes such as race-kit claims. These records support accountability and investigations, but not every page view, read, or export is logged as an audit event. Access to participant information should be limited to authorized staff and should not be shared outside the event team except as disclosed or required by law.',
  ] },
  { id: 'results', title: '9. Public race results', paragraphs: [
    'An organizer may publish event results through RaceDeck. The public results view may show a participant display name, bib, category or division, finish time, ranking, and result status for a published result. The organizer is responsible for reviewing and authorizing its publication and correcting event result data. Registration email, phone, address, emergency contact, health answers, and private payment details are not returned as public result fields.',
    'A confirmed participant can download a registration ticket after signing in. Its QR code contains a registration reference and signed token used by authorized event staff to look up an eligible registration and record a race-kit claim. Treat the ticket and QR code as private because someone with access may use them in the event claiming workflow. Claim records include the registration and claim details and are available to the authorized event organization.',
    'An issued certificate can be accessed through its verification token. Anyone with the certificate link may retrieve the certificate PDF, which can display the participant name, event, category, event date, bib, finish time or rank, organizer, and certificate reference, depending on what the organizer issued. Organizers are responsible for the accuracy of the certificate information and for revoking an incorrect or invalid certificate. Share certificate links only as intended.',
  ] },
  { id: 'cookies', title: '10. Cookies', paragraphs: [
    'RaceDeck uses essential cookies and similar browser storage needed to maintain authenticated sessions, protect account access, and support security functions. These are not used for advertising or third-party audience tracking. Blocking essential cookies may prevent sign-in or other authenticated features from working. RaceDeck does not use Google Analytics or Meta Pixel, and the public website does not display an analytics consent banner or preference control.',
  ] },
  { id: 'storage', title: '11. Storage, security, and international processing', paragraphs: [
    'RaceDeck uses Supabase for authentication, database, and file storage; Vercel when used for application hosting and deployment; PayMongo for hosted payment processing; Amazon SES to send queued transactional email; and Amazon SNS to deliver SES feedback events to RaceDeck. Provider processing locations depend on the service and configuration, including the AWS Region configured for SES/SNS. RaceDeck does not claim that all information is stored only in the Philippines. Provider terms and privacy notices also apply to their processing.',
    'RaceDeck uses authenticated sessions, role-based permission checks, organization and event scoping, and database access controls including row-level security where configured. Some server-side operations use elevated database access that bypasses row-level security and rely on server routes to authenticate and authorize each operation. Organization audit records capture selected administrative changes, not every read. No online system can be guaranteed completely secure. RaceDeck and each organizer are responsible for maintaining safeguards appropriate to the information and processing they control.',
  ] },
  { id: 'retention', title: '12. Retention and deletion', paragraphs: [
    'RaceDeck retains information for service and event administration, payment reconciliation, security, support, dispute handling, and applicable legal or accounting obligations. Access and retention needs differ for account profiles, registrations, payment records, audit/activity records, certificates, support cases, and provider delivery events. RaceDeck does not currently publish a single approved retention period for all of these records. Records should be securely deleted or de-identified when no longer needed, subject to legal obligations, unresolved claims, and backup cycles. RaceDeck must approve and publish a category-specific retention schedule before production release.',
  ] },
  { id: 'rights', title: '13. Your privacy rights and requests', paragraphs: [
    'Subject to the Data Privacy Act and its lawful limits, you may request information about processing, access or correction of your personal information, object to certain processing, request blocking or deletion where the legal conditions apply, request portability where applicable, and file a complaint or seek other remedies allowed by law. RaceDeck or the organizer may ask for reasonable information to verify your identity and locate the record. A request affecting event registration information may need to be handled by the event organizer that controls it. Some records may need to be retained for payment, safety, legal, accounting, audit, or claims-related duties.',
    <>For a privacy request, correction, consent withdrawal, or account deletion request, use the <a href="/contact" className="font-semibold text-orange-700 underline underline-offset-2">Contact Us form</a> and enter the request type as the subject, or email <a href="mailto:racedecksupport@gmail.com" className="font-semibold text-orange-700 underline underline-offset-2">racedecksupport@gmail.com</a>. Include the account email and enough information to identify the relevant event or record; do not include passwords, full payment credentials, or unnecessary health information. RaceDeck will verify the request, route event-controlled data requests to the organizer where appropriate, and explain any legal or operational retention limit. Account deletion is not currently self-service; a request is reviewed and handled manually. A deletion request may not erase payment, audit, event-safety, or other records that must lawfully be retained. For a payment or refund issue, use the <a href="/support/report" className="font-semibold text-orange-700 underline underline-offset-2">support form</a> and select Payment or Refund. You may also contact the event organizer using its event contact details.</>,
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
    <>For a platform privacy question or data-subject request, use <a href="/contact" className="font-semibold text-orange-700 underline underline-offset-2">Contact Us</a> and enter Privacy request as the subject, email <a href="mailto:racedecksupport@gmail.com" className="font-semibold text-orange-700 underline underline-offset-2">racedecksupport@gmail.com</a>, or call 0967 763 6730. The designated Data Protection Officer name and direct contact details remain unconfirmed and must be added before this notice is approved for production. For event-specific processing, contact the event organizer. You may also contact the <a href="https://privacy.gov.ph/" target="_blank" rel="noreferrer" className="font-semibold text-orange-700 underline underline-offset-2">National Privacy Commission</a>. E-TERNAL SOFTWARE DEVELOPMENT SERVICES operates RaceDeck PH under the E-ternal Solutions brand from Blk 8 Lot 16 Paglaum Village, Brgy. Mansilingan, Bacolod City, Philippines.</>,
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
          <p><span className="font-semibold text-slate-700">Last updated:</span> December 20, 2026</p>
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
