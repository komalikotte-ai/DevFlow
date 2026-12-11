export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type ProjectRole = 'VIEWER' | 'DEVELOPER' | 'MAINTAINER' | 'OWNER';

export interface User { id: string; name: string; email: string; role: string }
export interface Person { id: string; name: string }
export interface TaskSummary { id: string; number: number; title: string; status: TaskStatus }
export interface TaskDependency { id: string; task: TaskSummary; createdAt: string }
export interface Task {
  id: string; number: number; projectId: string; sprintId: string | null; title: string; description: string;
  status: TaskStatus; priority: Priority; labels: string[]; points: number | null; dueDate: string | null;
  assignee: Person | null; reporter: Person; createdAt: string;
  comments?: { id: string; body: string; createdAt: string; author: Person }[];
  project?: { key: string; name: string };
}
export interface Member { id: string; role: ProjectRole; user: User }
export interface Project {
  id: string; name: string; key: string; description: string; githubRepo: string | null;
  webhookConfigured: boolean; archivedAt?: string | null; myRole?: ProjectRole; members?: Member[];
  _count?: { tasks: number; members?: number };
}
export interface Sprint {
  id: string; name: string; goal: string; status: 'PLANNED' | 'ACTIVE' | 'COMPLETED';
  startDate: string; endDate: string; totalTasks: number; doneTasks: number; totalPoints: number; donePoints: number; capacityPoints?: number | null; capacityUsed?: number | null;
}
export interface Commit { id: string; sha: string; message: string; authorName: string; url: string; committedAt: string; project?: { key: string } }
export interface Review { id: string; status: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED'; body: string; reviewer: Person; createdAt: string }
export interface Pull { id: string; number: number; title: string; state: string; authorLogin: string; branch: string | null; url: string; reviews: Review[] }
export interface Notification { id: string; type: string; message: string; link: string | null; read: boolean; createdAt: string }

export const STATUSES: { value: TaskStatus; label: string }[] = [
  { value: 'TODO', label: 'To Do' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'IN_REVIEW', label: 'In Review' },
  { value: 'DONE', label: 'Done' },
];
export const PRIORITIES: Priority[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
