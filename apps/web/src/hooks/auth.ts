import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MeSchema, type LoginInput, type SignupInput } from '@taskflow/contracts';
import { ApiError, api } from '../lib/api.ts';

export const meKey = ['me'] as const;

// null = not logged in. Other errors stay errors.
export function useMe() {
  return useQuery({
    queryKey: meKey,
    queryFn: async () => {
      try {
        return await api.get('/auth/me', MeSchema);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    staleTime: 60_000,
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) => api.post('/auth/login', input, MeSchema),
    onSuccess: (me) => qc.setQueryData(meKey, me),
  });
}

export function useSignup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SignupInput) => api.post('/auth/signup', input, MeSchema),
    onSuccess: (me) => qc.setQueryData(meKey, me),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.postEmpty('/auth/logout'),
    onSettled: () => {
      qc.clear(); // drop every cached query of the old user
      qc.setQueryData(meKey, null);
    },
  });
}
