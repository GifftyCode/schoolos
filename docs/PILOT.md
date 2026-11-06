# Pilot kit

How to roll the platform out to a real school without a big-bang switch-over. Each role guide below fits on one printed page. Hand it out on the day that role starts.

## Suggested rollout (4 weeks)

| Week | Who | Goal |
| --- | --- | --- |
| 0 | Admin + one office assistant | Load data: staff, classes, students (Excel import), fees, timetable. Turn on two-factor for admins. |
| 1 | Teachers + form tutors | Take attendance in the app every day. Keep the paper register as a backup. |
| 2 | Teachers | Enter scores and comments for one subject per class. |
| 3 | Parents (one year group) | Invite by email; share the parent guide. Fees, results and notices go live for them. |
| 4 | Everyone | Review: what confused people, what broke. Retire the paper register. |

**Before week 1:** check email delivery (Resend), payments in test mode (Paystack) and the installed app on two real phones. See `docs/DEPLOYMENT.md`.

**Success looks like:** every register taken by 9:30am, no parent phoning to ask for a receipt, fewer paper forms.

**Collect feedback weekly:** one question per role: "What slowed you down this week?"

---

## Admin / Principal

1. Sign in, then turn on two-factor in your profile (an authenticator app). Do this first.
2. **Set up the school** in Settings: academic year, terms, grading, region.
3. **Add people:** import students and staff from Excel (Import). Fix any rows the preview flags before confirming.
4. **Fees:** create fee plans, then check that arrears and the reports page match your own records.
5. **Website:** edit pages, news and photos from the Website editor.
6. **Daily:** Dashboard for attendance and fee overview; Reports for CSV downloads.
7. **Never share your login.** Create staff accounts instead. Everything important is recorded in the audit log.

## Teacher / Form tutor

1. Install the app: open the site on your phone and choose "Add to home screen".
2. **Each morning, open the app once while online** so today's class lists are saved on your phone.
3. **Attendance → My lessons → Take register.** Tap *Mark all present*, then change the exceptions, then *Save register*.
4. **No signal?** Carry on. The register is saved on your phone ("waiting to send") and sent automatically when you're back online. Don't clear browser data until it has gone.
5. If the office changed a mark meanwhile, you'll see "needs attention": choose *Use my marks* or *Keep theirs*.
6. Enter scores and comments under Grading. Sign out on shared computers.

## Parent / Guardian

1. Create your account from the sign-in page ("New parent? Create an account") using the email the school has for you.
2. **Your children** appear on the home page: attendance, results and fees at a glance.
3. **Pay fees** online by card or transfer; a receipt arrives by email and stays in your account.
4. **Notices** come by email, and by WhatsApp if you opt in under notification settings. Reply STOP to WhatsApp messages any time to opt out.
5. Forgot your password? Use "Forgot password" on the sign-in page. The school will never ask for your password.

## Bursar / Accounts

1. **Fees:** check plans and each student's balance before term starts.
2. **Payments:** online payments appear automatically; record cash or transfers manually with the reference.
3. **Arrears:** download the arrears report and send reminders from it.
4. **Payroll:** confirm tax settings with the school's accountant before the first run.
5. Reconcile weekly: Reports → Payments against the Paystack dashboard and bank statement.

## Student

1. Sign in with the details the school gave you and change your password.
2. See your timetable, assignments, results and attendance.
3. Report anything that looks wrong to your form tutor.

---

## Support during the pilot

- Name one **school champion** (a teacher or office staff member) who answers first questions.
- Keep a shared list of problems; fix the top three each week.
- Escalate outages using the "When something goes wrong" section of `docs/DEPLOYMENT.md`.
- After week 4, hold a 30-minute review with one person from each role.
