export type ApplicationStatus =
  | 'DRAFT' | 'APPLIED' | 'SCREENING'
  | 'INTERVIEW' | 'OFFER' | 'REJECTED' | 'WITHDRAWN';

export interface Application {
  id: string;
  userId: string;
  jobId: string;
  resumeId?: string;
  coverLetterId?: string;
  status: ApplicationStatus;
  appliedAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  // joined
  job?: import('./jobs').Job;
}

export interface KanbanColumn {
  status: ApplicationStatus;
  label: string;
  color: string;
  applications: Application[];
}
