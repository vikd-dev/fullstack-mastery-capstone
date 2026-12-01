import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { MemberSchema, ProjectSchema, pageOf, type CreateProjectInput } from '@taskflow/contracts';
import { api } from '../lib/api.ts';

export const projectsKey = (orgId: string) => ['projects', orgId] as const;

export function useProjects(orgId: string) {
  return useQuery({
    queryKey: projectsKey(orgId),
    queryFn: () => api.get(`/orgs/${orgId}/projects?limit=100`, pageOf(ProjectSchema)),
  });
}

export function useProject(orgId: string, projectId: string) {
  return useQuery({
    queryKey: ['project', orgId, projectId],
    queryFn: () => api.get(`/orgs/${orgId}/projects/${projectId}`, ProjectSchema),
  });
}

export function useCreateProject(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateProjectInput) =>
      api.post(`/orgs/${orgId}/projects`, input, ProjectSchema),
    onSuccess: () => qc.invalidateQueries({ queryKey: projectsKey(orgId) }),
  });
}

export function useMembers(orgId: string) {
  return useQuery({
    queryKey: ['members', orgId],
    queryFn: () => api.get(`/orgs/${orgId}/members`, z.array(MemberSchema)),
    staleTime: 60_000,
  });
}
