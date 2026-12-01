import type { RouteObject } from 'react-router';
import { AppLayout, HomeRedirect } from './pages/AppLayout.tsx';
import { BoardPage } from './pages/BoardPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { ProjectsPage } from './pages/ProjectsPage.tsx';
import { SignupPage } from './pages/SignupPage.tsx';
import { TaskPage } from './pages/TaskPage.tsx';

// The org id lives in the URL, so a link to a task works for every member and
// two tabs can show two orgs.
export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  { path: '/signup', element: <SignupPage /> },
  { path: '/', element: <HomeRedirect /> },
  {
    path: '/orgs/:orgId',
    element: <AppLayout />,
    children: [
      { path: 'projects', element: <ProjectsPage /> },
      { path: 'projects/:projectId', element: <BoardPage /> },
      { path: 'tasks/:taskId', element: <TaskPage /> },
    ],
  },
  { path: '*', element: <p>Page not found.</p> },
];
