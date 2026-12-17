import { redirect } from 'next/navigation';

/** Legacy support URL retained for links in older emails and legal pages. */
export default function SupportReportPage() {
  redirect('/contact');
}
