import { redirect } from 'next/navigation';

export default async function PlatformSettingsIndexPage() {
  redirect('/admin/platform-settings/general');
}
