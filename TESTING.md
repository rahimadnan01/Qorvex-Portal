# Manual acceptance checks

Use separate instructor and student browser profiles. Create two students, Sara and Ali. Use test data. Record the device, time, result and any error for each check.

| Area | Action | Expected result |
| --- | --- | --- |
| Sign-in | Register Sara, refresh, then sign out. Try to open /admin. | The session survives refresh, signs out cleanly and never shows instructor controls. |
| Validation | Try a short password, duplicate email and wrong password. | Clear validation or login error. No second account. |
| Sessions | Sign in on two devices. Use Sign out everywhere in Profile. | Both sessions require login on the next protected request. Replay revocation is covered by the automated API test. |
| Courses | Create a code course and regenerate its code. Try both codes from Courses → Discover. Delete a separate test course that has a resource, quiz, assignment and submission. | Only the current code works. Ali cannot view the course by copying its link. Deletion removes the course, enrollments, content, attempts, submissions and uploaded files. |
| Approval | Request an approval course, approve from Students, then remove the student. | Content is visible only during active enrollment. Open courses join directly. |
| Resources | Add Class 5, React Hooks, a link, PDF and source ZIP. Search by topic. | The enrolled student can open the link and download both files. A new signed link is needed after expiry. Requires Cloudinary. |
| Assignments | Save a draft, schedule release, publish, try an invalid extension, then upload a 6 MB ZIP and PDF. | Only published work appears at release. Disallowed files fail. Both valid files show in review. |
| Review | Download each file, give 90/100 and feedback, then submit a new version. | Student sees feedback. Version 2 retains version 1 files. New version awaits a new review. |
| Deadlines | Try after the deadline with late work enabled, then disabled. | A late label appears in the first case. The second submission is blocked. |
| Filters | Filter missing, late and reviewed rows. Select multiple submissions for review. | Only selected rows change. Other students cannot download a copied submission URL through the API. |
| Quiz | Create a 20-minute draft with shuffled single, multiple, true/false and short questions. Preview and publish. | Student sees instructions and no answer key. Start, answer, wait for Saved, refresh and resume. Order and selected answers persist and time continues. |
| Expiry | Create a one-minute quiz. Close the tab after saving and return after two minutes. | Attempt is automatically graded. Further answers are blocked. Repeat with the tab open for timer submission. |
| Results | Test immediate, after-close and manual release. Award short-answer points in Results. | Scores appear according to the release mode. Explanations are only visible when enabled. |
| Exports | Download quiz scores and course gradebook. Compare with reviewed marks and best quiz attempt. | CSV opens correctly with a row per student in the gradebook. |
| Student manager | Search, view progress and deactivate then reactivate Ali. | Access stops while inactive. Reactivation requires fresh login. |
| Password reset | Configure SMTP and request a reset. Use the link twice. | The first use works within 30 minutes. The second fails. Old sessions expire. |
| Mobile | Check the dashboard, forms, upload and timer in portrait, landscape and on a slow connection. | Controls are reachable. Wide tables scroll within their container. Review failed saves before submitting. |

## Automated coverage

The tests under server/test cover registration, session reuse, role and course restrictions, upload validation, history, grading, availability windows, timer persistence, expiry, gradebook CSV and concurrent quiz traffic. The Edge script exercises both roles, course creation, assignment publication, quiz building, mobile enrollment, autosave, reload and submission. Cloudinary and SMTP require a separate live check.
