/// <reference types="vite/client" />

declare module '*/StudentDiscovery' {
  import type { FC } from 'react';
  const StudentDiscovery: FC<{ isDark: boolean; toggleTheme: () => void; user: unknown }>;
  export default StudentDiscovery;
}
