import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await argon2.hash('Password123!');
  const [alice, bob, carol] = await Promise.all(
    [['Alice Chen', 'alice@devflow.dev'], ['Bob Martin', 'bob@devflow.dev'], ['Carol Singh', 'carol@devflow.dev']].map(([name, email]) =>
      prisma.user.upsert({ where: { email }, update: {}, create: { name, email, passwordHash } }),
    ),
  );

  if (await prisma.project.findUnique({ where: { key: 'DF' } })) return console.log('Seed data already present');

  const project = await prisma.project.create({
    data: {
      name: 'DevFlow Platform', key: 'DF', description: 'Core platform work for the DevFlow team.',
      ownerId: alice.id, taskCounter: 6,
      members: { create: [{ userId: alice.id, role: 'OWNER' }, { userId: bob.id, role: 'DEVELOPER' }, { userId: carol.id, role: 'MAINTAINER' }] },
    },
  });
  const sprint = await prisma.sprint.create({
    data: { projectId: project.id, name: 'Sprint 1', goal: 'Ship auth and the task board', status: 'ACTIVE', startDate: new Date(Date.now() - 3 * 864e5), endDate: new Date(Date.now() + 11 * 864e5) },
  });
  const day = 864e5;
  const tasks = [
    { number: 1, title: 'Set up CI pipeline', status: 'DONE', priority: 'HIGH', assigneeId: bob.id, points: 3, completedAt: new Date(Date.now() - day) },
    { number: 2, title: 'Implement JWT authentication', status: 'DONE', priority: 'CRITICAL', assigneeId: alice.id, points: 5, completedAt: new Date(Date.now() - 2 * day) },
    { number: 3, title: 'Build Kanban board', status: 'IN_PROGRESS', priority: 'HIGH', assigneeId: carol.id, points: 8 },
    { number: 4, title: 'GitHub webhook integration', status: 'IN_REVIEW', priority: 'MEDIUM', assigneeId: bob.id, points: 5 },
    { number: 5, title: 'Notification center UI', status: 'TODO', priority: 'MEDIUM', assigneeId: alice.id, points: 3, dueDate: new Date(Date.now() - day) },
    { number: 6, title: 'Write onboarding docs', status: 'TODO', priority: 'LOW', points: 2 },
  ] as const;
  for (const t of tasks) {
    await prisma.task.create({ data: { ...t, projectId: project.id, sprintId: sprint.id, reporterId: alice.id } });
  }
  await prisma.gitCommit.createMany({
    data: [
      { projectId: project.id, sha: 'a1b2c3d4e5f6', message: 'DF-2 add JWT auth middleware', authorName: 'Alice Chen', authorLogin: 'alice', url: 'https://github.com/example/devflow/commit/a1b2c3d', committedAt: new Date(Date.now() - 2 * day) },
      { projectId: project.id, sha: 'f6e5d4c3b2a1', message: 'DF-1 configure GitHub Actions', authorName: 'Bob Martin', authorLogin: 'bob', url: 'https://github.com/example/devflow/commit/f6e5d4c', committedAt: new Date(Date.now() - day) },
    ],
  });
  await prisma.pullRequest.create({
    data: { projectId: project.id, number: 12, title: 'DF-4 GitHub webhook integration', state: 'open', authorLogin: 'bob', branch: 'feature/webhooks', url: 'https://github.com/example/devflow/pull/12', openedAt: new Date(Date.now() - day) },
  });
  console.log('Seeded. Login: alice@devflow.dev / Password123!');
}
main().finally(() => prisma.$disconnect());
