import { requireOrganizationContext } from '@/lib/auth/rbac';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import TeamMembersClient, { type TeamEventView, type TeamMemberView, type TeamRoleView } from './team-members-client';
import TeamManagementTabs, { type TeamManagementTab } from './team-management-tabs';
import AuditHistoryClient from './audit-history-client';
import { redirect } from 'next/navigation';
export default async function OrganizerTeamMembersPage({ searchParams }: { searchParams: { tab?: string } }){
  const {context,membership}=await requireOrganizationContext();
  const activeTab: TeamManagementTab = searchParams.tab === 'audit-history' ? 'audit-history' : 'staff-members';
  if (activeTab === 'audit-history') {
    if (membership.role !== 'owner') redirect('/organizer/team-members?tab=staff-members');
    return <TeamManagementTabs activeTab={activeTab} canViewAudit><AuditHistoryClient organizationId={membership.organization_id} timeZone={membership.organization?.timezone ?? 'Asia/Manila'}/></TeamManagementTabs>;
  }
  const supabase=await createClient();
  const [{data:rows,error,count:memberCount},{data:roles,error:rolesError}]=await Promise.all([
    supabase.from('organization_members').select('id,user_id,role,is_active,restricted_event_ids,created_at,organization_id',{count:'exact'}).eq('organization_id',membership.organization_id).order('created_at',{ascending:true}).order('id',{ascending:true}).range(0,999),
    supabase.from('organization_roles').select('role,display_name'),
  ]);
  if(error){console.error('Unable to load team members',error);return <main className="mx-auto max-w-6xl p-6"><p role="status" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Team members could not be loaded. Refresh the page to try again.</p></main>}
  if(rolesError||!roles?.length){if(rolesError)console.error('Unable to load staff roles',rolesError);return <main className="mx-auto max-w-6xl p-6"><p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Staff roles are unavailable. Refresh the page to try again.</p></main>}
  const members=[...(rows??[])];
  if(members.length===1000){
    if(memberCount===null)return <main className="mx-auto max-w-6xl p-6"><p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">The complete staff list could not be confirmed. Refresh the page to try again.</p></main>;
    for(let offset=1000;offset<memberCount;offset+=1000){
      const nextPage=await supabase.from('organization_members').select('id,user_id,role,is_active,restricted_event_ids,created_at,organization_id').eq('organization_id',membership.organization_id).order('created_at',{ascending:true}).order('id',{ascending:true}).range(offset,offset+999);
      if(nextPage.error){console.error('Unable to load additional team members',nextPage.error);return <main className="mx-auto max-w-6xl p-6"><p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">The complete staff list could not be loaded. Refresh the page to try again.</p></main>}
      members.push(...(nextPage.data??[]));
      if((nextPage.data?.length??0)<1000) break;
    }
    if(members.length<memberCount)return <main className="mx-auto max-w-6xl p-6"><p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">The complete staff list could not be loaded. Refresh the page to try again.</p></main>;
  }
  const ids=members.map((m)=>m.user_id);
  const eventPage=await supabase.from('events').select('id,name').eq('organization_id',membership.organization_id).order('created_at',{ascending:false}).order('id',{ascending:true}).range(0,999);
  const allEvents=eventPage.data??[];
  if(eventPage.error){console.error('Unable to load organization events for staff access',eventPage.error);return <main className="mx-auto max-w-6xl p-6"><p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Event access options could not be loaded. Refresh the page to try again.</p></main>}
  if(!eventPage.error&&allEvents.length===1000){
    for(let offset=1000;offset<50000;offset+=1000){
      const nextPage=await supabase.from('events').select('id,name').eq('organization_id',membership.organization_id).order('created_at',{ascending:false}).order('id',{ascending:true}).range(offset,offset+999);
      if(nextPage.error){console.error('Unable to load organization event page for staff access',nextPage.error);return <main className="mx-auto max-w-6xl p-6"><p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Event access options could not be loaded. Refresh the page to try again.</p></main>}
      allEvents.push(...(nextPage.data??[]));
      if((nextPage.data?.length??0)<1000) break;
    }
  }
  const visibleEvents=membership.role==='owner'||membership.restricted_event_ids===null
    ? allEvents
    : allEvents.filter((event)=>membership.restricted_event_ids?.includes(event.id));
  const admin=ids.length?createAdminClient() as unknown as SupabaseClient:null;
  const profiles=[] as Array<{id:string;first_name:string|null;last_name:string|null;avatar_path:string|null}>;
  if(admin){
    for(let offset=0;offset<ids.length;offset+=500){
      const {data,error:profileError}=await admin.from('user_profiles').select('id,first_name,last_name,avatar_path').in('id',ids.slice(offset,offset+500));
      if(profileError) console.error('Unable to load staff profiles',profileError);
      profiles.push(...(data??[]));
    }
  }
  const avatarUrlByUserId=new Map<string,string>();
  if(admin){
    const validAvatarPaths=profiles.flatMap((profile)=>profile.avatar_path?.startsWith(`${profile.id}/`)?[profile.avatar_path]:[]);
    const userIdByAvatarPath=new Map(profiles.flatMap((profile)=>profile.avatar_path?.startsWith(`${profile.id}/`)?[[profile.avatar_path,profile.id] as const]:[]));
    for(let offset=0;offset<validAvatarPaths.length;offset+=500){
      const {data:signedAvatars}=await admin.storage.from('profile-avatars').createSignedUrls(validAvatarPaths.slice(offset,offset+500),3600);
      for(const avatar of signedAvatars??[]){
        const userId=avatar.path?userIdByAvatarPath.get(avatar.path):undefined;
        if(userId&&avatar.signedUrl) avatarUrlByUserId.set(userId,avatar.signedUrl);
      }
    }
  }
  const authById=new Map<string,{email:string|null;invited_at:string|null;last_sign_in_at:string|null}>();
  if(admin&&ids.length){
    const idSet=new Set(ids);
    for(let offset=0;offset<ids.length;offset+=500){
      const {data:authUsers,error:authError}=await admin.rpc('get_organization_member_auth_profiles',{p_organization_id:membership.organization_id,p_user_ids:ids.slice(offset,offset+500)});
      if(authError){console.error('Unable to load staff authentication details',authError);return <main className="mx-auto max-w-6xl p-6"><p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Staff account details could not be loaded. Refresh the page to try again.</p></main>}
      for(const user of authUsers??[]){if(idSet.has(user.id)) authById.set(user.id,{email:user.email??null,invited_at:user.invited_at??null,last_sign_in_at:user.last_sign_in_at??null});}
    }
    if(authById.size<idSet.size)return <main className="mx-auto max-w-6xl p-6"><p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-slate-800">Some staff account details could not be matched. Refresh the page to try again.</p></main>;
  }
  const eventById=new Map(allEvents.map((event)=>[event.id,event.name]));
  const profileById=new Map(profiles.map((profile)=>[profile.id,profile]));
  const roleViews=(roles??[]).map((role):TeamRoleView=>({role:role.role,displayName:role.display_name}));
  const memberViews=members.map((member):TeamMemberView=>{
    const authUser=authById.get(member.user_id);
    const email=authUser?.email??null;
    return {
      id:member.id,userId:member.user_id,
      name:[profileById.get(member.user_id)?.first_name,profileById.get(member.user_id)?.last_name].filter(Boolean).join(' ')||email?.split('@')[0]||'Unnamed member',
      avatarUrl:avatarUrlByUserId.get(member.user_id)??null,
      email,role:member.role,roleLabel:roleViews.find((role)=>role.role===member.role)?.displayName??member.role,
      isActive:member.is_active,invitePending:Boolean(authUser?.invited_at&&!authUser.last_sign_in_at),allEvents:member.restricted_event_ids===null,
      restrictedEventIds:(member.restricted_event_ids??[]).filter((id)=>eventById.has(id)),
    };
  });
  const canManage=membership.role==='owner'||membership.permissions.includes('manage_team');
  return <TeamManagementTabs activeTab={activeTab} canViewAudit={membership.role==='owner'}><TeamMembersClient members={memberViews} roles={roleViews} events={visibleEvents.map((event):TeamEventView=>({id:event.id,name:event.name}))} canManage={canManage} canDeleteMembers={membership.role==='owner'} canResendInvitations={membership.role==='owner'} currentUserId={context.user.id} organizationId={membership.organization_id}/></TeamManagementTabs>
}
