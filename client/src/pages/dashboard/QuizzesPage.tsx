import { PageHeader } from "@/components/layout/PageHeader";
import { useAuth } from "@/context/AuthContext";
import { ParentQuizzes } from "@/features/quizzes/ParentQuizzes";
import { StudentQuizzes } from "@/features/quizzes/StudentQuizzes";
import { TeacherQuizzes } from "@/features/quizzes/TeacherQuizzes";
import { ROLES } from "@/utils/roles";

export default function QuizzesPage() {
  const { user } = useAuth();
  const student = user?.role === ROLES.STUDENT;
  const parent = user?.role === ROLES.PARENT;
  return (
    <>
      <PageHeader
        title="Quizzes & exams"
        description={student ? "Online quizzes and exams for your class." : parent ? "Your child's online quiz and exam marks." : "Set online quizzes and exams that are marked for you."}
      />
      {student ? <StudentQuizzes /> : parent ? <ParentQuizzes /> : <TeacherQuizzes />}
    </>
  );
}
