import { count } from "drizzle-orm";
import { type AppDatabase, type DbExecutor, getDatabase } from "../config/database";
import { env } from "../config/env";
import { runMigrations } from "../db/migrate";
import {
  attendanceRecords,
  auditLogs,
  authSessions,
  enrollments,
  groups,
  memorizationRecords,
  payments,
  schoolSettings,
  sessions,
  students,
  teacherGroups,
  teachers,
  users,
} from "../db/schema";
import { hashPassword } from "../shared/utils/password";

const ADMIN = { username: "admin", password: "Admin1234" };
const TEACHER_PASSWORD = "Teacher123";

const TEACHERS = [
  {
    username: "teacher1",
    firstName: "عبد الله",
    lastName: "المعلم",
    dateOfBirth: "1985-03-12",
    phone: "+213 555 200 001",
    email: "teacher1@example.com",
    profession: "معلم قرآن",
  },
  {
    username: "teacher2",
    firstName: "محمد",
    lastName: "الحافظ",
    dateOfBirth: "1988-09-24",
    phone: "+213 555 200 002",
    email: "teacher2@example.com",
    profession: "معلم تجويد",
  },
] as const;

interface StudentSeed {
  firstName: string;
  lastName: string;
  age: number;
  schoolLevel: string;
  initialMemorization: string;
}

interface GroupSeed {
  name: string;
  minAge: number;
  maxAge: number;
  maxCapacity: number;
  teacherIndex: number;
  students: StudentSeed[];
}

const GROUPS: GroupSeed[] = [
  {
    name: "حلقة النور",
    minAge: 6,
    maxAge: 9,
    maxCapacity: 20,
    teacherIndex: 0,
    students: [
      {
        firstName: "محمد",
        lastName: "علي أحمد",
        age: 8,
        schoolLevel: "السنة الثانية ابتدائي",
        initialMemorization: "جزء عم",
      },
      {
        firstName: "عبد الرحمن",
        lastName: "بن يوسف",
        age: 9,
        schoolLevel: "السنة الثالثة ابتدائي",
        initialMemorization: "سورة البقرة",
      },
      {
        firstName: "خالد",
        lastName: "الصالح",
        age: 7,
        schoolLevel: "السنة الأولى ابتدائي",
        initialMemorization: "سورة الفاتحة",
      },
      {
        firstName: "يوسف",
        lastName: "إبراهيم",
        age: 8,
        schoolLevel: "السنة الثانية ابتدائي",
        initialMemorization: "جزء تبارك",
      },
      {
        firstName: "عمر",
        lastName: "فاروق",
        age: 9,
        schoolLevel: "السنة الثالثة ابتدائي",
        initialMemorization: "جزء عم",
      },
    ],
  },
  {
    name: "حلقة الفرقان",
    minAge: 10,
    maxAge: 12,
    maxCapacity: 20,
    teacherIndex: 0,
    students: [
      {
        firstName: "أنس",
        lastName: "محمود",
        age: 10,
        schoolLevel: "السنة الرابعة ابتدائي",
        initialMemorization: "جزء تبارك",
      },
      {
        firstName: "بلال",
        lastName: "حمزة",
        age: 11,
        schoolLevel: "السنة الخامسة ابتدائي",
        initialMemorization: "جزء قد سمع",
      },
      {
        firstName: "زكرياء",
        lastName: "منصور",
        age: 12,
        schoolLevel: "السنة الأولى متوسط",
        initialMemorization: "جزء الذاريات",
      },
      {
        firstName: "إسماعيل",
        lastName: "رشيد",
        age: 10,
        schoolLevel: "السنة الرابعة ابتدائي",
        initialMemorization: "جزء عم",
      },
      {
        firstName: "أيوب",
        lastName: "كريم",
        age: 11,
        schoolLevel: "السنة الخامسة ابتدائي",
        initialMemorization: "جزء تبارك",
      },
    ],
  },
  {
    name: "حلقة البراعم",
    minAge: 13,
    maxAge: 15,
    maxCapacity: 15,
    teacherIndex: 1,
    students: [
      {
        firstName: "إلياس",
        lastName: "سعيد",
        age: 13,
        schoolLevel: "السنة الثانية متوسط",
        initialMemorization: "جزء الذاريات",
      },
      {
        firstName: "عبد الله",
        lastName: "ناصر",
        age: 14,
        schoolLevel: "السنة الثالثة متوسط",
        initialMemorization: "جزء الأحقاف",
      },
      {
        firstName: "حمزة",
        lastName: "طارق",
        age: 15,
        schoolLevel: "السنة الرابعة متوسط",
        initialMemorization: "جزء الفتح",
      },
      {
        firstName: "سعيد",
        lastName: "مبارك",
        age: 13,
        schoolLevel: "السنة الثانية متوسط",
        initialMemorization: "جزء تبارك",
      },
      {
        firstName: "مصعب",
        lastName: "أمين",
        age: 14,
        schoolLevel: "السنة الثالثة متوسط",
        initialMemorization: "جزء قد سمع",
      },
    ],
  },
];

const NEW_RANGES = [
  { startSurahNumber: 1, startVerse: 1, endSurahNumber: 1, endVerse: 7 },
  { startSurahNumber: 2, startVerse: 1, endSurahNumber: 2, endVerse: 5 },
  { startSurahNumber: 2, startVerse: 6, endSurahNumber: 2, endVerse: 10 },
  { startSurahNumber: 3, startVerse: 1, endSurahNumber: 3, endVerse: 5 },
  { startSurahNumber: 36, startVerse: 1, endSurahNumber: 36, endVerse: 5 },
  { startSurahNumber: 67, startVerse: 1, endSurahNumber: 67, endVerse: 5 },
  { startSurahNumber: 78, startVerse: 1, endSurahNumber: 78, endVerse: 5 },
  { startSurahNumber: 112, startVerse: 1, endSurahNumber: 112, endVerse: 4 },
];

const REVISION_RANGES = [
  { startSurahNumber: 1, startVerse: 1, endSurahNumber: 1, endVerse: 7 },
  { startSurahNumber: 2, startVerse: 1, endSurahNumber: 2, endVerse: 10 },
  { startSurahNumber: 18, startVerse: 1, endSurahNumber: 18, endVerse: 5 },
  { startSurahNumber: 19, startVerse: 1, endSurahNumber: 19, endVerse: 5 },
  { startSurahNumber: 36, startVerse: 1, endSurahNumber: 36, endVerse: 10 },
  { startSurahNumber: 55, startVerse: 1, endSurahNumber: 55, endVerse: 5 },
  { startSurahNumber: 67, startVerse: 1, endSurahNumber: 67, endVerse: 10 },
  { startSurahNumber: 114, startVerse: 1, endSurahNumber: 114, endVerse: 6 },
];

const ATTENDANCE_STATUSES = [
  "PRESENT",
  "PRESENT",
  "PRESENT",
  "PRESENT",
  "LATE",
  "ABSENT",
  "PRESENT",
  "EXCUSED",
] as const;

const pad = (value: number) => String(value).padStart(2, "0");

function isoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function monthBounds(reference: Date, offset: number): { start: Date; end: Date } {
  return {
    start: new Date(reference.getFullYear(), reference.getMonth() + offset, 1),
    end: new Date(reference.getFullYear(), reference.getMonth() + offset + 1, 0),
  };
}

function dateOfBirthForAge(age: number): string {
  const now = new Date();
  return isoDate(new Date(now.getFullYear() - age, now.getMonth(), Math.min(now.getDate(), 28)));
}

function countRows(db: AppDatabase) {
  return {
    users: db.select({ value: count() }).from(users).get()?.value ?? 0,
    school: db.select({ value: count() }).from(schoolSettings).get()?.value ?? 0,
    groups: db.select({ value: count() }).from(groups).get()?.value ?? 0,
    students: db.select({ value: count() }).from(students).get()?.value ?? 0,
    payments: db.select({ value: count() }).from(payments).get()?.value ?? 0,
  };
}

function resetDatabase(db: DbExecutor): void {
  db.delete(attendanceRecords).run();
  db.delete(memorizationRecords).run();
  db.delete(payments).run();
  db.delete(sessions).run();
  db.delete(enrollments).run();
  db.delete(teacherGroups).run();
  db.delete(students).run();
  db.delete(groups).run();
  db.delete(teachers).run();
  db.delete(authSessions).run();
  db.delete(auditLogs).run();
  db.delete(schoolSettings).run();
  db.delete(users).run();
}

function printUsage(): void {
  console.log(`Usage: npm run seed:test [-- --reset]

Seeds a fresh database with demo data for testing.
The script does nothing when the database already contains data.

Options:
  --reset   Delete all existing data before seeding.
  --help    Show this message.`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    printUsage();
    return;
  }

  const unknown = args.filter((arg) => arg !== "--reset");
  if (unknown.length > 0) {
    console.error(`Unknown option(s): ${unknown.join(", ")}`);
    printUsage();
    process.exitCode = 1;
    return;
  }

  const reset = args.includes("--reset");
  const { db, sqlite } = getDatabase();

  try {
    runMigrations(db);

    const existing = countRows(db);
    const nonEmpty =
      existing.users > 0 ||
      existing.school > 0 ||
      existing.groups > 0 ||
      existing.students > 0 ||
      existing.payments > 0;

    if (nonEmpty && !reset) {
      console.log("Database already contains data; nothing was seeded.");
      console.log(
        `Found ${existing.users} users, ${existing.students} students, ${existing.groups} groups and ${existing.payments} payments.`,
      );
      console.log("Run with --reset to delete everything and seed demo data.");
      return;
    }

    if (reset) {
      console.log("Clearing existing data (--reset)...");
    }

    const [adminHash, teacherHash] = await Promise.all([
      hashPassword(ADMIN.password),
      hashPassword(TEACHER_PASSWORD),
    ]);

    const now = new Date();
    // Include today so reports for the current month always have data, even
    // when the script is run at the very start of a month.
    const sessionDates = Array.from({ length: 8 }, (_, week) =>
      addDays(now, -7 * week),
    );
    const enrollmentStart = isoDate(
      new Date(now.getFullYear(), now.getMonth() - 6, 1),
    );

    const created = db.transaction((tx) => {
      if (reset) resetDatabase(tx);

      const admin = tx
        .insert(users)
        .values({
          username: ADMIN.username,
          passwordHash: adminHash,
          role: "ADMIN",
        })
        .returning({ id: users.id })
        .get()!;

      tx.insert(schoolSettings)
        .values({
          id: 1,
          name: "مدرسة النور لتحفيظ القرآن",
          directorName: "أ. عبد الله بن محمد",
          phone: "+213 555 123 456",
          address: "حي النور، الجزائر العاصمة",
        })
        .run();

      const teacherIds = TEACHERS.map((teacher) => {
        const user = tx
          .insert(users)
          .values({
            username: teacher.username,
            passwordHash: teacherHash,
            role: "TEACHER",
          })
          .returning({ id: users.id })
          .get()!;

        return tx
          .insert(teachers)
          .values({
            userId: user.id,
            firstName: teacher.firstName,
            lastName: teacher.lastName,
            dateOfBirth: teacher.dateOfBirth,
            phone: teacher.phone,
            email: teacher.email,
            profession: teacher.profession,
          })
          .returning({ id: teachers.id })
          .get()!.id;
      });

      const groupRecords = GROUPS.map((group) => {
        const inserted = tx
          .insert(groups)
          .values({
            name: group.name,
            minAge: group.minAge,
            maxAge: group.maxAge,
            maxCapacity: group.maxCapacity,
          })
          .returning({ id: groups.id })
          .get()!;

        const teacherId = teacherIds[group.teacherIndex]!;
        tx.insert(teacherGroups)
          .values({ teacherId, groupId: inserted.id })
          .run();

        return { id: inserted.id, teacherId };
      });

      let studentCount = 0;
      let attendanceCount = 0;
      let memorizationCount = 0;
      let sessionCount = 0;
      const allStudentIds: number[] = [];

      GROUPS.forEach((group, groupIndex) => {
        const groupRecord = groupRecords[groupIndex]!;
        const studentIds = group.students.map((student) => {
          const inserted = tx
            .insert(students)
            .values({
              firstName: student.firstName,
              lastName: student.lastName,
              dateOfBirth: dateOfBirthForAge(student.age),
              guardianPhone: `+213 555 100 ${pad(studentCount + 1)}`,
              schoolLevel: student.schoolLevel,
              initialMemorization: student.initialMemorization,
            })
            .returning({ id: students.id })
            .get()!;

          tx.insert(enrollments)
            .values({
              studentId: inserted.id,
              groupId: groupRecord.id,
              startDate: enrollmentStart,
            })
            .run();

          studentCount += 1;
          allStudentIds.push(inserted.id);
          return inserted.id;
        });

        sessionDates.forEach((date, week) => {
          const session = tx
            .insert(sessions)
            .values({
              groupId: groupRecord.id,
              teacherId: groupRecord.teacherId,
              sessionDate: isoDate(date),
              startTime: "09:00",
              endTime: "10:30",
            })
            .returning({ id: sessions.id })
            .get()!;

          sessionCount += 1;

          studentIds.forEach((studentId, studentIndex) => {
            const status =
              ATTENDANCE_STATUSES[(week + studentIndex) % ATTENDANCE_STATUSES.length]!;

            tx.insert(attendanceRecords)
              .values({
                sessionId: session.id,
                studentId,
                status,
                notes:
                  status === "LATE"
                    ? "تأخر عن بداية الحلقة"
                    : status === "EXCUSED"
                      ? "غياب بعذر"
                      : null,
              })
              .run();
            attendanceCount += 1;

            const isNew = (week + studentIndex) % 2 === 0;
            const ranges = isNew ? NEW_RANGES : REVISION_RANGES;
            const range = ranges[(week + studentIndex) % ranges.length]!;

            tx.insert(memorizationRecords)
              .values({
                studentId,
                teacherId: groupRecord.teacherId,
                groupId: groupRecord.id,
                recordType: isNew ? "NEW" : "REVISION",
                ...range,
                evaluation: 3 + ((week + studentIndex) % 3),
                notes: isNew ? "حفظ جديد" : "مراجعة",
                sessionDate: isoDate(date),
              })
              .run();
            memorizationCount += 1;
          });
        });
      });

      let paymentCount = 0;
      allStudentIds.forEach((studentId, index) => {
        for (const offset of [0, -1, -2]) {
          const { start, end } = monthBounds(now, offset);
          const paymentDate =
            offset === 0
              ? isoDate(new Date(now.getFullYear(), now.getMonth(), Math.min(5, now.getDate())))
              : isoDate(new Date(start.getFullYear(), start.getMonth(), 5));

          tx.insert(payments)
            .values({
              studentId,
              amountMinor: 150000 + ((index + offset + 3) % 3) * 50000,
              currency: env.PAYMENT_CURRENCY,
              paymentDate,
              periodStart: isoDate(start),
              periodEnd: isoDate(end),
              notes: offset === 0 ? "دفعة الشهر الحالي" : null,
              recordedBy: admin.id,
            })
            .run();
          paymentCount += 1;
        }
      });

      return {
        users: 1 + TEACHERS.length,
        groups: groupRecords.length,
        students: studentCount,
        sessions: sessionCount,
        attendance: attendanceCount,
        memorization: memorizationCount,
        payments: paymentCount,
      };
    });

    console.log("Test data seeded successfully.");
    console.log(`  Database: ${env.DATABASE_PATH}`);
    console.log(
      `  ${created.groups} groups, ${created.students} students, ${created.sessions} sessions, ${created.attendance} attendance records, ${created.memorization} memorization records, ${created.payments} payments.`,
    );
    console.log("");
    console.log("Login credentials:");
    console.log(`  Administrator: ${ADMIN.username} / ${ADMIN.password}`);
    console.log(`  Teacher:       ${TEACHERS[0].username} / ${TEACHER_PASSWORD}`);
    console.log(`  Teacher:       ${TEACHERS[1].username} / ${TEACHER_PASSWORD}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Seeding failed: ${message}`);
    process.exitCode = 1;
  } finally {
    sqlite.close();
  }
}

void main();
