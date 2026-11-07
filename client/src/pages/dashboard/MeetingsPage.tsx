import { PageHeader } from "@/components/layout/PageHeader";
import { useAuth } from "@/context/AuthContext";
import { HostMeetings } from "@/features/meetings/HostMeetings";
import { ParentMeetings } from "@/features/meetings/ParentMeetings";
import { ROLES } from "@/utils/roles";

const LEADERS: string[] = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];

export default function MeetingsPage() {
  const { user } = useAuth();
  const parent = user?.role === ROLES.PARENT;
  return (
    <>
      <PageHeader
        title="Parent-teacher meetings"
        description={parent ? "Book a time to talk with your child's teachers." : "Offer times for parents to book, and see who is coming."}
      />
      {parent ? <ParentMeetings /> : <HostMeetings canSeeAll={Boolean(user && LEADERS.includes(user.role))} />}
    </>
  );
}
