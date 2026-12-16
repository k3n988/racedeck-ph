import type { Metadata } from 'next';
import { LegalDocumentLayout } from '@/components/legal/legal-document-layout';
import { RACEDECK_TERMS_VERSION } from '@/lib/legal/document-versions';

export const metadata: Metadata = {
  title: 'Terms of Service | RaceDeck PH',
  description: 'The terms and conditions governing your access to and use of the RaceDeck platform and its services.',
  robots: { index: false, follow: true },
};

const sections = [
  { id: 'acceptance', title: '1. Acceptance of these terms', paragraphs: [
    'These Terms of Service govern access to and use of the RaceDeck platform and services. Read them before using a feature that requires agreement. Where RaceDeck presents an affirmative acceptance control, you accept by selecting it; account creation, event registration, and use of a particular service may also be subject to additional terms presented for that activity. A Privacy Policy acknowledgment, event waiver, health-data consent, and optional marketing choice are separate from acceptance of these Terms.',
    'If you do not agree to terms required for a service, do not accept them or continue with that service. Event-specific terms and organizer-provided waivers apply only as disclosed and do not replace these platform terms.',
  ] },
  { id: 'about', title: '2. About RaceDeck', paragraphs: [
    'RaceDeck is a digital event registration and management platform designed to connect participants with independent event organizers. Depending on the feature and event configuration, the Platform supports event discovery and registration, event setup and review, participant administration, payment facilitation, race-kit and bib workflows, results, and electronic certificates.',
    '“RaceDeck PH” is the product name displayed in the application. The registered business operator and its address have not been verified for this draft. This document does not identify E-TERNAL SOFTWARE DEVELOPMENT SERVICES as the operator because that legal relationship has not been confirmed.',
  ] },
  { id: 'definitions', title: '3. Definitions', bullets: [
    '“RaceDeck” means the operator of the Platform, once identified by the business owner in the final version of these Terms.',
    '“Platform” means RaceDeck websites, applications, APIs, and related services made available under the RaceDeck name.',
    '“Participant” means a person who views, registers for, or takes part in an Event through the Platform.',
    '“Event Organizer” means the organization or person that creates, promotes, and operates an Event listed through the Platform.',
    '“Organizer Staff” means people an Event Organizer authorizes to use assigned organizer tools and event data.',
    '“Event” means a race or other activity listed or managed through the Platform.',
    '“Registration Fee” means the event/category price shown to the Participant before checkout, including any clearly disclosed early-bird pricing or discount.',
    '“Platform Service Fee” means a separately identified fee, if any, charged for using RaceDeck registration services and disclosed before payment.',
    '“Payment Provider” means a third party that processes or facilitates a payment method offered at checkout.',
    '“User Content” means event details, logos, banners, images, text, results, and other materials submitted by a user.',
  ] },
  { id: 'eligibility', title: '4. Eligibility and accounts', paragraphs: [
    'Use the Platform only if you can lawfully enter into the applicable agreement. Provide accurate information and update it when it changes. Keep account credentials confidential, use reasonable security measures, and promptly report suspected unauthorized access through a verified RaceDeck support channel once that channel is supplied.',
    'A Participant who is a minor may register only where the Event permits it and any required parent or legal guardian authorization has been obtained. Event-specific eligibility and authorization requirements must be reviewed with the organizer. The Platform’s age and guardian verification controls have not been verified as a complete process; no age restriction or verification method is promised here.',
  ] },
  { id: 'roles', title: '5. Platform role and independent events', paragraphs: [
    'RaceDeck supplies technology for features that are made available on the Platform. Event Organizers are generally responsible for planning, promoting, and delivering their Events and for services they control, including course operations, permits, medical arrangements, race-kit distribution, and event communications. RaceDeck may perform platform, review, payment-facilitation, or support functions as configured.',
    'An event listing or RaceDeck review decision is not a legal certification, endorsement, or guarantee of an Event’s safety, quality, accuracy, or successful completion. This description does not remove any contractual or statutory responsibility RaceDeck has for services it provides or controls.',
  ] },
  { id: 'registration', title: '6. Participant registration', paragraphs: [
    'When registering, provide accurate required information, select the intended category, review the event schedule, eligibility rules, prices, inclusions, and other requirements, and complete the steps shown in checkout. A Participant must separately review and accept an Event Organizer’s waiver when the Event requires one. Event waivers are not these Terms.',
    'A place is not guaranteed merely because a form was started or submitted. Registration status depends on the applicable event/category availability and the confirmation requirements shown in the registration and payment flow. The Platform may show pending, failed, or confirmed states while payment and registration records are processed or verified.',
  ] },
  { id: 'fees', title: '7. Registration fees and disclosed charges', paragraphs: [
    'Registration prices may differ by Event, category, registration period, early-bird offer, discount, or additional service. Review the checkout summary before confirming payment. Applicable charges must be displayed before payment is confirmed.',
    'The checkout may distinguish the organizer’s Registration Fee, a RaceDeck Platform Service Fee, Payment Provider processing charges, and other disclosed amounts. The amount and party responsible for each charge depend on the Event and commercial configuration shown at checkout. No universal fee amount or allocation is stated in these Terms. Do not proceed if the checkout does not clearly show the amount due; contact the organizer or support using the contact details presented for that transaction.',
  ] },
  { id: 'payments', title: '8. Payments and transaction processing', paragraphs: [
    'Checkout uses the Payment Provider and payment methods displayed for the transaction. The application currently integrates PayMongo; the methods available can vary. A Payment Provider may apply its own terms and privacy notice. RaceDeck is not represented by these Terms as a bank, electronic money issuer, or licensed payment service provider.',
    'A transaction can be successful, pending, or failed while provider responses are processed and verified. Keep transaction references and receipts. Do not submit a payment again while the first transaction is unresolved; check its status or contact support to reduce duplicate-payment risk. Report an unauthorized or suspicious transaction promptly to the Payment Provider and the relevant organizer/RaceDeck support channel.',
    'Payment disputes, chargebacks, duplicate payments, or amount mismatches may require review of provider records and registration details. A chargeback does not determine the underlying refund or consumer rights. The specific review and escalation contacts have not been verified for this draft.',
  ] },
  { id: 'refunds', title: '9. Cancellations, refunds, and transaction corrections', paragraphs: [
    'Participant cancellation and refund eligibility may depend on the Event Organizer’s disclosed event policy, the reason for the request, payment status, applicable provider rules, and applicable law. Submit a request to the organizer through its event contact or the support channel shown for the transaction. RaceDeck may facilitate a refund workflow when available, but the organizer may control event cancellation decisions and refund approval; a Payment Provider processes the actual payment movement.',
    'Duplicate or erroneous charges, failed transactions, and event cancellations or postponements should be reported with the transaction reference. The responsible party should investigate and communicate the next steps. These Terms do not impose a blanket non-refundable rule, promise a refund outcome, or state an unverified processing deadline. Registration and Platform Service Fee treatment must be disclosed in the applicable checkout and event policy and remains subject to applicable consumer remedies.',
    'RaceDeck has not verified a single platform-wide cancellation policy, refund period, or fee-refund rule. Those details must be approved by the business owner and disclosed before checkout before this section can be finalized.',
  ] },
  { id: 'event-changes', title: '10. Event postponement, cancellation, and changes', paragraphs: [
    'An Event Organizer controls operational decisions for its Event and should promptly communicate material changes to date, venue, schedule, availability, or delivery to registered Participants. Review communications and the Event’s disclosed policy for the options available. RaceDeck may display updates supplied by the organizer.',
    'Weather, emergencies, government restrictions, safety concerns, or other circumstances beyond reasonable control can affect an Event. Any cancellation, postponement, refund, or alternative arrangements remain subject to the disclosed Event policy, the parties’ responsibilities, and applicable law. Nothing here removes a refund right or legal remedy that cannot lawfully be excluded.',
  ] },
  { id: 'organizer-duties', title: '11. Event Organizer responsibilities', paragraphs: [
    'An Event Organizer is responsible for the lawful planning, promotion, management, and delivery of its Event and should provide complete, accurate, and current event information. Its responsibilities include appropriate permits and authorizations; safety, course, and medical arrangements; eligibility, category and capacity rules; schedules and location details; participant communications; event-specific waivers; race-kit and bib fulfillment; results accuracy; certificate eligibility; and handling event-related complaints and any refunds it approves.',
    'Organizers must use participant information only for authorized event purposes, limit staff access, and comply with applicable privacy and consumer laws. Organizers must have the rights and permissions necessary to submit and display banners, logos, photographs, and other User Content. RaceDeck may request information or corrections relevant to the listing and may restrict a listing as described below.',
  ] },
  { id: 'staff', title: '12. Organizer accounts and staff', paragraphs: [
    'An Event Organizer controls who it invites or authorizes as Organizer Staff and is responsible for assigning appropriate access, reviewing activity, and promptly removing access when a person is no longer authorized. Staff may use only the tools and event data permitted by their assigned role.',
    'No user may access another organization’s events, participants, payments, or personal information without authorization. Organizers and staff must not share accounts to bypass role controls or use information for unrelated purposes.',
  ] },
  { id: 'review', title: '13. Event submission, review, and publication', paragraphs: [
    'The Platform supports event preparation and review states that include drafts, submission for review, requested changes, approval or rejection, publication, and archival or other lifecycle states. The exact available transitions depend on the event and administrative workflow.',
    'RaceDeck may request corrections, decline or restrict publication, or take down an event for legitimate platform, safety, legal, accuracy, security, or policy reasons. Approval only means an event passed the applicable platform review at that time; it does not certify permits, safety, quality, or legal compliance and is not an endorsement.',
  ] },
  { id: 'payouts', title: '14. Organizer proceeds and financial arrangements', paragraphs: [
    'Registration proceeds, Platform Service Fees, Payment Provider charges, refunds, chargebacks, reconciliation, account verification, and taxes may affect amounts payable to an organizer. The applicable commercial arrangement and transaction records control the calculation. Organizers remain responsible for their tax and legal obligations.',
    'The application contains payout profile and frequency fields, but no generally applicable payout schedule, settlement method, or guaranteed release timing has been verified. Payout methods, schedules, reserves, deductions, and negotiated rates must be established in an applicable Organizer Service Agreement or other written arrangement; these Terms do not promise a payout date or authorize forfeiture of organizer funds.',
  ] },
  { id: 'race-operations', title: '15. Race kits, bibs, results, and certificates', paragraphs: [
    'The Platform may record race-kit selections or claiming status and bib assignments. The Event Organizer is responsible for physical kit distribution, identity checks, and authorized claiming procedures under the Event’s disclosed rules. A digital claim record shows the status recorded in RaceDeck; it is not itself proof that an item was physically received.',
    'Organizers may submit and manage race results, which may be based on information they provide or timing services they use. RaceDeck does not independently verify finishing times through the features reviewed for this draft. Participants should raise inaccuracies with the organizer using the Event’s support details.',
    'An organizer may configure and issue electronic certificates subject to its eligibility rules. A Certificate of Participation is not necessarily a Certificate of Completion or Finisher Certificate. Registration confirmation or race-kit claiming alone is not proof that a Participant completed a race.',
  ] },
  { id: 'waivers-risk', title: '16. Event waivers and participation risks', paragraphs: [
    'Running and other physical activities involve inherent risks, which can include injury, illness, weather exposure, or property loss. Review the Event’s safety instructions and the organizer-provided event waiver before participating. Event waivers are separate agreements and may describe event-specific risks and responsibilities.',
    'These Terms are not an unrestricted waiver of liability, do not replace appropriate safety measures, and do not exclude statutory consumer protections or liability that cannot lawfully be excluded.',
  ] },
  { id: 'acceptable-use', title: '17. Acceptable use', bullets: [
    'Do not make fraudulent registrations, payments, or refund claims or impersonate another person.',
    'Do not access another account, organization, event, participant record, or financial record without authorization.',
    'Do not manipulate registration, payment, kit, bib, results, or certificate records.',
    'Do not submit materially false event information or collect participant data without authorization and a lawful purpose.',
    'Do not upload malicious content, interfere with security or availability, or abuse Platform functionality.',
    'Do not infringe intellectual property or engage in other unlawful activity through the Platform.',
  ] },
  { id: 'content', title: '18. User Content and intellectual property', paragraphs: [
    'RaceDeck and its licensors retain their rights in the Platform software, RaceDeck branding, website design, and proprietary materials. These Terms do not transfer ownership of an organizer’s logo, banner, photograph, or other User Content to RaceDeck. The user who submits content remains responsible for having the rights and permissions necessary to use it.',
    'By submitting User Content, the user gives RaceDeck permission to host, store, reproduce, display, and distribute that content only as reasonably needed to operate, promote, and support the authorized Platform features for the relevant Event. This permission ends when the content is removed, subject to operational copies and legal obligations. Report suspected infringement through a verified support channel; the official reporting contact must be supplied before production publication.',
  ] },
  { id: 'privacy', title: '19. Privacy and personal information', paragraphs: [
    <>Personal information is handled as described in the <a className="font-semibold text-orange-700 underline underline-offset-2 hover:text-orange-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600" href="/legal/privacy">RaceDeck Privacy Policy</a> and applicable privacy requirements, including Republic Act No. 10173 (Data Privacy Act of 2012) where applicable. The privacy notice, a Participant’s event waiver, sensitive-information consent, and these Terms are separate documents or choices.</>,
    'Organizers and Organizer Staff may access participant information needed for the Event within their assigned permissions. They must not disclose it without authorization or use it for unrelated purposes, and must follow the privacy obligations that apply to their role. The parties’ legal roles can depend on the processing activity.',
  ] },
  { id: 'third-parties', title: '20. Third-party services', paragraphs: [
    'The Platform depends on third-party hosting, authentication, database, payment, and email services and may link to external websites. A provider can have separate terms and privacy notices that apply to its own service. Third-party involvement does not remove responsibilities RaceDeck or an organizer has for services or processing it controls.',
  ] },
  { id: 'availability', title: '21. Platform changes and availability', paragraphs: [
    'RaceDeck may maintain, update, secure, or modify Platform features and may temporarily interrupt access for maintenance, incidents, or technical reasons. The Platform does not promise uninterrupted availability unless a separate applicable written service agreement says otherwise. This clause does not limit remedies or obligations that apply under law or another agreement.',
  ] },
  { id: 'suspension', title: '22. Restrictions, suspension, and termination', paragraphs: [
    'RaceDeck may restrict, suspend, or terminate Platform access or an event listing when reasonably necessary to address fraud, security risk, unlawful activity, material violations of these Terms, or repeated misuse. Where appropriate and lawful, RaceDeck should provide notice and an opportunity to respond or request review. Urgent security, safety, or legal circumstances may require immediate action.',
    'A restriction does not automatically forfeit organizer proceeds, participant refunds, or other rights. Handling of outstanding transactions, records, and event obligations should account for applicable law, payment-provider rules, and the parties’ agreements.',
  ] },
  { id: 'liability', title: '23. Responsibility and liability', paragraphs: [
    'Each party remains responsible for its own acts, omissions, and obligations. Organizers control many Event operations; RaceDeck controls the Platform features it provides. To the extent permitted by law, neither description excludes responsibility for matters a party controls or liability that cannot legally be limited.',
    'No liability cap, indemnity, or broad exclusion is established by this draft. Any such commercial clause requires confirmation of the parties, a fair and legally reviewed scope, and professional Philippine legal review before it is added to a final agreement.',
  ] },
  { id: 'consumer-rights', title: '24. Consumer rights and complaints', paragraphs: [
    'Nothing in these Terms removes rights or remedies available under applicable Philippine consumer-protection laws, including the Consumer Act and Internet Transactions Act where applicable. Use the support route shown for the transaction or Event to report a concern. Verified RaceDeck support and complaint contact details have not yet been provided for this draft.',
  ] },
  { id: 'disputes-law', title: '25. Disputes and governing law', paragraphs: [
    'First raise an event-related concern with the organizer or a Platform concern through the verified RaceDeck support channel. The parties should review the issue and applicable transaction records. This process does not prevent a person from contacting an appropriate regulator, court, or other authority or using any remedy available by law.',
    'These Terms are governed by applicable laws of the Republic of the Philippines, subject to mandatory consumer protections and jurisdiction requirements. This draft does not impose arbitration or a restrictive forum-selection clause.',
  ] },
  { id: 'changes', title: '26. Changes to these Terms', paragraphs: [
    'RaceDeck should show an updated version and effective date when these Terms materially change and communicate material changes as required. A material change will not be applied retroactively without an appropriate legal basis. Where renewed acceptance is required, the applicable service should request affirmative acceptance. The effective date and version history remain pending owner and legal approval.',
  ] },
  { id: 'severability', title: '27. Severability', paragraphs: [
    'If a provision is found unenforceable, it should be limited or severed only to the extent necessary, and the remaining lawful provisions continue to apply where appropriate. This does not override any mandatory rule of law.',
  ] },
  { id: 'contact', title: '28. Contact and unresolved details', paragraphs: [
    'The registered operator, verified customer support email, business contact details, participant support route, organizer support route, and payment/refund inquiry route have not been confirmed. No address, registration number, or email is invented in this draft. These contacts and the applicable contractual party must be supplied and verified by the business owner before the Terms are published as final.',
    'The platform-wide fee allocation, event cancellation/refund rules, payout arrangement, service commitments, age/guardian controls, and approved liability/indemnity terms also require documented owner decisions and professional legal review. This draft does not create those policies.',
  ] },
  { id: 'legal-references', title: '29. Philippine legal framework', paragraphs: [
    <>These Terms are intended to operate subject to applicable Philippine law, including the <a className="font-semibold text-orange-700 underline underline-offset-2 hover:text-orange-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600" href="https://lawphil.net/statutes/repacts/ra1992/ra_7394_1992.html" target="_blank" rel="noreferrer">Consumer Act of the Philippines (Republic Act No. 7394)</a>, <a className="font-semibold text-orange-700 underline underline-offset-2 hover:text-orange-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600" href="https://lawphil.net/statutes/repacts/ra2000/ra_8792_2000.html" target="_blank" rel="noreferrer">Electronic Commerce Act (Republic Act No. 8792)</a>, <a className="font-semibold text-orange-700 underline underline-offset-2 hover:text-orange-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600" href="https://lawphil.net/statutes/repacts/ra2023/ra_11967_2023.html" target="_blank" rel="noreferrer">Internet Transactions Act (Republic Act No. 11967)</a>, the Civil Code, and their applicable implementing rules. The separate Privacy Policy addresses the Data Privacy Act of 2012 (Republic Act No. 10173). Whether particular e-marketplace duties apply to RaceDeck depends on verified business facts, the actual service model, and current regulations. This draft is not a legal opinion and requires review by Philippine counsel.</>,
  ] },
];

export default function TermsOfServicePage() {
  return (
    <LegalDocumentLayout eyebrow="Terms" title="Terms of Service" description="The terms and conditions governing your access to and use of the RaceDeck platform and its services." effectiveDate="Pending owner and legal approval" updatedDate="December 16, 2026" draftNotice={<><strong className="text-slate-900">Draft for review — not yet effective.</strong> The legal operator, support contacts, fee allocation, refunds/cancellations, payouts, age/guardian process, and commercial/legal clauses remain unverified. Do not publish as final until confirmed by the business owner and Philippine counsel.</>}>
      <nav aria-label="Terms of Service sections" className="mt-8 rounded-md bg-slate-50 p-4 sm:p-5">
        <h2 className="text-sm font-bold text-slate-900">On this page</h2>
        <ul className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">{sections.map((section) => <li key={section.id}><a className="rounded-sm text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-orange-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600" href={`#${section.id}`}>{section.title}</a></li>)}</ul>
      </nav>
      <p className="mt-4 text-xs text-slate-500">Draft version: <span className="font-semibold text-slate-700">{RACEDECK_TERMS_VERSION}</span></p>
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
