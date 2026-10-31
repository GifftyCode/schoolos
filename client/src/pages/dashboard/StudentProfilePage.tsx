import { useParams } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { StudentProfileView } from "@/features/students/StudentProfileView";
import { ROLES } from "@/utils/roles";

export default function StudentProfilePage() {
  const { id } = useParams();
  const { user } = useAuth();
  const back =
    user?.role === ROLES.PARENT ? { to: "/dashboard/children", label: "My children" } : { to: "/dashboard/students", label: "Students" };
  return <StudentProfileView studentId={id} backTo={back} />;
}
